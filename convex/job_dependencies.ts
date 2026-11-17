import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, boundedRows, rowBytes } from "./store";
// Older deployments polled dependency state directly. Reconcile their already
// terminal parents once when the new pump starts; current jobs resolve atomically
// with settlement. Each page and every dependent cleanup remain bounded.
export async function bootstrapDependencies(s: Store) {
  if (await s.get("runtime_state", "dependency-bootstrap")) return;
  await s.put("runtime_state", {
    id: "dependency-bootstrap",
    updated: new Date().toISOString(),
  });
  await (s.ctx as MutationCtx).scheduler.runAfter(
    0,
    internal.job_dependencies.reconcile,
    { cursor: null },
  );
}
export const reconcile = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, a) => {
    const s = new Store(ctx);
    const page = await ctx.db
      .query("jobs")
      .withIndex("by_status_dependency", (q) =>
        q.eq("status", "pending").gt("afterJob", null),
      )
      .paginate({
        cursor: a.cursor,
        numItems: 8,
        maximumBytesRead: 1_000_000,
        maximumRowsRead: 8,
      });
    const resolved = new Set<string>();
    for (const row of page.page) {
      const parent = await s.get("jobs", row.afterJob!, row.workspace);
      if (!parent) {
        await s.patch(row, {
          status: "cancelled",
          afterJob: null,
          error: "Previous content was not confirmed sent.",
        });
        await ctx.scheduler.runAfter(0, internal.job_dependencies.resolve, {
          workspace: row.workspace,
          parent: row.id,
        });
      } else if (
        ["sent", "failed", "review", "cancelled"].includes(parent.status) &&
        !resolved.has(parent.id)
      ) {
        resolved.add(parent.id);
        await ctx.scheduler.runAfter(0, internal.job_dependencies.resolve, {
          workspace: row.workspace,
          parent: parent.id,
        });
      }
    }
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.job_dependencies.reconcile, {
        cursor: page.continueCursor,
      });
  },
});
export async function resolveDependents(
  s: Store,
  workspace: string,
  parentId: string,
) {
  const parent = await s.get("jobs", parentId, workspace);
  if (
    !parent ||
    !["sent", "failed", "review", "cancelled"].includes(parent.status)
  )
    return;
  const ctx = s.ctx as MutationCtx;
  const rows = await boundedRows(
    ctx.db
      .query("jobs")
      .withIndex("by_after", (q) =>
        q.eq("workspace", workspace).eq("afterJob", parentId),
      ),
  );
  for (const row of rows) {
    if (row.status === "pending" && parent.status === "sent") {
      const due = Date.now() + (row.data.delayMs || 0);
      await s.patch(row, { due, afterJob: null });
      if (due > Date.now())
        await ctx.scheduler.runAt(due, internal.delivery.pump, {});
    } else if (row.status === "pending") {
      await s.patch(row, {
        status: "cancelled",
        afterJob: null,
        error: "Previous content was not confirmed sent.",
      });
      await ctx.scheduler.runAfter(0, internal.job_dependencies.resolve, {
        workspace,
        parent: row.id,
      });
    } else await s.patch(row, { afterJob: null });
  }
  if (
    rows.length === 64 ||
    rows.reduce((n, row) => n + rowBytes(row), 0) >= 1_000_000
  )
    await ctx.scheduler.runAfter(0, internal.job_dependencies.resolve, {
      workspace,
      parent: parentId,
    });
  if (parent.status === "sent")
    await ctx.scheduler.runAfter(0, internal.delivery.pump, {});
}
export const resolve = internalMutation({
  args: { workspace: v.string(), parent: v.string() },
  handler: (ctx, a) => resolveDependents(new Store(ctx), a.workspace, a.parent),
});
