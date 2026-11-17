import { resolveDependents, bootstrapDependencies } from "./job_dependencies";
import { hydrateAutomation } from "../lib/automation-document";
import { stoppedBefore, stoppedSince } from "./stop_controls";
import { contactEvents } from "./contact_events";
import { enqueueNode, deliveredNode, ingestInteraction } from "./conversation";
import { nameVariables } from "../lib/message-variables";
import type { MessagingEvent } from "../lib/messaging-events";
import { internalMutation, internalQuery } from "./_generated/server";
import { deliveryMode } from "../lib/delivery-mode";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Store, now, uuid, boundedRows, rowBytes, type Row } from "./store";
import { evaluateCommentFlow } from "../lib/flow";
import type { CommentEvent } from "../lib/automation";
import { liveAutomation } from "./automations";
import { deliverySendMode } from "../lib/capabilities";
import { branchTarget } from "../lib/message-content";
import { withinSendHours, validTimezone } from "../lib/step-scheduling";

const MAX_IN_FLIGHT = 4;
const LEASE_MS = 120000;
const CHANNEL_INTERVAL_MS = 1000;
export const resumeStep = internalMutation({
  args: {
    sessionId: v.string(),
    workspace: v.string(),
    nodeId: v.string(),
    token: v.string(),
    eventKey: v.string(),
  },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      session = await s.get("message_sessions", a.sessionId, a.workspace);
    if (
      !session ||
      (await stoppedSince(
        s,
        {
          workspace: session.workspace,
          automationId: session.data.flow.id,
          channelId: session.channelId,
          _creationTime: session._creationTime,
        },
        session.data.waiting?.type === "smart_delay"
          ? session.data.waiting.stopEpoch
          : undefined,
      )) ||
      session.expires < Date.now() ||
      session.data.currentNodeId !== a.nodeId ||
      session.data.waiting?.type !== "smart_delay" ||
      session.data.waiting.token !== a.token ||
      session.data.waiting.due > Date.now()
    )
      return;
    const current = await s.get(
      "automations",
      session.data.flow.id,
      a.workspace,
    );
    const channel = await s.get("channels", session.channelId, a.workspace);
    if (
      !current ||
      current.data.status !== "active" ||
      current.data.deletedAt ||
      current.data.triggerEnabled === false ||
      !channel ||
      channel.data.enabled === false
    )
      return;
    const target = branchTarget(
      hydrateAutomation(session.data.flow),
      a.nodeId,
      "next",
    );
    const hours = session.data.waiting.sendHours;
    if (hours) {
      const due = withinSendHours(
        Date.now(),
        hours,
        validTimezone(session.data.waiting.timezone) || "UTC",
      );
      if (due > Date.now()) {
        await s.patch(session, {
          data: { ...session.data, waiting: { ...session.data.waiting, due } },
        });
        await ctx.scheduler.runAt(due, internal.delivery.resumeStep, a);
        return;
      }
    }
    await s.patch(session, { data: { ...session.data, waiting: null } });
    if (target)
      await enqueueNode(
        s,
        ctx,
        { ...session, data: { ...session.data, waiting: null } },
        target,
        a.eventKey,
      );
  },
});
export const ingest = internalMutation({
  args: { events: v.array(v.any()) },
  handler: async (ctx, a) => {
    const s = new Store(ctx);
    for (const e of a.events as CommentEvent[]) {
      if (
        Date.now() - e.timestamp > (e.isLive ? 60000 : 7 * 86400000) ||
        e.timestamp > Date.now() + 300000
      )
        continue;
      const account = await s.get("channels", `${e.platform}:${e.accountId}`),
        c = account?.data;
      if (
        !account ||
        !c ||
        c.enabled === false ||
        e.authorId === c.accountId ||
        e.authorId === c.pageId
      )
        continue;
      const eventKey = `${e.platform}:${e.accountId}:${e.id}`;
      if (await s.get("events", eventKey)) continue;
      await s.insert("events", { id: eventKey, created: Date.now() });
      const ws = account.workspace,
        flows = (await s.all("automations", ws))
          .reverse()
          .map((r) => liveAutomation(r.data));
      const flow = flows.find(
        (a) =>
          a.channelId === c.id && evaluateCommentFlow(a, e).reason === null,
      );
      if (!flow) continue;
      contactEvents(s).origin = eventKey;
      contactEvents(s).chain = [];
      let contactId: string | null = null;
      let variables: import("../lib/message-variables").VariableValues = {
        ...nameVariables(e.fullName),
        ...(e.firstName ? { first_name: e.firstName } : {}),
        ...e.variables,
        last_text_input: e.text,
      };
      if (e.authorId) {
        const people = await s.indexed("contacts", "by_person", {
          workspace: ws,
          platform: e.platform,
          account_id: e.accountId,
          author_id: e.authorId,
        });
        contactId = people[0]?.id || uuid();
        variables = {
          ...people[0]?.fields,
          ...Object.fromEntries(
            Object.entries(variables).filter(([, v]) => !!v),
          ),
          contact_id: contactId,
          subscribed: people[0]?.fields?.subscribed || "",
          subscription_status: people[0]?.subscription || "unknown",
        };
        if (people[0])
          await contactEvents(s).change(people[0], {
            name: e.fullName || people[0].name,
            fields: variables,
            updated: now(),
          });
        else
          await contactEvents(s).create({
            id: contactId,
            workspace: ws,
            platform: e.platform,
            account_id: e.accountId,
            author_id: e.authorId,
            name: e.username,
            subscription: "unknown",
            fields: variables,
            created: now(),
            updated: now(),
          });
      }
      const revisionId = flow.publishedRevisionId || `legacy:${flow.id}`;
      await s.insert("runs", {
        id: eventKey,
        workspace: ws,
        automation_id: flow.id,
        revision_id: revisionId,
        contact_id: contactId,
        created: now(),
      });
      const evaluated = evaluateCommentFlow(flow, { ...e, variables }, (max) =>
        Math.floor(Math.random() * max),
      );
      for (const { action, text, nodeId } of evaluated.messages) {
        const data = {
          payloadVersion: 1 as const,
          revisionId,
          automationId: flow.id,
          automationName: flow.name,
          channelId: c.id,
          accountId: c.accountId,
          platform: c.platform,
          commentId: e.id,
          comment: e.text,
          username: e.username,
          action,
          text,
          nodeId,
          eventTime: e.timestamp,
          ...(e.isLive ? { liveComment: true } : {}),
        };
        if (action === "dm") {
          const session = {
            id: uuid(),
            workspace: ws,
            channelId: c.id,
            recipientId: "",
            updated: Date.now(),
            expires: Date.now() + 7 * 86400000,
            data: {
              flow,
              eventChain: [flow.id],
              base: data,
              variables,
              contactId,
              lastInteraction: 0,
              currentNodeId: "private-reply",
              ready: false,
              waiting: null,
            },
          };
          await s.insert("message_sessions", session);
          await enqueueNode(
            s,
            ctx,
            (await s.get("message_sessions", session.id))!,
            "private-reply",
            eventKey,
            true,
          );
          continue;
        }
        await s.insert("jobs", {
          id: `${eventKey}:${action}`,
          workspace: ws,
          data,
          status: "pending",
          attempts: 0,
          due: Date.now(),
          error: "",
          created: now(),
          automationId: flow.id,
          channelId: c.id,
        });
      }
    }
    await ctx.scheduler.runAfter(0, internal.delivery.pump, {});
  },
});

export const interact = internalMutation({
  args: { events: v.array(v.any()) },
  handler: async (ctx, a) => {
    const s = new Store(ctx);
    for (const event of a.events as MessagingEvent[])
      await ingestInteraction(s, ctx, event);
  },
});

async function settle(
  s: Store,
  row: Row,
  outcome: string,
  error: string,
  providerId: string | null = null,
) {
  await s.patch(row, { status: outcome, error });
  const attempt = await s.get(
    "delivery_attempts",
    `${row.id}:${row.attempts}`,
    row.workspace,
  );
  if (attempt)
    await s.patch(attempt, {
      outcome,
      error,
      provider_id: providerId,
      finished: now(),
    });
  if (["failed", "review", "cancelled"].includes(outcome))
    await (
      s.ctx as import("./_generated/server").MutationCtx
    ).scheduler.runAfter(0, internal.job_dependencies.resolve, {
      workspace: row.workspace,
      parent: row.id,
    });
  const lane = await s.get("delivery_lanes", row.channelId);
  if (lane && lane.job === row.id)
    await s.patch(lane, {
      job: null,
      nextAt: Date.now() + CHANNEL_INTERVAL_MS,
    });
}
export const pump = internalMutation({
  args: {
    cursor: v.optional(v.string()),
    roundStart: v.optional(v.string()),
    wrapped: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    const s = new Store(ctx);
    await bootstrapDependencies(s);
    await s.put("runtime_state", { id: "delivery-worker", updated: now() });
    const processing = await s.indexed(
      "jobs",
      "by_status_due",
      { status: "processing" },
      MAX_IN_FLIGHT + 1,
    );
    let active = 0;
    for (const r of processing) {
      if (r.due + LEASE_MS <= Date.now())
        await settle(
          s,
          r,
          "review",
          "Delivery was interrupted. Check Meta before sending again.",
        );
      else active++;
    }
    // Seek distinct channel keys in the index, skipping an occupied lane's
    // entire backlog. A persisted round-robin cursor bounds each transaction.
    const state = await s.get("runtime_state", "queue-cursor");
    const roundStart = a.roundStart ?? state?.cursor ?? "";
    let channel = a.cursor ?? state?.cursor ?? "";
    let visited = 0;
    let exhausted = false;
    let complete = false;
    let bytes = 0;
    for (
      ;
      visited < 32 && active < MAX_IN_FLIGHT && bytes < 2_000_000;
      visited++
    ) {
      const head = await ctx.db
        .query("jobs")
        .withIndex("by_status_channel_due", (q) =>
          q.eq("status", "pending").gt("channelId", channel),
        )
        .first();
      if (!head) {
        exhausted = true;
        break;
      }
      if (a.wrapped && head.channelId > roundStart) {
        complete = true;
        break;
      }
      channel = head.channelId;
      bytes += rowBytes(head);
      const lane = await s.get("delivery_lanes", channel);
      if (lane?.job || (lane?.nextAt ?? 0) > Date.now()) continue;
      const pending = (
        await Promise.all(
          [undefined, null].map((dependency) =>
            boundedRows(
              ctx.db
                .query("jobs")
                .withIndex("by_status_channel_dependency_due", (q) =>
                  q
                    .eq("status", "pending")
                    .eq("channelId", channel)
                    .eq("afterJob", dependency)
                    .lte("due", Date.now()),
                ),
              32,
            ),
          ),
        )
      )
        .flat()
        .sort((a, b) => a.due - b.due || a._creationTime - b._creationTime)
        .slice(0, 32);
      bytes += pending.reduce((n, row) => n + rowBytes(row), 0);
      let normalized = false;
      for (const row of pending) {
        if (row.data.afterJob) {
          const previous = await s.get(
            "jobs",
            row.data.afterJob,
            row.workspace,
          );
          if (previous) bytes += rowBytes(previous);
          if (
            !previous ||
            ["failed", "review", "cancelled"].includes(previous.status)
          ) {
            await s.patch(row, {
              status: "cancelled",
              error: "Previous content was not confirmed sent.",
            });
            normalized = true;
            await ctx.scheduler.runAfter(0, internal.job_dependencies.resolve, {
              workspace: row.workspace,
              parent: row.id,
            });
            if (bytes >= 2_000_000) break;
            continue;
          }
          if (previous.status !== "sent") {
            if (!row.afterJob) {
              await s.patch(row, { afterJob: row.data.afterJob });
              normalized = true;
            }
            if (bytes >= 2_000_000) break;
            continue;
          }
        }
        const attempt = row.attempts + 1;
        await s.patch(row, {
          status: "processing",
          attempts: attempt,
          due: Date.now(),
        });
        await s.put("delivery_lanes", {
          id: row.channelId,
          nextAt: Date.now() + CHANNEL_INTERVAL_MS,
          job: row.id,
        });
        await s.insert("delivery_attempts", {
          id: `${row.id}:${attempt}`,
          workspace: row.workspace,
          job_id: row.id,
          attempt,
          started: now(),
          finished: null,
          outcome: "processing",
          error: "",
          provider_id: null,
          dispatched: false,
        });
        await ctx.scheduler.runAfter(0, internal.send.deliver, {
          id: row.id,
          attempt,
        });
        await ctx.scheduler.runAfter(LEASE_MS, internal.delivery.watchdog, {
          id: row.id,
          attempt,
        });
        active++;
        break; // one concurrent dispatch per channel
      }
      if (normalized)
        await ctx.scheduler.runAfter(0, internal.delivery.pump, {});
    }
    await s.put("runtime_state", {
      id: "queue-cursor",
      updated: now(),
      cursor: exhausted ? "" : channel,
    });
    if (
      !exhausted &&
      !complete &&
      active < MAX_IN_FLIGHT &&
      (visited === 32 || bytes >= 2_000_000)
    )
      await ctx.scheduler.runAfter(0, internal.delivery.pump, {
        cursor: channel,
        roundStart,
        wrapped: a.wrapped ?? false,
      });
    // Wrap once after reaching the last lane. Periodic recovery and settlement
    // also wake the pump, including lanes cooling down or waiting on dependencies.
    if (exhausted && !a.wrapped && roundStart)
      await ctx.scheduler.runAfter(0, internal.delivery.pump, {
        cursor: "",
        roundStart,
        wrapped: true,
      });
  },
});
export const watchdog = internalMutation({
  args: { id: v.string(), attempt: v.number() },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      r = await s.get("jobs", a.id);
    if (
      r?.status === "processing" &&
      r.attempts === a.attempt &&
      r.due + LEASE_MS <= Date.now()
    )
      await settle(
        s,
        r,
        "review",
        "Delivery was interrupted. Check Meta before sending again.",
      );
    await ctx.scheduler.runAfter(
      CHANNEL_INTERVAL_MS,
      internal.delivery.pump,
      {},
    );
  },
});
// Called immediately before network dispatch, independently of enqueue-time
// checks. The immutable job payload is never rebuilt from an edited draft.
export const prepare = internalMutation({
  args: {
    id: v.string(),
    attempt: v.number(),
    claim: v.optional(v.string()),
    connectedAt: v.optional(v.string()),
  },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      r = await s.get("jobs", a.id);
    if (!r || r.status !== "processing" || r.attempts !== a.attempt)
      return null;
    const attempt = await s.get(
      "delivery_attempts",
      `${r.id}:${r.attempts}`,
      r.workspace,
    );
    // A duplicate action must not alter an attempt already owned by another
    // invocation, including one with a provider request already in flight.
    if (
      a.claim
        ? !attempt ||
          attempt.executionToken !== a.claim ||
          attempt.dispatchConfirmed
        : attempt?.dispatched
    )
      return null;
    const c = await s.get("channels", r.channelId, r.workspace),
      flow = await s.get("automations", r.automationId, r.workspace);
    if (
      (await stoppedBefore(s, r)) ||
      !c ||
      c.data.enabled === false ||
      !flow ||
      flow.data.status !== "active" ||
      flow.data.deletedAt ||
      flow.data.triggerEnabled === false
    ) {
      await settle(
        s,
        r,
        "cancelled",
        "Automation paused, deleted, or channel disconnected.",
      );
      return null;
    }
    if (a.claim && c.data.connectedAt !== a.connectedAt) {
      await settle(
        s,
        r,
        "cancelled",
        "Account connection changed while preparing message content.",
      );
      return null;
    }
    if (
      !["dm", "reply"].includes(r.data.action || "") ||
      typeof r.data.text !== "string" ||
      !Number.isFinite(r.data.eventTime) ||
      r.data.channelId !== c.data.id ||
      r.data.accountId !== c.data.accountId ||
      r.data.platform !== c.data.platform ||
      r.data.automationId !== r.automationId
    ) {
      await settle(
        s,
        r,
        "review",
        "Historical delivery content is incomplete or does not match its account. Verify it before sending.",
      );
      return null;
    }
    if (
      r.data.afterJob &&
      (await s.get("jobs", r.data.afterJob, r.workspace))?.status !== "sent"
    ) {
      await settle(
        s,
        r,
        "cancelled",
        "Previous content was not confirmed sent.",
      );
      return null;
    }
    const sendMode = deliverySendMode(r.data);
    if (r.data.liveComment && Date.now() - (r.data.eventTime || 0) >= 60000) {
      await settle(
        s,
        r,
        "failed",
        "The live comment is too old. Live replies are sent only during the broadcast.",
      );
      return null;
    }
    let windowStart = r.data.eventTime || 0;
    if (r.data.action === "dm" && sendMode === "within_window") {
      const session = r.data.sessionId
        ? await s.get("message_sessions", r.data.sessionId, r.workspace)
        : null;
      if (
        !r.data.recipientId ||
        !session ||
        session.channelId !== r.channelId ||
        session.recipientId !== r.data.recipientId ||
        !session.data.lastInteraction
      ) {
        await settle(
          s,
          r,
          "failed",
          "Send within 24-hour window requires a verified contact interaction and recipient.",
        );
        return null;
      }
      windowStart = session.data.lastInteraction;
    }
    if (
      r.data.action === "dm" &&
      sendMode === "private_reply" &&
      (!r.data.commentId ||
        r.data.recipientId ||
        (r.data.nodeId && r.data.nodeId !== "private-reply"))
    ) {
      await settle(
        s,
        r,
        "failed",
        "Send as a Private Reply requires a comment recipient.",
      );
      return null;
    }
    if (
      !Number.isFinite(windowStart) ||
      windowStart > Date.now() + 300000 ||
      Date.now() - windowStart >=
        (sendMode === "within_window" ? 24 * 3600000 : 7 * 86400000)
    ) {
      await settle(
        s,
        r,
        "failed",
        sendMode === "within_window"
          ? "The 24-hour conversation window has expired."
          : "The seven-day private reply window has expired.",
      );
      return null;
    }
    if (
      r.data.message?.attachment?.payload?.template_type ===
        "notification_messages" &&
      process.env.META_MARKETING_MESSAGES_ENABLED !== "true"
    ) {
      await settle(
        s,
        r,
        "failed",
        "Messenger List is not enabled for this backend.",
      );
      return null;
    }
    if (r.data.action === "reply" && (r.data.text || "").length > 1000) {
      await settle(
        s,
        r,
        "failed",
        "Public reply exceeds 1,000 characters after personalization.",
      );
      return null;
    }
    if (!deliveryMode().enabled) {
      await settle(
        s,
        r,
        "review",
        "Live delivery is disabled in this environment. No request was sent.",
      );
      return null;
    }
    if (!attempt) {
      await settle(
        s,
        r,
        "review",
        "Attempt history is missing. Verify before sending.",
      );
      return null;
    }
    // A durable dispatch fence also prevents two invocations of the same action
    // from sending concurrently. A lost response to this mutation is uncertainty,
    // never permission to dispatch again.
    const claim = a.claim || uuid();
    await s.patch(
      attempt,
      a.claim
        ? { dispatchConfirmed: true }
        : { dispatched: true, executionToken: claim },
    );
    return {
      data: r.data,
      token: c.token,
      connectedAt: c.data.connectedAt,
      claim,
    };
  },
});
export const finish = internalMutation({
  args: {
    id: v.string(),
    attempt: v.number(),
    outcome: v.union(
      v.literal("sent"),
      v.literal("failed"),
      v.literal("review"),
      v.literal("pending"),
    ),
    error: v.string(),
    providerId: v.optional(v.string()),
    recipientId: v.optional(v.string()),
    reauthorizationRequired: v.optional(v.boolean()),
    connectedAt: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      r = await s.get("jobs", a.id);
    // Ignore stale completions after a watchdog/operator decision. Never put an
    // interrupted send back in the pending queue.
    if (!r || r.status !== "processing" || r.attempts !== a.attempt) return;
    const outcome =
      a.outcome === "pending" && r.attempts >= 5 ? "failed" : a.outcome;
    await settle(s, r, outcome, a.error, a.providerId || null);
    if (a.reauthorizationRequired && a.connectedAt) {
      const channel = await s.get("channels", r.channelId, r.workspace);
      if (channel && channel.data.connectedAt === a.connectedAt)
        await s.patch(channel, {
          data: { ...channel.data, reauthorizationRequired: true },
        });
    }
    if (outcome === "sent") {
      await deliveredNode(s, ctx, r, a.recipientId);
      await resolveDependents(s, r.workspace, r.id);
    }
    if (outcome === "pending") {
      const delay = 2 ** r.attempts * 15000;
      await s.patch(r, { due: Date.now() + delay });
      await ctx.scheduler.runAfter(delay, internal.delivery.pump, {});
    }
    await ctx.scheduler.runAfter(
      CHANNEL_INTERVAL_MS,
      internal.delivery.pump,
      {},
    );
  },
});

// Persist resolved content before the provider request so safe retries reuse it.
export const freezeDynamic = internalMutation({
  args: { id: v.string(), attempt: v.number(), message: v.any() },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      row = await s.get("jobs", a.id);
    if (!row || row.status !== "processing" || row.attempts !== a.attempt)
      throw new Error("Delivery is no longer processing.");
    const { dynamicUrl, aiPrompt, aiInput, ...data } = row.data;
    void dynamicUrl;
    void aiPrompt;
    void aiInput;
    await s.patch(row, {
      data: {
        ...data,
        message: a.message,
        ...(typeof a.message?.text === "string"
          ? { text: a.message.text }
          : {}),
      },
    });
  },
});

// Called only for a fresh incoming interaction after raw signature verification.
// That interaction permits profile lookup even before the first automation or
// conversation exists. Comments alone never enter this path.
export const profileContext = internalQuery({
  args: {
    platform: v.string(),
    accountId: v.string(),
    senderId: v.string(),
    eventId: v.string(),
  },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      channel = await s.get("channels", `${a.platform}:${a.accountId}`);
    if (!channel || channel.data.enabled === false) return null;
    if (
      await s.get("events", `message:${a.platform}:${a.accountId}:${a.eventId}`)
    )
      return null;
    const scoped = {
      workspace: channel.workspace,
      platform: a.platform,
      account_id: a.accountId,
    };
    const mapped = await s.indexed("contacts", "by_messaging", {
      ...scoped,
      messaging_id: a.senderId,
    });
    const people = mapped.length
      ? mapped
      : await s.indexed("contacts", "by_person", {
          ...scoped,
          author_id: a.senderId,
        });
    const fields = people[0]?.fields || {};
    if (
      fields.full_name &&
      fields.first_name &&
      (a.platform !== "facebook" ||
        process.env.META_USER_LOCALE_ENABLED !== "true" ||
        fields.locale)
    )
      return null;
    return { token: channel.token };
  },
});
