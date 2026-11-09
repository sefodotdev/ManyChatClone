import type { DatabaseSync } from "node:sqlite";

// Migrations run under one write lock so app and worker can start concurrently.
export function migrate(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied TEXT NOT NULL)",
    );
    if (
      !db.prepare("SELECT version FROM schema_migrations WHERE version=1").get()
    ) {
      db.exec(`
        CREATE TABLE revisions(id TEXT PRIMARY KEY, workspace TEXT NOT NULL, automation_id TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL);
        CREATE INDEX revisions_flow ON revisions(workspace,automation_id,created);
        CREATE TABLE contacts(id TEXT PRIMARY KEY, workspace TEXT NOT NULL, platform TEXT NOT NULL, account_id TEXT NOT NULL, author_id TEXT NOT NULL, name TEXT NOT NULL, subscription TEXT NOT NULL DEFAULT 'unknown', created TEXT NOT NULL, updated TEXT NOT NULL, UNIQUE(workspace,platform,account_id,author_id));
        CREATE INDEX contacts_workspace ON contacts(workspace,updated);
        CREATE TABLE tags(id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(workspace,name));
        CREATE TABLE contact_tags(workspace TEXT NOT NULL,contact_id TEXT NOT NULL,tag_id TEXT NOT NULL,PRIMARY KEY(workspace,contact_id,tag_id));
        CREATE TABLE runs(id TEXT PRIMARY KEY,workspace TEXT NOT NULL,automation_id TEXT NOT NULL,revision_id TEXT NOT NULL,contact_id TEXT,created TEXT NOT NULL);
        CREATE INDEX runs_flow ON runs(workspace,automation_id,created);
        CREATE TABLE folders(id TEXT PRIMARY KEY,workspace TEXT NOT NULL,name TEXT NOT NULL,UNIQUE(workspace,name));
        CREATE TABLE workspace_settings(workspace TEXT PRIMARY KEY,data TEXT NOT NULL);
        CREATE TABLE audit(id INTEGER PRIMARY KEY,workspace TEXT NOT NULL,action TEXT NOT NULL,resource TEXT NOT NULL,created TEXT NOT NULL);
        CREATE INDEX audit_workspace ON audit(workspace,created);
      `);
      const legacy = db
        .prepare("SELECT id,data,workspace FROM automations")
        .all() as { id: string; data: string; workspace: string }[];
      for (const row of legacy) {
        const a = JSON.parse(row.data);
        if (a.status === "draft") continue;
        const revisionId = `legacy:${row.id}`;
        db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(
          revisionId,
          row.workspace,
          row.id,
          row.data,
          a.updatedAt,
        );
        a.publishedRevisionId = revisionId;
        a.publishedAt = a.updatedAt;
        a.published = JSON.parse(row.data);
        db.prepare(
          "UPDATE automations SET data=? WHERE id=? AND workspace=?",
        ).run(JSON.stringify(a), row.id, row.workspace);
      }
      db.prepare("INSERT INTO schema_migrations VALUES(1,?)").run(
        new Date().toISOString(),
      );
    }
    if (
      !db.prepare("SELECT version FROM schema_migrations WHERE version=2").get()
    ) {
      db.exec(
        "CREATE TABLE runtime_state(id TEXT PRIMARY KEY,updated TEXT NOT NULL)",
      );
      db.prepare("INSERT INTO schema_migrations VALUES(2,?)").run(
        new Date().toISOString(),
      );
    }
    if (
      !db.prepare("SELECT version FROM schema_migrations WHERE version=3").get()
    ) {
      db.exec(`CREATE TABLE app_users(id TEXT PRIMARY KEY,active_workspace TEXT,created TEXT NOT NULL);
        CREATE TABLE workspace_memberships(user_id TEXT NOT NULL,workspace TEXT NOT NULL UNIQUE,created TEXT NOT NULL,PRIMARY KEY(user_id,workspace));
        CREATE INDEX workspace_memberships_user ON workspace_memberships(user_id);`);
      db.prepare("INSERT INTO schema_migrations VALUES(3,?)").run(
        new Date().toISOString(),
      );
    }
    if (
      !db.prepare("SELECT version FROM schema_migrations WHERE version=4").get()
    ) {
      db.exec(`
        CREATE TABLE delivery_attempts(id INTEGER PRIMARY KEY,workspace TEXT NOT NULL,job_id TEXT NOT NULL,attempt INTEGER NOT NULL,started TEXT NOT NULL,finished TEXT,outcome TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',provider_id TEXT,UNIQUE(workspace,job_id,attempt));
        CREATE INDEX delivery_attempts_job ON delivery_attempts(workspace,job_id,id);
        CREATE TABLE delivery_reviews(id INTEGER PRIMARY KEY,workspace TEXT NOT NULL,job_id TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,note TEXT NOT NULL,outcome TEXT NOT NULL,created TEXT NOT NULL);
        CREATE INDEX delivery_reviews_job ON delivery_reviews(workspace,job_id,id);
      `);
      db.prepare("INSERT INTO schema_migrations VALUES(4,?)").run(
        new Date().toISOString(),
      );
    }
    if (
      !db.prepare("SELECT version FROM schema_migrations WHERE version=5").get()
    ) {
      db.exec(`CREATE TABLE template_installations(id TEXT PRIMARY KEY,workspace TEXT NOT NULL,template_id TEXT NOT NULL,version INTEGER NOT NULL,automation_id TEXT NOT NULL,created TEXT NOT NULL);
        CREATE INDEX template_installations_workspace ON template_installations(workspace,created);`);
      db.prepare("INSERT INTO schema_migrations VALUES(5,?)").run(
        new Date().toISOString(),
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
