import { randomBytes } from "node:crypto";
import { db, audit } from "./db";
import { verifyPassword } from "./accounts";
import { equal } from "./security";
export type IdentityWorkspace = { id: string; slug: string; name: string };
export class WorkspaceAccessError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function identityWorkspaces(userId: string): IdentityWorkspace[] {
  const rows = db
    .prepare(
      "SELECT w.id,w.slug,w.name FROM workspaces w JOIN workspace_memberships m ON m.workspace=w.id WHERE m.user_id=? ORDER BY m.created,w.id",
    )
    .all(userId) as IdentityWorkspace[];
  // node:sqlite rows have a null prototype; RSC client props need plain objects.
  return rows.map(({ id, slug, name }) => ({ id, slug, name }));
}
export function activeIdentityWorkspace(
  userId: string,
): IdentityWorkspace | null {
  return (
    (db
      .prepare(
        "SELECT w.id,w.slug,w.name FROM app_users u JOIN workspace_memberships m ON m.user_id=u.id AND m.workspace=u.active_workspace JOIN workspaces w ON w.id=m.workspace WHERE u.id=?",
      )
      .get(userId) as IdentityWorkspace | undefined) || null
  );
}
function registerIdentity(userId: string) {
  db.prepare("INSERT OR IGNORE INTO app_users(id,created) VALUES(?,?)").run(
    userId,
    new Date().toISOString(),
  );
}
export function createIdentityWorkspace(
  userId: string,
  name: string,
): IdentityWorkspace {
  if (!userId) throw new WorkspaceAccessError("Sign in to continue.", 401);
  if (!name.trim() || name.trim().length > 100)
    throw new WorkspaceAccessError(
      "Use a workspace name between 1 and 100 characters.",
    );
  const workspace = {
      id: randomBytes(24).toString("hex"),
      slug: `space-${randomBytes(10).toString("hex")}`,
      name: name.trim(),
    },
    now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    registerIdentity(userId);
    db.prepare(
      "INSERT INTO workspaces(id,slug,name,salt,password_hash,created) VALUES(?,?,?,'','',?)",
    ).run(workspace.id, workspace.slug, workspace.name, now);
    db.prepare(
      "INSERT INTO workspace_memberships(user_id,workspace,created) VALUES(?,?,?)",
    ).run(userId, workspace.id, now);
    db.prepare("UPDATE app_users SET active_workspace=? WHERE id=?").run(
      workspace.id,
      userId,
    );
    audit(workspace.id, "workspace.create", workspace.id);
    db.exec("COMMIT");
    return workspace;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function switchIdentityWorkspace(
  userId: string,
  id: string,
): IdentityWorkspace {
  const workspace = db
    .prepare(
      "SELECT w.id,w.slug,w.name FROM workspaces w JOIN workspace_memberships m ON m.workspace=w.id WHERE m.user_id=? AND m.workspace=?",
    )
    .get(userId, id) as IdentityWorkspace | undefined;
  if (!workspace) throw new WorkspaceAccessError("Workspace not found.", 404);
  db.prepare("UPDATE app_users SET active_workspace=? WHERE id=?").run(
    id,
    userId,
  );
  return workspace;
}
export async function claimIdentityWorkspace(
  userId: string,
  slug: string,
  password: string,
): Promise<IdentityWorkspace> {
  if (!userId) throw new WorkspaceAccessError("Sign in to continue.", 401);
  if (!slug || slug.length > 40 || !password || password.length > 200)
    throw new WorkspaceAccessError(
      "Enter the existing workspace name and password.",
    );
  const row = db
    .prepare(
      "SELECT id,slug,name,salt,password_hash FROM workspaces WHERE slug=?",
    )
    .get(slug.trim().toLowerCase()) as
    (IdentityWorkspace & { salt: string; password_hash: string }) | undefined;
  const valid =
    row?.id === "owner"
      ? Boolean(
          process.env.OWNER_PASSWORD &&
          process.env.OWNER_PASSWORD.length >= 12 &&
          equal(password, process.env.OWNER_PASSWORD),
        )
      : await verifyPassword(
          password,
          row?.salt || "missing-workspace",
          row?.password_hash || "0".repeat(128),
        );
  if (!row || !valid)
    throw new WorkspaceAccessError(
      "Incorrect workspace name or password.",
      401,
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const owner = db
      .prepare("SELECT user_id FROM workspace_memberships WHERE workspace=?")
      .get(row.id) as { user_id: string } | undefined;
    if (owner && owner.user_id !== userId)
      throw new WorkspaceAccessError(
        "This workspace is already linked to another account.",
        409,
      );
    registerIdentity(userId);
    db.prepare(
      "INSERT OR IGNORE INTO workspace_memberships(user_id,workspace,created) VALUES(?,?,?)",
    ).run(userId, row.id, new Date().toISOString());
    db.prepare("UPDATE app_users SET active_workspace=? WHERE id=?").run(
      row.id,
      userId,
    );
    // Old password sessions cannot remain an alternate owner after an explicit link.
    db.prepare("DELETE FROM sessions WHERE workspace=?").run(row.id);
    audit(row.id, "workspace.link_identity", row.id);
    db.exec("COMMIT");
    return { id: row.id, slug: row.slug, name: row.name };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
