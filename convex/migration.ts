import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { Store, fail, now } from "./store";
import type { TableNames } from "./_generated/dataModel";

export const tables = [
  "workspaces",
  "app_users",
  "workspace_memberships",
  "automations",
  "channels",
  "revisions",
  "contacts",
  "message_sessions",
  "tags",
  "contact_tags",
  "sequences",
  "sequence_memberships",
  "trigger_schedules",
  "runs",
  "folders",
  "workspace_settings",
  "audit",
  "jobs",
  "events",
  "inbox",
  "stop_fences",
  "delivery_attempts",
  "delivery_reviews",
  "template_installations",
  "pending",
  "account_assets",
  "account_pending",
  "sessions",
  "limits",
] as const;
// Admin-only record lookup for migration reconciliation; never exported publicly.
export const record = internalQuery({
  args: { table: v.string(), id: v.string() },
  handler: async (ctx, a) => {
    if (!tables.includes(a.table as (typeof tables)[number]))
      fail("Invalid migration table.");
    return new Store(ctx).get(
      a.table as Exclude<TableNames, "report_state">,
      a.id,
    );
  },
});
export const page = internalQuery({
  args: { table: v.string(), cursor: v.optional(v.string()) },
  handler: async (ctx, a) => {
    if (!tables.includes(a.table as (typeof tables)[number]))
      fail("Invalid migration table.");
    return ctx.db
      .query(a.table as Exclude<TableNames, "report_state">)
      .paginate({
        cursor: a.cursor || null,
        numItems: 100,
        maximumBytesRead: 1_000_000,
        maximumRowsRead: 100,
      });
  },
});
export const importBatch = internalMutation({
  args: {
    batch: v.string(),
    digest: v.string(),
    table: v.string(),
    rows: v.array(v.any()),
  },
  handler: async (ctx, a) => {
    if (
      process.env.MIGRATION_MODE !== "import" ||
      process.env.DELIVERY_MODE === "live"
    )
      fail(
        "Import requires MIGRATION_MODE=import and live delivery disabled.",
        409,
      );
    if (
      !tables.includes(a.table as (typeof tables)[number]) ||
      a.rows.length > 100
    )
      fail("Invalid migration batch.");
    const s = new Store(ctx),
      old = await s.get("migration_batches", a.batch);
    if (old) {
      if (old.digest !== a.digest) fail("Migration batch digest changed.", 409);
      return { imported: old.count, resumed: true };
    }
    for (const input of a.rows) {
      const row = { ...input };
      if (a.table === "sequence_memberships") row.status = "paused";
      if (a.table === "trigger_schedules") row.status = "cancelled";
      if (
        a.table === "jobs" &&
        ["pending", "processing"].includes(row.status)
      ) {
        row.status = "review";
        row.error = `Migration quarantine (${input.status}). Verify Meta before resolving. No automatic replay.`;
      }
      if (a.table === "delivery_attempts" && row.outcome === "processing") {
        row.outcome = "review";
        row.finished = now();
        row.error =
          "Migration quarantine: interrupted provider outcome requires review.";
      }
      // Invalidate one-time OAuth material instead of resurrecting an old grant.
      if (a.table === "pending" || a.table === "account_pending")
        row.expires = Math.min(row.expires, Date.now() - 1);
      await s.insert(a.table as Exclude<TableNames, "report_state">, row);
    }
    await s.insert("migration_batches", {
      id: a.batch,
      digest: a.digest,
      count: a.rows.length,
      created: now(),
    });
    return { imported: a.rows.length, resumed: false };
  },
});
export const verify = internalQuery({
  args: {},
  handler: async (ctx) => {
    const result: Record<string, { count: number; review?: number }> = {};
    for (const table of tables) {
      const rows = await ctx.db.query(table).take(10001);
      if (rows.length > 10000)
        fail(
          "Verification needs paginated export for tables above 10,000 rows.",
          409,
        );
      result[table] = {
        count: rows.length,
        ...(table === "jobs"
          ? { review: rows.filter((r: any) => r.status === "review").length }
          : {}),
      };
    }
    return result;
  },
});
