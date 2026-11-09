import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  chmodSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    source: { type: "string" },
    output: { type: "string" },
    import: { type: "boolean" },
    "env-file": { type: "string" },
    "confirmed-team": { type: "string" },
  },
});
const tables = [
  "workspaces",
  "app_users",
  "workspace_memberships",
  "automations",
  "channels",
  "revisions",
  "contacts",
  "tags",
  "contact_tags",
  "runs",
  "folders",
  "workspace_settings",
  "audit",
  "jobs",
  "events",
  "delivery_attempts",
  "delivery_reviews",
  "template_installations",
  "pending",
  "sessions",
  "limits",
];
const hash = (value) => createHash("sha256").update(value).digest("hex");
const output = resolve(
  values.output ||
    `data/convex-migration-${new Date().toISOString().replace(/[:.]/g, "-")}`,
);
if (!values.import) {
  const source = resolve(
    values.source || process.env.DATABASE_PATH || "data/manychat.sqlite",
  );
  if (!existsSync(source))
    throw new Error(
      "Source database does not exist. Nothing was created or imported.",
    );
  if (existsSync(output))
    throw new Error(
      "Choose a new output directory; snapshots are never overwritten.",
    );
  mkdirSync(output, { recursive: true, mode: 0o700 });
  chmodSync(output, 0o700);
  const backup = join(output, "snapshot.sqlite"),
    db = new DatabaseSync(source, { readOnly: true });
  db.exec("PRAGMA busy_timeout=5000");
  db.prepare("VACUUM INTO ?").run(backup);
  db.close();
  chmodSync(backup, 0o600);
  const snapshot = new DatabaseSync(backup, { readOnly: true });
  if (snapshot.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw new Error(
      "Source snapshot failed its integrity check. No import occurred.",
    );
  const version = snapshot
    .prepare("SELECT MAX(version) AS version FROM schema_migrations")
    .get().version;
  if (version !== 5)
    throw new Error(
      "Source must be at schema version 5. Run the old release's offline migrations against a COPY first.",
    );
  const manifests = [];
  for (const table of tables) {
    const rows = snapshot
      .prepare(`SELECT * FROM ${table} ORDER BY rowid`)
      .all()
      .map((raw) => {
        const r = { ...raw };
        if (
          [
            "automations",
            "channels",
            "revisions",
            "jobs",
            "workspace_settings",
          ].includes(table)
        )
          r.data = JSON.parse(r.data);
        if (table === "channels") r.pageId = r.data.pageId;
        if (table === "jobs") {
          r.automationId = r.data.automationId;
          r.channelId = r.data.channelId;
        }
        if (table === "workspace_settings") r.id = r.workspace;
        if (table === "workspace_memberships")
          r.id = `${r.user_id}:${r.workspace}`;
        if (table === "contact_tags")
          r.id = JSON.stringify([r.workspace, r.contact_id, r.tag_id]);
        if (table === "delivery_attempts") r.id = `${r.job_id}:${r.attempt}`;
        r.id = String(r.id);
        if (table === "app_users") r.active_workspace ??= null;
        return r;
      });
    let offset = 0,
      sequence = 0;
    while (offset < rows.length) {
      const batch = [];
      while (offset < rows.length && batch.length < 100) {
        if (
          Buffer.byteLength(JSON.stringify([...batch, rows[offset]])) > 60000
        ) {
          if (!batch.length)
            throw new Error(
              `A ${table} record exceeds the import tool's 60 KB batch limit. The consistent snapshot is preserved.`,
            );
          break;
        }
        batch.push(rows[offset++]);
      }
      const file = `${table}-${sequence++}.json`,
        text = JSON.stringify(batch);
      writeFileSync(join(output, file), text, { mode: 0o600 });
      manifests.push({ table, file, digest: hash(text), count: batch.length });
    }
  }
  snapshot.close();
  const key = process.env.TOKEN_ENCRYPTION_KEY;
  if (!key || !/^[a-f\d]{64}$/i.test(key))
    throw new Error(
      "Load the existing TOKEN_ENCRYPTION_KEY before exporting. Snapshot is preserved; no import occurred.",
    );
  const manifest = {
    format: 1,
    migrationId: randomUUID(),
    createdAt: new Date().toISOString(),
    snapshotSha256: hash(readFileSync(backup)),
    encryptionKeySha256: hash(key),
    batches: manifests,
  };
  writeFileSync(
    join(output, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    { mode: 0o600 },
  );
  console.log(
    `Consistent private snapshot and import manifest created at ${output}. No cloud data changed.`,
  );
} else {
  if (values["confirmed-team"] !== "seif-kh0304")
    throw new Error(
      "This migration is authorized only for the verified new team seif-kh0304.",
    );
  if (!values["env-file"])
    throw new Error(
      "Pass the dedicated, verified target --env-file. Never use the old .env.local.",
    );
  const manifest = JSON.parse(
    readFileSync(join(output, "manifest.json"), "utf8"),
  );
  if (manifest.format !== 1 || !Array.isArray(manifest.batches))
    throw new Error("Unsupported manifest.");
  if (
    hash(readFileSync(join(output, "snapshot.sqlite"))) !==
    manifest.snapshotSha256
  )
    throw new Error("Snapshot hash does not match.");
  if (
    hash(process.env.TOKEN_ENCRYPTION_KEY || "") !==
    manifest.encryptionKeySha256
  )
    throw new Error(
      "Encryption key differs from the source. Preserve the original key.",
    );
  for (const batch of manifest.batches) {
    const file = resolve(output, batch.file);
    if (!file.startsWith(output + "/")) throw new Error("Invalid batch path.");
    const text = readFileSync(file, "utf8");
    if (hash(text) !== batch.digest) throw new Error("Batch digest mismatch.");
    const args = {
      batch: `${manifest.migrationId}:${batch.file}`,
      digest: batch.digest,
      table: batch.table,
      rows: JSON.parse(text),
    };
    // spawnSync passes JSON as one argument without shell expansion. No plaintext
    // provider tokens are present: the snapshot retains encrypted ciphertext.
    const result = spawnSync(
      process.execPath,
      [
        "scripts/convex-cli.mjs",
        "run",
        "migration:importBatch",
        JSON.stringify(args),
        "--env-file",
        resolve(values["env-file"]),
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          CONVEX_DEPLOY_KEY: "",
          CONVEX_DEPLOYMENT_TOKEN: "",
        },
      },
    );
    if (result.status !== 0)
      throw new Error(
        "Import stopped. Completed batches are idempotent; resolve the error and resume the same manifest.",
      );
  }
  console.log(
    "Import complete. Keep delivery disabled; compare migration:verify counts and reconcile quarantine before cutover.",
  );
}
