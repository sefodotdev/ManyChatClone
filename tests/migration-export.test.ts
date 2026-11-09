import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { migrate } from "../lib/migrations";

test("offline exporter snapshots consistently, preserves IDs and ciphertext, and refuses overwrite", () => {
  const dir = mkdtempSync(join(tmpdir(), "convex-export-test-")),
    source = join(dir, "source.sqlite"),
    output = join(dir, "export");
  try {
    const db = new DatabaseSync(source);
    db.exec(`
      CREATE TABLE automations(id TEXT PRIMARY KEY,data TEXT NOT NULL,workspace TEXT NOT NULL);
      CREATE TABLE channels(id TEXT PRIMARY KEY,data TEXT NOT NULL,token TEXT NOT NULL,workspace TEXT NOT NULL);
      CREATE TABLE pending(id TEXT PRIMARY KEY,data TEXT NOT NULL,expires INTEGER NOT NULL,workspace TEXT NOT NULL);
      CREATE TABLE events(id TEXT PRIMARY KEY,created INTEGER NOT NULL);
      CREATE TABLE jobs(id TEXT PRIMARY KEY,data TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL,due INTEGER NOT NULL,error TEXT NOT NULL,created TEXT NOT NULL,workspace TEXT NOT NULL);
      CREATE TABLE sessions(id TEXT PRIMARY KEY,expires INTEGER NOT NULL,workspace TEXT NOT NULL);
      CREATE TABLE limits(id TEXT PRIMARY KEY,attempts INTEGER NOT NULL,reset INTEGER NOT NULL);
      CREATE TABLE workspaces(id TEXT PRIMARY KEY,slug TEXT NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,created TEXT NOT NULL);
    `);
    migrate(db);
    const channel = {
      id: "instagram:fixture",
      pageId: "fixture-page",
      name: "Fixture",
    };
    db.prepare("INSERT INTO channels VALUES(?,?,?,?)").run(
      channel.id,
      JSON.stringify(channel),
      "sealed-ciphertext-fixture",
      "workspace-fixture",
    );
    db.prepare("INSERT INTO workspaces VALUES(?,?,?,?,?,?)").run(
      "workspace-fixture",
      "fixture",
      "Fixture",
      "salt",
      "hashed-password",
      "2026-01-01T00:00:00.000Z",
    );
    db.prepare("INSERT INTO events VALUES(?,?)").run("stable-event", 1);
    db.prepare("INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?)").run(
      "stable-job",
      JSON.stringify({
        automationId: "stable-rule",
        channelId: channel.id,
        revisionId: "stable-revision",
        text: "Immutable text",
      }),
      "processing",
      1,
      1,
      "",
      "2026-01-01T00:00:00.000Z",
      "workspace-fixture",
    );
    db.close();
    const before = readFileSync(source);
    const args = [
      "scripts/migrate-sqlite.mjs",
      "--source",
      source,
      "--output",
      output,
    ];
    const env = { ...process.env, TOKEN_ENCRYPTION_KEY: "a".repeat(64) };
    const result = spawnSync(process.execPath, args, { env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      readFileSync(source),
      before,
      "Exporter modified source database bytes",
    );
    const manifest = JSON.parse(
      readFileSync(join(output, "manifest.json"), "utf8"),
    );
    const channels = JSON.parse(
      readFileSync(
        join(
          output,
          manifest.batches.find(
            (b: { table: string }) => b.table === "channels",
          ).file,
        ),
        "utf8",
      ),
    );
    assert.equal(channels[0].token, "sealed-ciphertext-fixture");
    assert.equal(channels[0].pageId, "fixture-page");
    assert.equal(channels[0].workspace, "workspace-fixture");
    const jobs = JSON.parse(
      readFileSync(
        join(
          output,
          manifest.batches.find((b: { table: string }) => b.table === "jobs")
            .file,
        ),
        "utf8",
      ),
    );
    assert.equal(jobs[0].id, "stable-job");
    assert.equal(jobs[0].data.revisionId, "stable-revision");
    assert.equal(
      jobs[0].status,
      "processing",
      "Quarantine happens on import, never by altering the snapshot",
    );
    assert.equal(statSync(join(output, "snapshot.sqlite")).mode & 0o777, 0o600);
    const copy = new DatabaseSync(join(output, "snapshot.sqlite"), {
      readOnly: true,
    });
    assert.equal(
      copy.prepare("PRAGMA integrity_check").get()?.integrity_check,
      "ok",
    );
    copy.close();
    const repeated = spawnSync(process.execPath, args, {
      env,
      encoding: "utf8",
    });
    assert.notEqual(repeated.status, 0);
    assert.match(repeated.stderr, /snapshots are never overwritten/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
