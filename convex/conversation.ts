import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, now, type Row } from "./store";
import {
  branchTarget,
  collectionValue,
  contentMessage,
  messageNodes,
  messageSendMode,
  nodeButtons,
  nodeSummary,
  type ContentBlock,
} from "../lib/message-content";
import { nameVariables, renderVariables } from "../lib/message-variables";
import type { MessagingEvent } from "../lib/messaging-events";

export async function enqueueNode(
  s: Store,
  ctx: MutationCtx,
  session: Row,
  nodeId: string,
  eventKey: string,
  initial = false,
) {
  const d = session.data,
    flow = d.flow;
  const node = messageNodes(flow).find((n) => n.id === nodeId);
  if (!node) return;
  const sendMode = messageSendMode(node);
  if ((sendMode === "private_reply") !== initial)
    throw new Error(
      "Message delivery method does not match its place in the conversation.",
    );
  let previous = "",
    delay = 0;
  const blocks = node.blocks.filter((b) => b.type !== "delay");
  for (const block of node.blocks) {
    if (block.type === "delay") {
      delay += block.seconds * 1000;
      continue;
    }
    const id = initial ? `${eventKey}:dm` : `${eventKey}:${nodeId}:${block.id}`;
    let message: Record<string, unknown> | undefined,
      preparationError = "";
    try {
      message =
        block.type === "dynamic"
          ? undefined
          : contentMessage(
              block,
              node,
              session.id,
              d.variables,
              flow.firstNameFallback,
            );
    } catch (error) {
      preparationError =
        error instanceof Error
          ? error.message
          : "Message content could not be prepared.";
    }
    await s.insert("jobs", {
      id,
      ...(previous ? { afterJob: previous } : {}),
      workspace: session.workspace,
      data: {
        ...d.base,
        action: "dm",
        sendMode,
        nodeId,
        ...(block.type === "dynamic"
          ? {
              dynamicUrl: block.url,
              variables: d.variables,
              contentNode: node,
              contentBlockId: block.id,
              fallback: flow.firstNameFallback || "there",
            }
          : {}),
        text:
          block.type === "text"
            ? renderVariables(block.text, d.variables, flow.firstNameFallback)
            : block.type === "collection"
              ? renderVariables(
                  block.prompt,
                  d.variables,
                  flow.firstNameFallback,
                )
              : nodeSummary({ ...node, blocks: [block] }),
        ...(message ? { message } : {}),
        sessionId: session.id,
        ...(initial ? {} : { recipientId: session.recipientId }),
        eventTime: initial ? d.base.eventTime : d.lastInteraction,
        ...(previous ? { afterJob: previous } : {}),
        delayMs: delay,
        lastInNode: block.id === blocks.at(-1)?.id,
        ...(block.type === "collection" || block.type === "messenger_list"
          ? { collection: block }
          : {}),
      },
      status: preparationError ? "failed" : "pending",
      attempts: 0,
      due: Date.now() + delay,
      error: preparationError,
      created: now(),
      automationId: flow.id,
      channelId: session.channelId,
    });
    if (preparationError) break;
    if (!previous && delay)
      await ctx.scheduler.runAfter(delay, internal.delivery.pump, {});
    previous = id;
    delay = 0;
  }
  await s.patch(session, {
    data: { ...d, currentNodeId: nodeId, ready: false, waiting: null },
    updated: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.delivery.pump, {});
}
export async function deliveredNode(
  s: Store,
  ctx: MutationCtx,
  job: Row,
  recipientId?: string,
) {
  if (!job.data.sessionId) return;
  let session = await s.get(
    "message_sessions",
    job.data.sessionId,
    job.workspace,
  );
  if (!session) return;
  if (recipientId && !session.recipientId) {
    await s.patch(session, { recipientId });
    session = { ...session, recipientId };
    const contact = session.data.contactId
      ? await s.get("contacts", session.data.contactId, job.workspace)
      : null;
    if (contact) await s.patch(contact, { messaging_id: recipientId });
  }
  const d = session.data;
  if (!job.data.lastInNode || d.currentNodeId !== job.data.nodeId) return;
  await s.patch(session, {
    data: { ...d, ready: true, waiting: job.data.collection || null },
  });
  // Interactive messages keep their buttons available. Their Next Step is a
  // fallback after a contact reply; collection continues after a validated answer.
  const delivered = messageNodes(d.flow).find(
    (node) => node.id === job.data.nodeId,
  );
  if (
    job.data.nodeId === "private-reply" ||
    job.data.collection ||
    (delivered &&
      nodeButtons(delivered).some((button) => button.action === "node"))
  )
    return;
  const target = branchTarget(d.flow, job.data.nodeId, "next");
  if (target)
    await enqueueNode(
      s,
      ctx,
      { ...session, data: { ...d, ready: true } },
      target,
      job.id,
    );
}
export async function ingestInteraction(
  s: Store,
  ctx: MutationCtx,
  e: MessagingEvent,
) {
  if (
    Date.now() - e.timestamp > 24 * 3600000 ||
    e.timestamp > Date.now() + 300000
  )
    return;
  const c = await s.get("channels", `${e.platform}:${e.accountId}`);
  if (!c || c.data.enabled === false) return;
  const eventKey = `message:${e.platform}:${e.accountId}:${e.id}`;
  if (await s.get("events", eventKey)) return;
  await s.insert("events", { id: eventKey, created: Date.now() });
  if (e.optinStatus) {
    const people = await s.indexed("contacts", "by_messaging", {
      workspace: c.workspace,
      platform: e.platform,
      account_id: e.accountId,
      messaging_id: e.senderId,
    });
    for (const person of people)
      await s.patch(person, {
        subscription: e.optinStatus,
        fields: {
          ...person.fields,
          subscription_status: e.optinStatus,
          subscribed:
            person.fields?.subscribed ||
            (e.optinStatus === "subscribed"
              ? new Date(e.timestamp).toISOString()
              : ""),
        },
        updated: now(),
      });
  }
  const parts = e.payload?.split(":");
  let session: Row | null = null;
  if (parts?.[0] === "mc" && parts.length === 4)
    session = await s.get("message_sessions", parts[1], c.workspace);
  else if (e.payload) return;
  else {
    const sessions = await s.indexed("message_sessions", "by_recipient", {
      channelId: c.id,
      recipientId: e.senderId,
    });
    session =
      sessions
        .filter((r) => r.expires > Date.now())
        .sort((a, b) => b.updated - a.updated)[0] || null;
  }
  if (
    !session ||
    session.channelId !== c.id ||
    session.recipientId !== e.senderId ||
    session.expires < Date.now()
  )
    return;
  const d = session.data,
    current = await s.get("automations", d.flow.id, c.workspace);
  if (
    !current ||
    current.data.status !== "active" ||
    current.data.deletedAt ||
    current.data.triggerEnabled === false
  )
    return;
  const node = messageNodes(d.flow).find((n) => n.id === d.currentNodeId);
  if (!node) return;
  // Every genuine reply refreshes the window, even if it fails a collection
  // validator or has no fallback branch. URL buttons have no reply payload.
  if (!e.optinStatus) {
    if (
      parts &&
      (parts[2] !== node.id ||
        !nodeButtons(node).some(
          (button) => button.id === parts[3] && button.action === "node",
        ))
    )
      return;
    d.lastInteraction = Math.max(d.lastInteraction || 0, e.timestamp);
    await s.patch(session, {
      data: d,
      updated: Date.now(),
      expires: Date.now() + 7 * 86400000,
    });
  }
  if (!d.ready) return;
  let target: string | undefined,
    captured: Record<string, string> = {};
  if (e.optinStatus) {
    if (
      e.optinStatus !== "subscribed" ||
      parts?.[2] !== node.id ||
      parts?.[3] !== "optin" ||
      d.waiting?.type !== "messenger_list"
    )
      return;
    captured = {
      subscription_status: "subscribed",
      subscribed: d.variables.subscribed || new Date(e.timestamp).toISOString(),
    };
    target =
      branchTarget(d.flow, node.id, "optin") ||
      branchTarget(d.flow, node.id, "next");
  } else if (parts) {
    if (
      parts[2] !== node.id ||
      !nodeButtons(node).some((b) => b.id === parts[3] && b.action === "node")
    )
      return;
    target = branchTarget(d.flow, node.id, parts[3]);
  } else if (d.waiting?.type === "messenger_list") {
    // A normal message is not consent. Only verified opt-in may continue the
    // subscription's output or its Next Step fallback.
    return;
  } else if (d.waiting?.type === "collection") {
    const collection = d.waiting as Extract<
      ContentBlock,
      { type: "collection" }
    >;
    const value = collectionValue(collection.field, e.text);
    if (value === null) {
      const id = `${eventKey}:retry`;
      await s.insert("jobs", {
        id,
        workspace: c.workspace,
        data: {
          ...d.base,
          action: "dm",
          sendMode: "within_window",
          nodeId: node.id,
          recipientId: e.senderId,
          eventTime: e.timestamp,
          text: renderVariables(
            collection.retry,
            d.variables,
            d.flow.firstNameFallback,
          ),
          sessionId: session.id,
        },
        status: "pending",
        attempts: 0,
        due: Date.now(),
        error: "",
        created: now(),
        automationId: d.flow.id,
        channelId: c.id,
      });
      await ctx.scheduler.runAfter(0, internal.delivery.pump, {});
      return;
    }
    captured = {
      [collection.field]: value,
      ...(collection.field === "full_name" ? nameVariables(value) : {}),
    };
    target = branchTarget(
      d.flow,
      node.id,
      node.id === "private-reply" ? "response" : "next",
    );
  } else if (node.id === "private-reply") {
    target = branchTarget(d.flow, node.id, "response");
    if (!target && nodeButtons(node).some((button) => button.action === "node"))
      return;
  } else if (nodeButtons(node).some((button) => button.action === "node")) {
    target = branchTarget(d.flow, node.id, "next");
    if (!target) return;
  } else return;
  const contact = d.contactId
    ? await s.get("contacts", d.contactId, c.workspace)
    : null;
  const variables = {
    ...d.variables,
    ...e.variables,
    ...(contact
      ? {
          subscription_status: contact.subscription,
          subscribed: contact.fields?.subscribed || "",
        }
      : {}),
    ...captured,
    last_text_input: e.text,
  };
  if (contact)
    await s.patch(contact, {
      fields: variables,
      ...(captured.full_name || e.variables?.full_name
        ? { name: captured.full_name || e.variables?.full_name }
        : {}),
      updated: now(),
    });
  const nextData = {
    ...d,
    variables,
    lastInteraction: Math.max(d.lastInteraction || 0, e.timestamp),
    ready: false,
    waiting: null,
  };
  await s.patch(session, {
    data: nextData,
    updated: Date.now(),
    expires: Date.now() + 7 * 86400000,
  });
  if (target)
    await enqueueNode(s, ctx, { ...session, data: nextData }, target, eventKey);
}
