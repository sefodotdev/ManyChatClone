import type { Store } from "./store";
import { unavailable } from "./reporting";
export async function reportingReady(s: Store) {
  return !!(await s.ctx.db.query("report_state").unique())?.ready;
}
export async function total(
  s: Store,
  workspace: string,
  scope: string,
  metric: string,
) {
  const row = await s.ctx.db
    .query("report_totals")
    .withIndex("by_scope", (q) =>
      q
        .eq("workspace", workspace)
        .eq("scope", scope)
        .eq("metric", metric)
        .eq("sort", 0),
    )
    .unique();
  return row?.count || 0;
}
export async function boundary(
  s: Store,
  workspace: string,
  scope: string,
  metric: string,
  direction: "asc" | "desc",
) {
  return (
    (
      await s.ctx.db
        .query("report_totals")
        .withIndex("by_scope", (q) =>
          q.eq("workspace", workspace).eq("scope", scope).eq("metric", metric),
        )
        .order(direction)
        .first()
    )?.sort ?? null
  );
}
export async function flowMetrics(s: Store, ws: string, id: string) {
  if (!(await reportingReady(s))) {
    const runs = await s.indexed(
      "runs",
      "by_flow",
      { workspace: ws, automation_id: id },
      129,
    );
    const jobs = await s.indexed(
      "jobs",
      "by_flow",
      { workspace: ws, automationId: id },
      129,
    );
    if (runs.length > 128 || jobs.length > 128) unavailable();
    return {
      runs: runs.length,
      uniqueContacts: new Set(runs.map((r) => r.contact_id).filter(Boolean))
        .size,
      repliesAccepted: jobs.filter(
        (j) => j.status === "sent" && j.data.action === "reply",
      ).length,
      dmsAccepted: jobs.filter(
        (j) => j.status === "sent" && j.data.action === "dm",
      ).length,
      failed: jobs.filter((j) => j.status === "failed").length,
      review: jobs.filter((j) => j.status === "review").length,
    };
  }
  const scope = `flow:${id}`;
  const [runs, uniqueContacts, repliesAccepted, dmsAccepted, failed, review] =
    await Promise.all(
      [
        "runs",
        "uniqueContacts",
        "sent:reply",
        "sent:dm",
        "status:failed",
        "status:review",
      ].map((metric) => total(s, ws, scope, metric)),
    );
  return { runs, uniqueContacts, repliesAccepted, dmsAccepted, failed, review };
}
export async function contactCount(s: Store, ws: string) {
  if (await reportingReady(s)) return total(s, ws, "workspace", "contacts");
  const rows = await s.indexed(
    "contacts",
    "by_workspace",
    { workspace: ws },
    129,
  );
  if (rows.length > 128) unavailable();
  return rows.length;
}
export async function queueTotals(s: Store, ws: string) {
  const result = [];
  const ready = await reportingReady(s);
  for (const status of ["pending", "processing", "review"]) {
    if (ready) {
      const count = await total(s, ws, "workspace", `status:${status}`);
      if (count)
        result.push({
          status,
          count,
          oldest: new Date(
            (await boundary(s, ws, "workspace", `created:${status}`, "asc"))!,
          ).toISOString(),
          nextDue: (await boundary(
            s,
            ws,
            "workspace",
            `due:${status}`,
            "asc",
          ))!,
        });
    } else {
      const rows = await s.indexed(
        "jobs",
        "by_workspace_status",
        { workspace: ws, status },
        129,
      );
      if (rows.length > 128) unavailable();
      if (rows.length)
        result.push({
          status,
          count: rows.length,
          oldest: rows[0].created,
          nextDue: Math.min(...rows.map((r) => r.due)),
        });
    }
  }
  return result;
}
