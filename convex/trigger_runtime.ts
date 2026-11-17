import { publishedAutomation } from "../lib/automation-document";
import { stopEpoch, stoppedSince, stoppedBefore } from "./stop_controls";
import { contactEvents } from "./contact_events";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, now, uuid, type Row } from "./store";
import type { Automation } from "../lib/types";
import type { MessagingEvent } from "../lib/messaging-events";
import {
  entryTriggers,
  customFieldKey,
  messagingTriggerMatches,
  triggerDate,
  type EntryTrigger,
  type TriggerType,
} from "../lib/triggers";
import { messageNodes } from "../lib/message-content";
import { enqueueNode } from "./conversation";

export function currentFlow(row: Row): Automation {
  return publishedAutomation(row.data);
}
export const live = (flow: Automation) =>
  flow.status === "active" && !flow.deletedAt && flow.triggerEnabled !== false;

export async function startWindowFlow(
  s: Store,
  ctx: MutationCtx,
  flow: Automation,
  person: Row,
  eventId: string,
  type: TriggerType | "sequence",
  chain: string[] = [],
  text = "",
) {
  if (
    !live(flow) ||
    person.workspace === undefined ||
    chain.includes(flow.id) ||
    chain.length >= 20
  )
    return false;
  if (
    await stoppedBefore(s, {
      workspace: person.workspace,
      automationId: flow.id,
      channelId: flow.channelId,
      _creationTime: Infinity,
    })
  )
    return false;
  const channel = await s.get("channels", flow.channelId, person.workspace);
  if (
    !channel ||
    channel.data.enabled === false ||
    channel.data.platform !== person.platform ||
    channel.data.accountId !== person.account_id
  )
    return false;
  const runId = `${eventId}:${flow.id}`;
  if (await s.get("runs", runId, person.workspace)) return false;
  const proactive =
    !type.startsWith("instagram-") && !type.startsWith("facebook-");
  let lastInteraction = person.last_interaction || 0;
  if (person.messaging_id) {
    const sessions = await s.indexed("message_sessions", "by_recipient", {
      channelId: flow.channelId,
      recipientId: person.messaging_id,
    });
    lastInteraction = Math.max(
      lastInteraction,
      ...sessions
        .filter((r) => r.workspace === person.workspace)
        .map((r) => r.data.lastInteraction || 0),
    );
  }
  const reason = !person.messaging_id
    ? "This contact has no verified messaging recipient."
    : proactive && person.subscription === "unsubscribed"
      ? "This contact has unsubscribed."
      : !lastInteraction ||
          lastInteraction > Date.now() + 300000 ||
          Date.now() - lastInteraction >= 86400000
        ? "The contact's 24-hour messaging window is closed."
        : "";
  await s.insert("runs", {
    id: runId,
    workspace: person.workspace,
    automation_id: flow.id,
    revision_id: flow.publishedRevisionId || `legacy:${flow.id}`,
    contact_id: person.id,
    created: now(),
    triggerType: type,
    outcome: reason ? "skipped" : "started",
    ...(reason ? { reason } : {}),
  });
  if (reason) return false;
  // The saved entry can also serve comment triggers. A genuine messaging/contact
  // event always uses the verified recipient; it can never send a private reply.
  const windowFlow: Automation = {
    ...flow,
    messageNodes: messageNodes(flow).map((node) =>
      node.id === "private-reply"
        ? { ...node, sendMode: "within_window" }
        : node,
    ),
  };
  const variables = {
    ...person.fields,
    contact_id: person.id,
    subscription_status: person.subscription,
    ...(text ? { last_text_input: text } : {}),
  };
  const session = {
    id: uuid(),
    workspace: person.workspace,
    channelId: flow.channelId,
    recipientId: person.messaging_id,
    updated: Date.now(),
    expires: Date.now() + 7 * 86400000,
    data: {
      flow: windowFlow,
      variables,
      contactId: person.id,
      lastInteraction,
      currentNodeId: "private-reply",
      ready: false,
      waiting: null,
      eventChain: [...chain, flow.id],
      base: {
        revisionId: flow.publishedRevisionId || `legacy:${flow.id}`,
        automationId: flow.id,
        automationName: flow.name,
        channelId: channel.id,
        accountId: person.account_id,
        platform: person.platform,
        commentId: "",
        comment: text,
        username: person.name,
        action: "dm" as const,
        eventTime: lastInteraction,
        triggerType: type,
      },
    },
  };
  await s.insert("message_sessions", session);
  await enqueueNode(
    s,
    ctx,
    (await s.get("message_sessions", session.id, person.workspace))!,
    "private-reply",
    runId,
  );
  return true;
}

export async function messagingContact(
  s: Store,
  e: MessagingEvent,
  channel: Row,
) {
  const scoped = {
    workspace: channel.workspace,
    platform: e.platform,
    account_id: e.accountId,
  };
  const mapped = await s.indexed("contacts", "by_messaging", {
    ...scoped,
    messaging_id: e.senderId,
  });
  const people = mapped.length
    ? mapped
    : await s.indexed("contacts", "by_person", {
        ...scoped,
        author_id: e.senderId,
      });
  const old = people[0];
  if (e.optinStatus) return old || null;
  const id = old?.id || uuid();
  const fields = {
    ...old?.fields,
    ...e.variables,
    contact_id: id,
    subscription_status: old?.subscription || "unknown",
    ...(e.text ? { last_text_input: e.text } : {}),
  };
  const value = {
    fields,
    name:
      e.variables?.full_name ||
      old?.name ||
      `${e.platform === "facebook" ? "Messenger" : "Instagram"} contact`,
    messaging_id: e.senderId,
    last_interaction:
      e.opensWindow !== false
        ? Math.max(old?.last_interaction || 0, e.timestamp)
        : old?.last_interaction || 0,
    updated: now(),
  };
  if (old) await contactEvents(s).change(old, value);
  else
    await contactEvents(s).create({
      id,
      ...scoped,
      author_id: e.senderId,
      subscription: "unknown",
      created: now(),
      ...value,
    });
  return (await s.get("contacts", id, channel.workspace))!;
}
export async function bindMessagingRecipient(
  s: Store,
  ctx: MutationCtx,
  person: Row,
  recipientId: string,
  channelId: string,
) {
  const duplicates = await s.indexed("contacts", "by_messaging", {
    workspace: person.workspace,
    platform: person.platform,
    account_id: person.account_id,
    messaging_id: recipientId,
  });
  let merged: Row = { ...person, messaging_id: recipientId };
  for (const duplicate of duplicates.filter((row) => row.id !== person.id)) {
    merged = {
      ...merged,
      fields: { ...merged.fields, ...duplicate.fields, contact_id: person.id },
      custom_fields: { ...merged.custom_fields, ...duplicate.custom_fields },
      last_interaction: Math.max(
        merged.last_interaction || 0,
        duplicate.last_interaction || 0,
      ),
      subscription:
        merged.subscription === "unsubscribed" ||
        duplicate.subscription === "unsubscribed"
          ? "unsubscribed"
          : duplicate.subscription === "subscribed"
            ? "subscribed"
            : merged.subscription,
    };
    for (const run of await s.indexed("runs", "by_contact", {
      workspace: person.workspace,
      contact_id: duplicate.id,
    }))
      await s.patch(run, { contact_id: person.id });
    for (const tag of await s.indexed("contact_tags", "by_contact", {
      workspace: person.workspace,
      contact_id: duplicate.id,
    })) {
      const id = JSON.stringify([person.workspace, person.id, tag.tag_id]);
      if (!(await s.get("contact_tags", id, person.workspace)))
        await s.insert("contact_tags", {
          id,
          workspace: person.workspace,
          contact_id: person.id,
          tag_id: tag.tag_id,
        });
      await s.remove(tag);
    }
    const existing = await s.indexed("sequence_memberships", "by_contact", {
      workspace: person.workspace,
      contact_id: person.id,
    });
    for (const membership of await s.indexed(
      "sequence_memberships",
      "by_contact",
      { workspace: person.workspace, contact_id: duplicate.id },
    )) {
      if (existing.some((row) => row.sequence_id === membership.sequence_id))
        await s.remove(membership);
      else await s.patch(membership, { contact_id: person.id });
    }
    for (const timer of await s.indexed("trigger_schedules", "by_contact", {
      workspace: person.workspace,
      contactId: duplicate.id,
    }))
      await s.remove(timer);
    for (const session of await s.indexed("message_sessions", "by_recipient", {
      channelId,
      recipientId,
    }))
      if (
        session.workspace === person.workspace &&
        session.data.contactId === duplicate.id
      )
        await s.patch(session, {
          data: {
            ...session.data,
            contactId: person.id,
            variables: { ...session.data.variables, contact_id: person.id },
          },
        });
    await s.remove(duplicate);
  }
  const { _id: ignoredId, _creationTime: ignoredCreation, ...fields } = merged;
  void ignoredId;
  void ignoredCreation;
  await contactEvents(s).change(person, fields);
  for (const row of await s.all("automations", person.workspace)) {
    const flow = currentFlow(row);
    if (live(flow) && flow.channelId === channelId)
      for (const trigger of entryTriggers(flow).filter(
        (t) => t.enabled && t.type === "date-time",
      ))
        await scheduleContactDate(s, ctx, flow, trigger, { ...merged });
  }
}
export async function routeMessaging(
  s: Store,
  ctx: MutationCtx,
  e: MessagingEvent,
  channel: Row,
  person: Row,
  eventId: string,
) {
  if (e.optinStatus || e.payload?.startsWith("mc:")) return false;
  for (const row of (await s.all("automations", channel.workspace)).reverse()) {
    const flow = currentFlow(row);
    if (!live(flow) || flow.channelId !== channel.id) continue;
    const trigger = entryTriggers(flow).find((t) =>
      messagingTriggerMatches(t, { ...e, kind: e.kind || "message" }),
    );
    if (trigger) {
      if (
        e.kind === "referral" &&
        e.ref &&
        trigger.payloadField &&
        customFieldKey.test(trigger.payloadField)
      ) {
        const fields = person.custom_fields || {};
        if (
          Object.hasOwn(fields, trigger.payloadField) ||
          Object.keys(fields).length < 100
        ) {
          const custom_fields = { ...fields, [trigger.payloadField]: e.ref };
          await contactEvents(s).change(person, {
            custom_fields,
            updated: now(),
          });
          person = { ...person, custom_fields };
        }
      }
      await startWindowFlow(
        s,
        ctx,
        flow,
        person,
        eventId,
        trigger.type,
        [],
        e.text,
      );
      return true;
    }
  }
  return false;
}

export async function scheduleContactDate(
  s: Store,
  ctx: MutationCtx,
  flow: Automation,
  t: EntryTrigger,
  person: Row,
) {
  const id = JSON.stringify([person.workspace, flow.id, t.id, person.id]);
  const old = await s.get("trigger_schedules", id, person.workspace);
  const epoch = await stopEpoch(s, person.workspace, flow.id, flow.channelId);
  const stopped =
    old &&
    (await stoppedSince(
      s,
      { ...old, channelId: flow.channelId },
      old.stopEpoch,
    ));
  let due: number | null = null;
  try {
    due = triggerDate(t, person.custom_fields || {});
  } catch {
    /* Invalid contact values do not create timers. */
  }
  const revisionId = flow.publishedRevisionId || `legacy:${flow.id}`;
  if (
    old?.due === due &&
    !stopped &&
    old.revisionId === revisionId &&
    old.status !== "cancelled"
  )
    return;
  if (
    due === null ||
    due <= Date.now() ||
    due > Date.now() + 365 * 86400000 ||
    !t.enabled
  ) {
    if (old) await s.patch(old, { status: "cancelled", token: uuid() });
    return;
  }
  const token = uuid();
  await s.put("trigger_schedules", {
    id,
    stopEpoch: epoch,
    workspace: person.workspace,
    automationId: flow.id,
    revisionId,
    triggerId: t.id,
    contactId: person.id,
    due,
    token,
    status: "pending",
  });
  await ctx.scheduler.runAt(due, internal.triggers.fireDate, {
    workspace: person.workspace,
    id,
    token,
  });
}

export async function emitContactChange(
  s: Store,
  table: string,
  before: Row | null,
  after: Row | null,
  context: { chain: string[]; origin?: string },
) {
  const row = after || before;
  if (!row?.workspace || context.chain.length >= 20) return;
  if (!["contacts", "contact_tags", "sequence_memberships"].includes(table))
    return;
  const flows = (await s.all("automations", row.workspace))
    .map(currentFlow)
    .filter(
      (a) =>
        live(a) &&
        a.entryTriggers?.some(
          (t) =>
            t.enabled &&
            !t.type.startsWith("facebook-") &&
            !t.type.startsWith("instagram-"),
        ),
    );
  if (!flows.length) return;
  const changed = (
    old: Record<string, string> = {},
    next: Record<string, string> = {},
  ) =>
    Object.fromEntries(
      [...new Set([...Object.keys(old), ...Object.keys(next)])]
        .filter((key) => (old[key] || "") !== (next[key] || ""))
        .map((key) => [key, next[key] || ""]),
    );
  const fields =
    table === "contacts" && before && after
      ? changed(
          {
            ...before.fields,
            full_name: before.name,
            subscription_status: before.subscription,
          },
          {
            ...after.fields,
            full_name: after.name,
            subscription_status: after.subscription,
          },
        )
      : {};
  const customFields =
    table === "contacts" && before && after
      ? changed(before.custom_fields, after.custom_fields)
      : {};
  if (
    table === "contacts" &&
    (!after ||
      (before &&
        !Object.keys(fields).length &&
        !Object.keys(customFields).length))
  )
    return;
  if (table !== "contacts" && !!before === !!after) return;
  const event = {
    workspace: row.workspace,
    contactId: table === "contacts" ? row.id : row.contact_id,
    eventId: uuid(),
    stopEpochs: Object.fromEntries(
      await Promise.all(
        flows.map(async (flow) => [
          flow.id,
          await stopEpoch(s, row.workspace, flow.id, flow.channelId),
        ]),
      ),
    ),
    ...(context.origin ? { origin: context.origin } : {}),
    chain: context.chain,
    ...(table === "contacts"
      ? { created: !before, fields, customFields }
      : table === "contact_tags"
        ? { tagId: row.tag_id, tagRemoved: !after }
        : { sequenceId: row.sequence_id, sequenceRemoved: !after }),
  };
  await (s.ctx as MutationCtx).scheduler.runAfter(
    0,
    internal.triggers.contactChanged,
    { event },
  );
}
