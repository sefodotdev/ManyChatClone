import type { MutationCtx } from "./_generated/server";
import type { TableNames } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { ConvexError } from "convex/values";

export const reportTables = [
  "contacts",
  "jobs",
  "runs",
  "contact_tags",
  "delivery_attempts",
  "delivery_reviews",
] as const;
type ReportTable = (typeof reportTables)[number];
type RecordData = Record<string, any>;
type Contribution = { scope: string; metric: string; sort: number };
const key = (workspace: string, c: Contribution) =>
  JSON.stringify([workspace, c.scope, c.metric, c.sort]);
function contributions(table: ReportTable, row: RecordData): Contribution[] {
  const result: Contribution[] = [];
  const add = (scope: string, metric: string, sort = 0) =>
    result.push({ scope, metric, sort });
  if (table === "contacts") {
    add("workspace", "contacts");
    add(`channel:${row.platform}:${row.account_id}`, "contacts");
  }
  if (table === "contact_tags") add(`tag:${row.tag_id}`, "usage");
  if (table === "runs") {
    add(`flow:${row.automation_id}`, "runs");
    if (row.contact_id)
      add(`flow:${row.automation_id}`, `contact:${row.contact_id}`);
  }
  if (table === "jobs")
    for (const scope of [
      "workspace",
      `flow:${row.automationId}`,
      `channel:${row.channelId}`,
    ]) {
      add(scope, `status:${row.status}`);
      add(scope, `created:${row.status}`, Date.parse(row.created));
      add(scope, `due:${row.status}`, row.due);
      if (row.status === "sent" && ["dm", "reply"].includes(row.data.action))
        add(scope, `sent:${row.data.action}`);
    }
  if (table === "delivery_attempts" && row.outcome === "sent" && row.finished)
    add("workspace", "accepted-time", Date.parse(row.finished));
  if (table === "delivery_reviews" && row.outcome === "sent")
    add("workspace", "accepted-time", Date.parse(row.created));
  return result.filter((c) => Number.isFinite(c.sort));
}
async function adjust(
  ctx: MutationCtx,
  workspace: string,
  c: Contribution,
  delta: number,
) {
  const id = key(workspace, c);
  const row = await ctx.db
    .query("report_totals")
    .withIndex("by_stable_id", (q) => q.eq("id", id))
    .unique();
  const count = (row?.count || 0) + delta;
  if (count < 0) throw new Error("Reporting aggregate drift: negative count.");
  if (row) {
    if (count) await ctx.db.patch(row._id, { count });
    else await ctx.db.delete(row._id);
  } else if (count)
    await ctx.db.insert("report_totals", { id, workspace, ...c, count });
  if (c.metric.startsWith("contact:") && (!row || count === 0))
    await adjust(
      ctx,
      workspace,
      { ...c, metric: "uniqueContacts", sort: 0 },
      count === 0 ? -1 : 1,
    );
}
// A per-record contribution ledger makes backfill idempotent and safe when
// business mutations interleave with reconciliation, edits, merges or deletes.
export async function reconcileRecord(
  ctx: MutationCtx,
  table: TableNames,
  id: string,
  row: RecordData | null,
) {
  if (!(reportTables as readonly string[]).includes(table)) return;
  const ledgerId = JSON.stringify([table, id]);
  const old = await ctx.db
    .query("report_ledger")
    .withIndex("by_stable_id", (q) => q.eq("id", ledgerId))
    .unique();
  const next = row ? contributions(table as ReportTable, row) : [];
  if (
    row &&
    ["delivery_attempts", "delivery_reviews"].includes(table) &&
    next.length
  ) {
    const job = await ctx.db
      .query("jobs")
      .withIndex("by_stable_id", (q) => q.eq("id", row.job_id))
      .unique();
    if (job && job.workspace === row.workspace)
      next.push(
        ...next.map((c) => ({ ...c, scope: `channel:${job.channelId}` })),
      );
  }
  const previous = old?.entries || [];
  const previousKeys = new Set(previous.map((c) => key(old!.workspace, c)));
  const nextKeys = new Set(next.map((c) => key(row!.workspace, c)));
  for (const c of previous)
    if (!nextKeys.has(key(old!.workspace, c)))
      await adjust(ctx, old!.workspace, c, -1);
  for (const c of next)
    if (!previousKeys.has(key(row!.workspace, c)))
      await adjust(ctx, row!.workspace, c, 1);
  if (row) {
    const value = { id: ledgerId, workspace: row.workspace, entries: next };
    if (old) await ctx.db.replace(old._id, value);
    else await ctx.db.insert("report_ledger", value);
  } else if (old) await ctx.db.delete(old._id);
}
export const backfill = internalMutation({
  args: {
    schedule: v.optional(v.boolean()),
    table: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, a) => {
    const index = a.table || 0;
    if (!Number.isInteger(index) || index < 0 || index >= reportTables.length)
      throw new Error("Invalid reporting table.");
    const table = reportTables[index];
    const page = await ctx.db
      .query(table)
      .paginate({
        cursor: a.cursor || null,
        numItems: 64,
        maximumBytesRead: 1_000_000,
        maximumRowsRead: 64,
      });
    for (const row of page.page) await reconcileRecord(ctx, table, row.id, row);
    const nextTable = page.isDone ? index + 1 : index;
    const nextCursor = page.isDone ? null : page.continueCursor;
    if (
      a.schedule !== false &&
      (!page.isDone || index + 1 < reportTables.length)
    )
      await ctx.scheduler.runAfter(0, internal.reporting.backfill, {
        table: page.isDone ? index + 1 : index,
        cursor: page.isDone ? null : page.continueCursor,
      });
    const state = await ctx.db.query("report_state").unique();
    const completed = [
      ...new Set([
        ...(state?.completed || []),
        ...(page.isDone ? [index] : []),
      ]),
    ];
    const ready = !!state?.ready || completed.length === reportTables.length;
    if (state) await ctx.db.patch(state._id, { ready, completed });
    else await ctx.db.insert("report_state", { ready, completed });
    return {
      done: page.isDone && index + 1 === reportTables.length,
      table: nextTable,
      cursor: nextCursor,
      count: page.page.length,
    };
  },
});
export const bootstrap = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.db.query("report_state").unique())) {
      await ctx.db.insert("report_state", { ready: false });
      await ctx.scheduler.runAfter(0, internal.reporting.backfill, {});
    }
  },
});
export function unavailable(): never {
  throw new ConvexError({
    message:
      "Exact reporting is being reconciled. Try again after the bounded backfill completes.",
    status: 503,
  });
}
