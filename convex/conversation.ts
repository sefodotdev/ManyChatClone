import { stoppedBefore, stopEpoch } from "./stop_controls";
import {
  hydrateAutomation,
  publishedAutomation,
} from "../lib/automation-document";
import { type AutomationStep } from "../lib/automation-steps";
import {
  branchTarget,
  collectionValue,
  contentMessage,
  messageNodes,
  messageSendMode,
  nodeButtons,
  nodeSummary,
  type ContentBlock,
  type MessageNode,
} from "../lib/message-content";
import { nameVariables, renderVariables } from "../lib/message-variables";
import type { MessagingEvent } from "../lib/messaging-events";
import { decideStep } from "../lib/step-decisions";
import { scheduledDelay, validTimezone } from "../lib/step-scheduling";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import { contactEvents } from "./contact_events";
import { Store, now, type Row } from "./store";
import {
  bindMessagingRecipient,
  messagingContact,
  routeMessaging,
} from "./trigger_runtime";

export async function enqueueNode(
  s: Store,
  ctx: MutationCtx,
  session: Row,
  nodeId: string,
  eventKey: string,
  initial = false,
) {
  let d = session.data;
  const contact = d.contactId
    ? await s.get("contacts", d.contactId, session.workspace)
    : null;
  if (contact)
    d = {
      ...d,
      variables: {
        ...d.variables,
        ...contact.fields,
        contact_id: contact.id,
        subscription_status: contact.subscription,
      },
    };
  contactEvents(s).chain = d.eventChain || [];
  const count = (d.executedSteps || 0) + 1;
  if (count > 100) {
    await s.patch(session, {
      data: {
        ...d,
        ready: false,
        waiting: null,
        stepError: "Conversation stopped after 100 steps.",
      },
    });
    return;
  }
  d = { ...d, executedSteps: count };
  session = { ...session, data: d };
  const flow = d.flow;
  const step: AutomationStep | undefined = flow.steps?.find(
    (n: AutomationStep) => n.id === nodeId,
  );
  if (step && step.type !== "ai") {
    await executeStep(s, ctx, session, step, eventKey);
    return;
  }
  const node: MessageNode | undefined =
    step?.type === "ai"
      ? {
          id: step.id,
          name: step.name,
          sendMode: "within_window",
          quickReplies: [],
          blocks: [
            { id: "ai-reply", type: "text", text: "AI reply", buttons: [] },
          ],
        }
      : messageNodes(flow).find((n) => n.id === nodeId);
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
        payloadVersion: 1,
        action: "dm",
        sendMode,
        nodeId,
        ...(step?.type === "ai"
          ? {
              aiPrompt: step.prompt,
              aiInput: d.variables.last_text_input || "",
            }
          : {}),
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

async function executeStep(
  s: Store,
  ctx: MutationCtx,
  session: Row,
  step: AutomationStep,
  eventKey: string,
) {
  let d = {
    ...session.data,
    currentNodeId: step.id,
    ready: false,
    waiting: null,
  };
  let { handle } = decideStep(step, d.variables, {
    random: Math.random(),
    firstNameFallback: d.flow.firstNameFallback,
  });
  if (step.type === "randomizer") {
    const contact = d.contactId
      ? await s.get("contacts", d.contactId, session.workspace)
      : null;
    const key = `${d.flow.id}:${step.id}`;
    const previous =
      step.randomEveryTime === false
        ? contact?.randomizerChoices?.[key]
        : undefined;
    handle = decideStep(step, d.variables, {
      random: Math.random(),
      previousChoice: previous,
    }).handle;
    if (contact && step.randomEveryTime === false && handle !== previous)
      await contactEvents(s).change(contact, {
        randomizerChoices: { ...contact.randomizerChoices, [key]: handle },
      });
  }
  if (step.type === "actions") {
    const contact = d.contactId
      ? await s.get("contacts", d.contactId, session.workspace)
      : null;
    const { values: variables } = decideStep(step, d.variables, {
      random: 0,
      firstNameFallback: d.flow.firstNameFallback,
    });
    for (const action of step.actions) {
      if (action.type !== "set_field" && contact) {
        if (!(await s.get("tags", action.tagId, session.workspace))) {
          await s.patch(session, {
            data: { ...d, stepError: "The action's tag no longer exists." },
          });
          return;
        }
        const id = JSON.stringify([
          session.workspace,
          contact.id,
          action.tagId,
        ]);
        if (action.type === "remove_tag")
          await contactEvents(s).removeTag(
            await s.get("contact_tags", id, session.workspace),
          );
        else
          await contactEvents(s).applyTag({
            id,
            workspace: session.workspace,
            contact_id: contact.id,
            tag_id: action.tagId,
          });
      }
    }
    d = { ...d, variables };
    if (contact)
      await contactEvents(s).change(contact, {
        fields: variables,
        ...(variables.full_name ? { name: variables.full_name } : {}),
        updated: now(),
      });
  }
  if (step.type === "start_automation") {
    const row = await s.get(
      "automations",
      step.automationId,
      session.workspace,
    );
    const target = row ? publishedAutomation(row.data) : undefined;
    if (
      !target ||
      target.status !== "active" ||
      target.deletedAt ||
      target.triggerEnabled === false ||
      target.channelId !== session.channelId ||
      target.platform !== d.flow.platform
    ) {
      await s.patch(session, {
        data: {
          ...d,
          stepError: "The selected automation is unavailable for this account.",
        },
      });
      return;
    }
    // Starting a flow inside a conversation sends its entry message through the
    // verified recipient/window, never as another comment private reply.
    const flow = {
      ...target,
      messageNodes: messageNodes(target).map((n) =>
        n.id === "private-reply"
          ? { ...n, sendMode: "within_window" as const }
          : n,
      ),
    };
    d = {
      ...d,
      flow,
      base: {
        ...d.base,
        automationId: target.id,
        automationName: target.name,
        revisionId: target.publishedRevisionId || `legacy:${target.id}`,
      },
    };
    await s.patch(session, { data: d, updated: Date.now() });
    await s.insert("runs", {
      id: `${eventKey}:start:${step.id}:${d.executedSteps}`,
      workspace: session.workspace,
      automation_id: target.id,
      revision_id: d.base.revisionId,
      contact_id: d.contactId || null,
      created: now(),
    });
    await enqueueNode(
      s,
      ctx,
      { ...session, data: d },
      "private-reply",
      `${eventKey}:start:${d.executedSteps}`,
    );
    return;
  }
  if (step.type === "smart_delay") {
    const workspace = await s.get(
      "workspace_settings",
      session.workspace,
      session.workspace,
    );
    let due: number | null;
    const timezone =
      validTimezone(d.variables.timezone) ||
      validTimezone(workspace?.data.timezone) ||
      "UTC";
    try {
      due = scheduledDelay(
        step,
        Date.now(),
        d.variables,
        workspace?.data.timezone || "UTC",
      );
    } catch (error) {
      await s.patch(session, {
        data: { ...d, stepError: (error as Error).message },
        updated: Date.now(),
      });
      return;
    }
    if (due === null) {
      await s.patch(session, {
        data: {
          ...d,
          stepError: "The selected delay date has already passed.",
        },
        updated: Date.now(),
      });
      return;
    }
    const token = `${eventKey}:${step.id}:${d.executedSteps}`;
    d = {
      ...d,
      waiting: {
        type: "smart_delay",
        stopEpoch: await stopEpoch(
          s,
          session.workspace,
          d.flow.id,
          session.channelId,
        ),
        token,
        due,
        sendHours: step.sendHours || null,
        timezone,
      },
    };
    await s.patch(session, { data: d, updated: Date.now() });
    await s.patch(session, {
      expires: Math.max(session.expires, due + 7 * 86400000),
    });
    await ctx.scheduler.runAt(due, internal.delivery.resumeStep, {
      sessionId: session.id,
      workspace: session.workspace,
      nodeId: step.id,
      token,
      eventKey,
    });
    return;
  }
  await s.patch(session, { data: d, updated: Date.now() });
  const target = branchTarget(d.flow, step.id, handle);
  if (target)
    await enqueueNode(
      s,
      ctx,
      { ...session, data: d },
      target,
      `${eventKey}:${step.id}`,
    );
}
export async function deliveredNode(
  s: Store,
  ctx: MutationCtx,
  job: Row,
  recipientId?: string,
) {
  if (
    !job.data.sessionId ||
    (await stoppedBefore(
      s,
      job as {
        workspace: string;
        automationId: string;
        channelId: string;
        _creationTime: number;
      },
    ))
  )
    return;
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
    if (contact)
      await bindMessagingRecipient(
        s,
        ctx,
        contact,
        recipientId,
        session.channelId,
      );
  }
  const d = session.data;
  if (!job.data.lastInNode || d.currentNodeId !== job.data.nodeId) return;
  await s.patch(session, {
    data: { ...d, ready: true, waiting: job.data.collection || null },
  });
  // Interactive messages keep their buttons available. Their Next Step is a
  // fallback after a contact reply; collection continues after a validated answer.
  const delivered = messageNodes(hydrateAutomation(d.flow)).find(
    (node) => node.id === job.data.nodeId,
  );
  if (
    (job.data.nodeId === "private-reply" &&
      job.data.sendMode !== "within_window") ||
    job.data.collection ||
    (delivered &&
      nodeButtons(delivered).some((button) => button.action === "node"))
  )
    return;
  const target = branchTarget(
    hydrateAutomation(d.flow),
    job.data.nodeId,
    job.data.nodeId === "private-reply" ? "response" : "next",
  );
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
  contactEvents(s).chain = [];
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
  contactEvents(s).origin = eventKey;
  const prior = (
    await s.indexed("message_sessions", "by_recipient", {
      channelId: c.id,
      recipientId: e.senderId,
    })
  )
    .filter((row) => row.workspace === c.workspace && row.expires > Date.now())
    .sort((a, b) => b.updated - a.updated)[0];
  const priorFlow = prior
    ? await s.get("automations", prior.data.flow.id, c.workspace)
    : null;
  const continuing =
    prior &&
    priorFlow?.data.status === "active" &&
    !priorFlow.data.deletedAt &&
    priorFlow.data.triggerEnabled !== false &&
    (!e.kind || e.kind === "message") &&
    (prior.data.waiting ||
      !prior.data.ready ||
      branchTarget(
        hydrateAutomation(prior.data.flow),
        prior.data.currentNodeId,
        prior.data.currentNodeId === "private-reply" ? "response" : "next",
      ));
  if (continuing)
    contactEvents(s).chain = prior.data.eventChain || [prior.data.flow.id];
  const person = await messagingContact(s, e, c);
  if (
    person &&
    !continuing &&
    (await routeMessaging(s, ctx, e, c, person, eventKey))
  )
    return;
  if (e.optinStatus) {
    const people = await s.indexed("contacts", "by_messaging", {
      workspace: c.workspace,
      platform: e.platform,
      account_id: e.accountId,
      messaging_id: e.senderId,
    });
    for (const person of people)
      await contactEvents(s).change(person, {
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
  const contact = d.contactId
    ? await s.get("contacts", d.contactId, c.workspace)
    : null;
  // Refresh before any early return or retry rendering, not just a successful
  // branch. Contact edits and newly fetched profiles must survive in the session.
  d.variables = {
    ...d.variables,
    ...contact?.fields,
    ...e.variables,
    ...(contact
      ? {
          contact_id: contact.id,
          subscription_status: contact.subscription,
          subscribed: contact.fields?.subscribed || "",
        }
      : {}),
    ...(e.text ? { last_text_input: e.text } : {}),
  };
  const node = messageNodes(hydrateAutomation(d.flow)).find(
    (n) => n.id === d.currentNodeId,
  );
  if (!node) {
    if (
      d.flow.steps?.some((step: AutomationStep) => step.id === d.currentNodeId)
    ) {
      const variables = d.variables;
      await s.patch(session, {
        data: {
          ...d,
          variables,
          lastInteraction: Math.max(d.lastInteraction || 0, e.timestamp),
        },
        updated: Date.now(),
      });
      if (contact)
        await contactEvents(s).change(contact, {
          fields: { ...contact.fields, ...variables },
          updated: now(),
        });
    }
    return;
  }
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
  if (!d.ready || (!e.text && !parts && !e.optinStatus)) return;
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
          payloadVersion: 1,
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
  const variables = {
    ...d.variables,
    ...captured,
  };
  if (contact)
    await contactEvents(s).change(contact, {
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
