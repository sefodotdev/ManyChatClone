import type {
  GenericDatabaseReader,
  GenericDatabaseWriter,
  GenericDataModel,
} from "convex/server";
import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { TableNames } from "./_generated/dataModel";

// Flexible JSON payloads preserve the application's stable public IDs and historical
// revisions. Indexed ownership fields are validated separately by the schema.
export type Row = Record<string, any>;
export function fail(message: string, status = 400): never {
  throw new ConvexError({ message, status });
}
export const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const now = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();

export class Store {
  private reader: GenericDatabaseReader<GenericDataModel>;
  constructor(public ctx: QueryCtx | MutationCtx) {
    this.reader = ctx.db as GenericDatabaseReader<GenericDataModel>;
  }
  async indexed(
    table: TableNames,
    index: string,
    fields: Record<string, any>,
    limit = 10001,
  ): Promise<Row[]> {
    const rows = await this.reader
      .query(table)
      .withIndex(index, (q) => {
        let range: any = q;
        for (const [key, value] of Object.entries(fields))
          range = range.eq(key, value);
        return range;
      })
      .take(limit);
    if (rows.length === 10001)
      fail(
        "This view exceeds 10,000 records. Narrow the selection or export an offline backup.",
        409,
      );
    return rows;
  }
  async get(
    table: TableNames,
    id: string,
    workspace?: string,
  ): Promise<Row | null> {
    const row = await this.reader
      .query(table)
      .withIndex("by_stable_id", (q) => q.eq("id", id))
      .unique();
    return row && (workspace === undefined || row.workspace === workspace)
      ? row
      : null;
  }
  all(table: TableNames, workspace: string) {
    return this.indexed(table, "by_workspace", { workspace });
  }
  private writer() {
    return this.ctx.db as GenericDatabaseWriter<GenericDataModel>;
  }
  async put(table: TableNames, value: Row) {
    const old = await this.get(table, value.id);
    if (old && old.workspace !== value.workspace)
      fail("Record belongs to another workspace.", 409);
    if (old) await this.writer().replace(old._id, clean(value));
    else await this.writer().insert(table, clean(value));
  }
  async insert(table: TableNames, value: Row) {
    if (await this.get(table, value.id)) fail("Record already exists.", 409);
    await this.writer().insert(table, clean(value));
  }
  async patch(row: Row, value: Row) {
    await this.writer().patch(row._id, clean(value));
  }
  async remove(row: Row | null) {
    if (row) await this.writer().delete(row._id);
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
) {
  const w = await activeWorkspace(ctx, credential);
  if (!w) fail("Sign in to your workspace to continue.", 401);
  return w;
}
