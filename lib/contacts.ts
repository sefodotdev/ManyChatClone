import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { Contact, FlowMetrics, WorkspaceSettings } from "./types";
import type { CommentEvent } from "./automation";

export function recordContact(workspace: string, event: CommentEvent) {
  if (!event.authorId) return null;
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `INSERT INTO contacts(id,workspace,platform,account_id,author_id,name,created,updated) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(workspace,platform,account_id,author_id) DO UPDATE SET name=excluded.name,updated=excluded.updated RETURNING id`,
    )
    .get(
      randomUUID(),
      workspace,
      event.platform,
      event.accountId,
      event.authorId,
      event.username,
      now,
      now,
    ) as { id: string };
  return row.id;
}
export function contacts(workspace: string, search = "", page = 1, tag = "") {
  const where = `workspace=? AND (name LIKE ? ESCAPE '\\' OR author_id LIKE ? ESCAPE '\\') ${tag ? "AND EXISTS(SELECT 1 FROM contact_tags ct WHERE ct.workspace=contacts.workspace AND ct.contact_id=contacts.id AND ct.tag_id=?)" : ""}`;
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const params = [workspace, pattern, pattern, ...(tag ? [tag] : [])];
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM contacts WHERE ${where}`)
      .get(...params) as { n: number }
  ).n;
  const rows = db
    .prepare(
      `SELECT * FROM contacts WHERE ${where} ORDER BY updated DESC,id LIMIT 25 OFFSET ?`,
    )
    .all(...params, (page - 1) * 25) as Record<string, string>[];
  const items: Contact[] = rows.map((r) => ({
    id: r.id,
    platform: r.platform as Contact["platform"],
    accountId: r.account_id,
    authorId: r.author_id,
    name: r.name,
    subscription: r.subscription as Contact["subscription"],
    createdAt: r.created,
    updatedAt: r.updated,
    tags: db
      .prepare(
        "SELECT t.id,t.name FROM tags t JOIN contact_tags ct ON ct.tag_id=t.id AND ct.workspace=t.workspace WHERE ct.workspace=? AND ct.contact_id=? ORDER BY t.name",
      )
      .all(workspace, r.id) as { id: string; name: string }[],
  }));
  return { items, total, page };
}
export function flowMetrics(workspace: string, id: string): FlowMetrics {
  const runs = db
    .prepare(
      "SELECT COUNT(*) AS runs,COUNT(DISTINCT contact_id) AS uniqueContacts FROM runs WHERE workspace=? AND automation_id=?",
    )
    .get(workspace, id) as { runs: number; uniqueContacts: number };
  const counts = db
    .prepare(
      `SELECT status,json_extract(data,'$.action') AS action,COUNT(*) AS n FROM jobs WHERE workspace=? AND json_extract(data,'$.automationId')=? GROUP BY status,action`,
    )
    .all(workspace, id) as { status: string; action: string; n: number }[];
  const result: FlowMetrics = {
    ...runs,
    repliesAccepted: 0,
    dmsAccepted: 0,
    failed: 0,
    review: 0,
  };
  for (const r of counts) {
    if (r.status === "sent") {
      if (r.action === "dm") result.dmsAccepted += r.n;
      else result.repliesAccepted += r.n;
    }
    if (r.status === "failed") result.failed += r.n;
    if (r.status === "review") result.review += r.n;
  }
  return result;
}
export function workspaceSettings(workspace: string): WorkspaceSettings {
  const row = db
    .prepare("SELECT data FROM workspace_settings WHERE workspace=?")
    .get(workspace) as { data: string } | undefined;
  const w = db
    .prepare("SELECT name FROM workspaces WHERE id=?")
    .get(workspace) as { name: string } | undefined;
  return {
    name: w?.name || "My workspace",
    timezone: "UTC",
    collapsedNav: false,
    ...(row ? JSON.parse(row.data) : {}),
  };
}

export function contactById(workspace: string, id: string): Contact | null {
  const row = db
    .prepare("SELECT * FROM contacts WHERE workspace=? AND id=?")
    .get(workspace, id) as Record<string, string> | undefined;
  if (!row) return null;
  return {
    id: row.id,
    platform: row.platform as Contact["platform"],
    accountId: row.account_id,
    authorId: row.author_id,
    name: row.name,
    subscription: row.subscription as Contact["subscription"],
    createdAt: row.created,
    updatedAt: row.updated,
    tags: db
      .prepare(
        "SELECT t.id,t.name FROM tags t JOIN contact_tags ct ON ct.tag_id=t.id AND ct.workspace=t.workspace WHERE ct.workspace=? AND ct.contact_id=? ORDER BY t.name",
      )
      .all(workspace, id) as { id: string; name: string }[],
  };
}
