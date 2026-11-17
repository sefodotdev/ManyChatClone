import { reconcileRecord, reportTables } from "./reporting";
import type {
  WithoutSystemFields,
  WithOptionalSystemFields,
} from "convex/server";
import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { DataModel, Doc, TableNames } from "./_generated/dataModel";

// Flexible JSON payloads preserve the application's stable public IDs and historical
// revisions. Indexed ownership fields are validated separately by the schema.
export type Row = Record<string, any>;
export function fail(message: string, status = 400): never {
  throw new ConvexError({ message, status });
}
export const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const now = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();

// UTF-8 needs at most three bytes per UTF-16 code unit. This conservative
// estimate bounds variable historical JSON payloads without another paginated
// query (a transaction may already paginate a different collection).
export const rowBytes = (row: unknown) => JSON.stringify(row).length * 3;
export async function boundedRows<T>(
  query: AsyncIterable<T>,
  limit = 64,
  budget = 1_000_000,
): Promise<T[]> {
  const rows: T[] = [];
  let bytes = 0;
  for await (const row of query) {
    rows.push(row);
    bytes += rowBytes(row);
    if (rows.length >= limit || bytes >= budget) break;
  }
  return rows;
}

export class Store {
  private reader: QueryCtx["db"];
  constructor(public ctx: QueryCtx | MutationCtx) {
    this.reader = ctx.db;
  }
  async indexed<
    T extends Exclude<TableNames, "report_state">,
    I extends keyof DataModel[T]["indexes"] & string,
  >(
    table: T,
    index: I,
    fields: Partial<
      Record<
        DataModel[T]["indexes"][I][number] & string,
        string | number | boolean | null
      >
    >,
    limit = 10001,
  ): Promise<Doc<T>[]> {
    const rows = await this.reader
      .query(table)
      .withIndex(index, (q) => {
        let range = q as unknown as {
          eq(field: string, value: unknown): typeof range;
        };
        for (const [key, value] of Object.entries(fields))
          range = range.eq(key, value);
        return range as unknown as typeof q;
      })
      .take(limit);
    if (rows.length === 10001)
      fail(
        "This view exceeds 10,000 records. Narrow the selection or export an offline backup.",
        409,
      );
    return rows;
  }
  async get<T extends Exclude<TableNames, "report_state">>(
    table: T,
    id: string,
    workspace?: string,
  ): Promise<Doc<T> | null> {
    const row = await this.reader
      .query(table)
      .withIndex("by_stable_id", (q) =>
        (q as unknown as { eq(field: "id", value: string): typeof q }).eq(
          "id",
          id,
        ),
      )
      .unique();
    return row &&
      (workspace === undefined ||
        ("workspace" in row && row.workspace === workspace))
      ? row
      : null;
  }
  async all<
    T extends Exclude<
      TableNames,
      | "report_state"
      | "ingress_lanes"
      | "events"
      | "workspaces"
      | "account_pending"
      | "account_assets"
      | "app_users"
      | "limits"
      | "runtime_state"
      | "delivery_lanes"
      | "migration_batches"
    >,
  >(table: T, workspace: string) {
    const rows = await this.reader
      .query(table)
      .withIndex("by_workspace", (q) =>
        (
          q as unknown as { eq(field: "workspace", value: string): typeof q }
        ).eq("workspace", workspace),
      )
      .take(10001);
    if (rows.length === 10001)
      fail(
        "This view exceeds 10,000 records. Narrow the selection or export an offline backup.",
        409,
      );
    return rows;
  }
  private writer() {
    return this.ctx.db as MutationCtx["db"];
  }
  async put<T extends Exclude<TableNames, "report_state">>(
    table: T,
    value: WithoutSystemFields<Doc<T>>,
  ) {
    const old = await this.get(table, value.id);
    if (
      old &&
      ("workspace" in old ? old.workspace : undefined) !==
        ("workspace" in value ? value.workspace : undefined)
    )
      fail("Record belongs to another workspace.", 409);
    if (old)
      await this.writer().replace<T>(
        old._id,
        clean(value) as WithOptionalSystemFields<Doc<T>>,
      );
    else await this.writer().insert(table, clean(value));
    await reconcileRecord(this.ctx as MutationCtx, table, value.id, value);
  }
  async insert<T extends Exclude<TableNames, "report_state">>(
    table: T,
    value: WithoutSystemFields<Doc<T>>,
  ) {
    if (await this.get(table, value.id)) fail("Record already exists.", 409);
    await this.writer().insert(table, clean(value));
    await reconcileRecord(this.ctx as MutationCtx, table, value.id, value);
  }
  async patch(row: Row, value: Row) {
    await this.writer().patch(row._id, clean(value));
    await this.report(row);
  }
  async remove(row: Row | null) {
    if (row) {
      await this.writer().delete(row._id);
      await this.report(row);
    }
  }

  private async report(row: Row) {
    for (const table of reportTables)
      if (this.reader.normalizeId(table, row._id)) {
        await reconcileRecord(
          this.ctx as MutationCtx,
          table,
          row.id,
          await this.reader.get(row._id),
        );
        break;
      }
  }
  async audit(workspace: string, action: string, resource: string) {
    await this.insert("audit", {
      id: uuid(),
      workspace,
      action,
      resource,
      created: now(),
    });
  }
}

export type Credential = { gateway: string; session: string };
export function trusted(credential?: Credential) {
  const expected = process.env.BACKEND_GATEWAY_SECRET;
  if (!expected || expected.length < 32 || credential?.gateway !== expected)
    fail("Authentication required.", 401);
}
export async function user(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("Sign in to continue.", 401);
  return identity.subject;
}
export const publicWorkspace = (row: Row) => ({
  id: row.id as string,
  slug: row.slug as string,
  name: row.name as string,
});
export async function activeWorkspace(
  ctx: QueryCtx | MutationCtx,
  credential?: Credential,
) {
  const s = new Store(ctx);
  const identity = await ctx.auth.getUserIdentity();
  if (identity) {
    const u = await s.get("app_users", identity.subject);
    if (!u?.active_workspace) return null;
    const memberships = await s.indexed("workspace_memberships", "by_user", {
      user_id: identity.subject,
    });
    if (!memberships.some((m) => m.workspace === u.active_workspace))
      return null;
    const w = await s.get("workspaces", u.active_workspace);
    return w ? publicWorkspace(w) : null;
  }
  if (process.env.AUTH_PROVIDER !== "legacy") return null;
  if (!credential) return null;
  trusted(credential);
  const session = await s.get("sessions", credential.session);
  if (!session || session.expires <= Date.now()) return null;
  // Explicitly claimed workspaces can never be entered through old password sessions.
  if ((await s.all("workspace_memberships", session.workspace)).length)
    return null;
  const w = await s.get("workspaces", session.workspace);
  return w ? publicWorkspace(w) : null;
}
export async function requireWorkspace(
  ctx: QueryCtx | MutationCtx,
  credential?: Credential,
  expectedWorkspace?: string,
) {
  if (expectedWorkspace) {
    const identity = await ctx.auth.getUserIdentity();
    const s = new Store(ctx);
    if (identity) {
      const member = await ctx.db
        .query("workspace_memberships")
        .withIndex("by_user_workspace", (q) =>
          q.eq("user_id", identity.subject).eq("workspace", expectedWorkspace),
        )
        .unique();
      if (!member) fail("Workspace access changed. Reload to continue.", 403);
      const row = await s.get("workspaces", expectedWorkspace);
      if (!row) fail("Workspace not found.", 404);
      return publicWorkspace(row);
    }
    const legacy = await activeWorkspace(ctx, credential);
    if (!legacy || legacy.id !== expectedWorkspace)
      fail("Workspace access changed. Reload to continue.", 403);
    return legacy;
  }
  const w = await activeWorkspace(ctx, credential);
  if (!w) fail("Sign in to your workspace to continue.", 401);
  return w;
}
