import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { migrate } from "./migrations";
import { dirname, resolve } from "node:path";
import type { Automation, Channel, Activity } from "./types";
const filename = resolve(
  /* turbopackIgnore: true */ process.env.DATABASE_PATH ||
    "./data/manychat.sqlite",
);
mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(filename);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS automations (id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS channels (id TEXT PRIMARY KEY,data TEXT NOT NULL,token TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS pending (id TEXT PRIMARY KEY,data TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY,data TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL,error TEXT NOT NULL DEFAULT '',created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY,attempts INTEGER NOT NULL,reset INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY,slug TEXT UNIQUE NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,created TEXT NOT NULL);
`);
for (const table of [
  "automations",
  "channels",
  "pending",
  "jobs",
  "sessions",
]) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
  }[];
  if (!columns.some((c) => c.name === "workspace")) {
    try {
      db.exec(
        `ALTER TABLE ${table} ADD COLUMN workspace TEXT NOT NULL DEFAULT 'owner'`,
      );
    } catch (error) {
      if (
        !(
          db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
        ).some((c) => c.name === "workspace")
      )
        throw error;
    }
  }
  db.exec(
    `CREATE INDEX IF NOT EXISTS ${table}_workspace ON ${table}(workspace)`,
  );
}
db.prepare(
  "INSERT OR IGNORE INTO workspaces(id,slug,name,salt,password_hash,created) VALUES('owner','owner','My workspace','','',?)",
).run(new Date().toISOString());
migrate(db);
export function automations(workspace = "owner"): Automation[] {
  return (
    db
      .prepare(
        "SELECT data FROM automations WHERE workspace=? ORDER BY rowid DESC",
      )
      .all(workspace) as { data: string }[]
  ).map((r) => JSON.parse(r.data));
}
export function channels(workspace = "owner"): Channel[] {
  return (
    db
      .prepare(
        "SELECT data FROM channels WHERE workspace=? ORDER BY rowid DESC",
      )
      .all(workspace) as { data: string }[]
  ).map((r) => JSON.parse(r.data));
}
export function allAutomations(): (Automation & { workspaceId: string })[] {
  return (
    db
      .prepare("SELECT data,workspace FROM automations ORDER BY rowid DESC")
      .all() as { data: string; workspace: string }[]
  ).map((r) => ({
    ...liveAutomation(JSON.parse(r.data)),
    workspaceId: r.workspace,
  }));
}
export function allChannels(): (Channel & { workspaceId: string })[] {
  return (
    db
      .prepare("SELECT data,workspace FROM channels ORDER BY rowid DESC")
      .all() as { data: string; workspace: string }[]
  ).map((r) => ({ ...JSON.parse(r.data), workspaceId: r.workspace }));
}
export function activity(workspace = "owner"): Activity[] {
  return (
    db
      .prepare(
        "SELECT id,data,status,error,created,attempts FROM jobs WHERE workspace=? ORDER BY created DESC,rowid DESC LIMIT 100",
      )
      .all(workspace) as {
      id: string;
      data: string;
      status: string;
      error: string;
      created: string;
      attempts: number;
    }[]
  ).map((r) => {
    const j = JSON.parse(r.data);
    return {
      id: r.id,
      automationId: j.automationId,
      automationName: j.automationName,
      platform: j.platform,
      username: j.username,
      comment: j.comment,
      action: j.action,
      status: r.status,
      error: r.error,
      text: j.text,
      revisionId: j.revisionId,
      attempts: r.attempts,
      createdAt: r.created,
    };
  });
}
export function saveAutomation(a: Automation, workspace = "owner") {
  return db
    .prepare(
      "INSERT INTO automations(id,data,workspace) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE automations.workspace=excluded.workspace",
    )
    .run(a.id, JSON.stringify(a), workspace);
}
export function saveChannel(c: Channel, token: string, workspace = "owner") {
  return db
    .prepare(
      "INSERT INTO channels(id,data,token,workspace) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,token=excluded.token WHERE channels.workspace=excluded.workspace",
    )
    .run(c.id, JSON.stringify(c), token, workspace);
}
export function stats(workspace = "owner") {
  const rows = db
    .prepare(
      "SELECT json_extract(data,'$.action') AS action,json_extract(data,'$.automationId') AS automationId,COUNT(*) AS count FROM jobs WHERE status='sent' AND workspace=? GROUP BY action,automationId",
    )
    .all(workspace) as {
    action: string;
    automationId: string;
    count: number;
  }[];
  const result = {
    sentDm: 0,
    sentReply: 0,
    byAutomation: {} as Record<string, number>,
  };
  for (const row of rows) {
    if (row.action === "dm") {
      result.sentDm += row.count;
      result.byAutomation[row.automationId] = row.count;
    } else result.sentReply += row.count;
  }
  return result;
}

// Draft edits never replace the content being evaluated by the worker.
export function liveAutomation(a: Automation): Automation {
  return {
    ...(a.published || a),
    id: a.id,
    status: a.status,
    triggerEnabled: a.triggerEnabled,
    deletedAt: a.deletedAt,
    publishedRevisionId: a.publishedRevisionId,
  };
}
export function audit(workspace: string, action: string, resource: string) {
  db.prepare(
    "INSERT INTO audit(workspace,action,resource,created) VALUES(?,?,?,?)",
  ).run(workspace, action, resource, new Date().toISOString());
}
