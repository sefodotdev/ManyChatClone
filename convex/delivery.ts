import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Store, now, uuid, type Row } from "./store";
import { evaluateCommentFlow } from "../lib/flow";
import type { CommentEvent } from "../lib/automation";
import { liveAutomation } from "./automations";

const MAX_IN_FLIGHT = 4;
const LEASE_MS = 120000;
const CHANNEL_INTERVAL_MS = 1000;
export const ingest = internalMutation({
  args: { events: v.array(v.any()) },
  handler: async (ctx, a) => {
    const s = new Store(ctx);
    for (const e of a.events as CommentEvent[]) {
      if (
        Date.now() - e.timestamp > 7 * 86400000 ||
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
      let contactId: string | null = null;
      if (e.authorId) {
        const people = await s.indexed("contacts", "by_person", {
          workspace: ws,
          platform: e.platform,
          account_id: e.accountId,
          author_id: e.authorId,
        });
        contactId = people[0]?.id || uuid();
        if (people[0])
          await s.patch(people[0], { name: e.username, updated: now() });
        else
          await s.insert("contacts", {
            id: contactId,
            workspace: ws,
            platform: e.platform,
            account_id: e.accountId,
            author_id: e.authorId,
            name: e.username,
            subscription: "unknown",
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
      const evaluated = evaluateCommentFlow(flow, e, (max) =>
        Math.floor(Math.random() * max),
      );
      for (const { action, text, nodeId } of evaluated.messages) {
        const data = {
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
        };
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
  const lane = await s.get("delivery_lanes", row.channelId);
  if (lane && lane.job === row.id)
    await s.patch(lane, {
      job: null,
      nextAt: Date.now() + CHANNEL_INTERVAL_MS,
    });
}
export const pump = internalMutation({
  args: {},
  handler: async (ctx) => {
    const s = new Store(ctx);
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
    // Small bounded scans and one active send per account prevent scheduler fanout
    // from exceeding the provider lane or the global concurrency limit.
    const pending = await ctx.db
      .query("jobs")
      .withIndex("by_status_due", (q) =>
        q.eq("status", "pending").lte("due", Date.now()),
      )
      .take(100);
    for (const row of pending) {
      if (active >= MAX_IN_FLIGHT) break;
      const lane = await s.get("delivery_lanes", row.channelId);
      if (lane?.job || lane?.nextAt > Date.now()) continue;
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
    }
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
  args: { id: v.string(), attempt: v.number() },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      r = await s.get("jobs", a.id);
    if (!r || r.status !== "processing" || r.attempts !== a.attempt)
      return null;
    const c = await s.get("channels", r.channelId, r.workspace),
      flow = await s.get("automations", r.automationId, r.workspace);
    if (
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
    if (Date.now() - r.data.eventTime > 7 * 86400000) {
      await settle(
        s,
        r,
        "failed",
        "The seven-day private reply window has expired.",
      );
      return null;
    }
    if (
      process.env.DELIVERY_MODE !== "live" ||
      process.env.APP_ENVIRONMENT !== "production"
    ) {
      await settle(
        s,
        r,
        "review",
        "Live delivery is disabled in this environment. No request was sent.",
      );
      return null;
    }
    const attempt = await s.get(
      "delivery_attempts",
      `${r.id}:${r.attempts}`,
      r.workspace,
    );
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
    if (attempt.dispatched) return null;
    await s.patch(attempt, { dispatched: true });
    return { data: r.data, token: c.token };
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
