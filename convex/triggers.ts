import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Store } from "./store";
import { stoppedBefore, stoppedSince } from "./stop_controls";
import {
  currentFlow,
  live,
  scheduleContactDate,
  startWindowFlow,
} from "./trigger_runtime";
import {
  entryTriggers,
  contactTriggerMatches,
  type ContactChange,
} from "../lib/triggers";

export const contactChanged = internalMutation({
  args: { event: v.any() },
  handler: async (ctx, { event }: { event: ContactChange }) => {
    const s = new Store(ctx),
      person = await s.get("contacts", event.contactId, event.workspace);
    if (!person || event.chain.length >= 20) return;
    const key = `contact:${event.workspace}:${event.eventId}`;
    if (await s.get("events", key)) return;
    await s.insert("events", { id: key, created: Date.now() });
    for (const row of await s.all("automations", event.workspace)) {
      const flow = currentFlow(row);
      if (
        !live(flow) ||
        (event.stopEpochs && !Object.hasOwn(event.stopEpochs, flow.id)) ||
        (await stoppedSince(
          s,
          {
            workspace: event.workspace,
            automationId: flow.id,
            channelId: flow.channelId,
            _creationTime: 0,
          },
          event.stopEpochs?.[flow.id],
        )) ||
        flow.channelId !== `${person.platform}:${person.account_id}`
      )
        continue;
      for (const trigger of entryTriggers(flow).filter(
        (t) => t.enabled && t.type === "date-time",
      ))
        if (
          event.created ||
          (trigger.dateMode === "field" &&
            Object.hasOwn(event.customFields || {}, trigger.field))
        )
          await scheduleContactDate(s, ctx, flow, trigger, person);
      const trigger = entryTriggers(flow).find((t) =>
        contactTriggerMatches(t, event),
      );
      if (trigger) {
        if (event.origin) {
          const direct =
            (await s.get(
              "runs",
              `${event.origin}:${flow.id}`,
              event.workspace,
            )) || (await s.get("runs", event.origin, event.workspace));
          if (direct?.automation_id === flow.id) continue;
        }
        await startWindowFlow(
          s,
          ctx,
          flow,
          { ...person, fields: { ...person.fields, ...event.fields } },
          event.origin ? `contact-origin:${event.origin}` : key,
          trigger.type,
          event.chain,
        );
      }
    }
  },
});
export const dateSweep = internalMutation({
  args: {
    workspace: v.string(),
    automationId: v.string(),
    revisionId: v.string(),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const s = new Store(ctx),
      row = await s.get("automations", args.automationId, args.workspace);
    if (!row) return;
    const flow = currentFlow(row);
    if (!live(flow) || flow.publishedRevisionId !== args.revisionId) return;
    const dates = entryTriggers(flow).filter(
      (t) => t.enabled && t.type === "date-time",
    );
    if (!dates.length) return;
    const page = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspace", args.workspace))
      .paginate({ cursor: args.cursor, numItems: 100 });
    for (const person of page.page)
      if (flow.channelId === `${person.platform}:${person.account_id}`)
        for (const trigger of dates)
          await scheduleContactDate(s, ctx, flow, trigger, person);
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.triggers.dateSweep, {
        ...args,
        cursor: page.continueCursor,
      });
  },
});
export const fireDate = internalMutation({
  args: { workspace: v.string(), id: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const s = new Store(ctx),
      timer = await s.get("trigger_schedules", args.id, args.workspace);
    if (
      !timer ||
      timer.token !== args.token ||
      timer.status !== "pending" ||
      timer.due > Date.now()
    )
      return;
    const row = await s.get("automations", timer.automationId, args.workspace),
      person = await s.get("contacts", timer.contactId, args.workspace);
    const flow = row && currentFlow(row);
    if (
      !person ||
      !flow ||
      !live(flow) ||
      (await stoppedSince(
        s,
        { ...timer, channelId: flow.channelId },
        timer.stopEpoch,
      )) ||
      flow.publishedRevisionId !== timer.revisionId ||
      !entryTriggers(flow).some(
        (t) => t.id === timer.triggerId && t.enabled && t.type === "date-time",
      )
    ) {
      await s.patch(timer, { status: "cancelled" });
      return;
    }
    await s.patch(timer, { status: "fired" });
    await startWindowFlow(
      s,
      ctx,
      flow,
      person,
      `date:${args.id}:${args.token}`,
      "date-time",
    );
  },
});

export const sequenceStep = internalMutation({
  args: {
    workspace: v.string(),
    membershipId: v.string(),
    token: v.string(),
    step: v.number(),
    due: v.number(),
  },
  handler: async (ctx, args) => {
    const s = new Store(ctx),
      membership = await s.get(
        "sequence_memberships",
        args.membershipId,
        args.workspace,
      );
    if (
      !membership ||
      membership.token !== args.token ||
      membership.status !== "subscribed" ||
      membership.step !== args.step ||
      args.due > Date.now()
    )
      return;
    const sequence = await s.get(
        "sequences",
        membership.sequence_id,
        args.workspace,
      ),
      person = await s.get("contacts", membership.contact_id, args.workspace);
    if (!sequence || !person || sequence.data.enabled === false) return;
    const step = membership.steps[args.step];
    if (!step) return;
    const expectedDue =
      membership.started +
      membership.steps
        .slice(0, args.step + 1)
        .reduce((total, item) => total + item.delaySeconds * 1000, 0);
    if (args.due !== expectedDue) return;
    const row = await s.get("automations", step.automationId, args.workspace);
    if (
      row &&
      !(await stoppedBefore(s, {
        workspace: args.workspace,
        automationId: step.automationId,
        channelId: currentFlow(row).channelId,
        _creationTime: membership._creationTime,
      }))
    )
      await startWindowFlow(
        s,
        ctx,
        currentFlow(row),
        person,
        `sequence:${membership.id}:${membership.token}:${args.step}`,
        "sequence",
      );
    const next = args.step + 1;
    await s.patch(membership, { step: next });
    if (membership.steps[next]) {
      const due = args.due + membership.steps[next].delaySeconds * 1000;
      await ctx.scheduler.runAt(due, internal.triggers.sequenceStep, {
        ...args,
        step: next,
        due,
      });
    }
  },
});
