import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "../lib/migrations";
test("versioned migration preserves existing records, snapshots live content once and is repeatable", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE automations(id TEXT PRIMARY KEY,data TEXT NOT NULL,workspace TEXT NOT NULL);CREATE TABLE channels(id TEXT PRIMARY KEY,token TEXT NOT NULL);",
  );
  const legacy = {
    id: "legacy",
    status: "active",
    dm: "Original live content",
    updatedAt: "2026-11-01T00:00:00Z",
  };
  db.prepare("INSERT INTO automations VALUES(?,?,?)").run(
    "legacy",
    JSON.stringify(legacy),
    "workspace-alpha",
  );
  db.prepare("INSERT INTO channels VALUES(?,?)").run(
    "channel",
    "opaque-existing-encrypted-credential",
  );
  migrate(db);
  migrate(db);
  const record = JSON.parse(
    (db.prepare("SELECT data FROM automations").get() as { data: string }).data,
  );
  assert.deepEqual(record.published, legacy);
  assert.equal(record.publishedRevisionId, "legacy:legacy");
  assert.equal(
    (
      db.prepare("SELECT workspace FROM revisions").get() as {
        workspace: string;
      }
    ).workspace,
    "workspace-alpha",
  );
  assert.equal(
    (db.prepare("SELECT COUNT(*) AS n FROM revisions").get() as { n: number })
      .n,
    1,
  );
  assert.equal(
    (db.prepare("SELECT token FROM channels").get() as { token: string }).token,
    "opaque-existing-encrypted-credential",
  );
  db.close();
});
test("migration errors roll back schema and data together", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE automations(id TEXT PRIMARY KEY,data TEXT NOT NULL,workspace TEXT NOT NULL)",
  );
  db.prepare("INSERT INTO automations VALUES(?,?,?)").run(
    "bad",
    "invalid-json",
    "alpha",
  );
  assert.throws(() => migrate(db));
  assert.equal(
    db.prepare("SELECT name FROM sqlite_master WHERE name='contacts'").get(),
    undefined,
  );
  assert.equal(
    (db.prepare("SELECT data FROM automations").get() as { data: string }).data,
    "invalid-json",
  );
  db.close();
});
