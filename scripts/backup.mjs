import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
const source = resolve(process.env.DATABASE_PATH || "./data/manychat.sqlite");
if (!existsSync(source)) {
  console.log("No database exists at the configured path. Nothing to back up.");
  process.exit(0);
}
const target = resolve(
  process.argv[2] ||
    `./data/backups/workspace-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`,
);
if (existsSync(target))
  throw new Error("Refusing to overwrite an existing backup.");
mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(source, { readOnly: true });
db.exec("PRAGMA busy_timeout=5000");
db.prepare("VACUUM INTO ?").run(target);
db.close();
chmodSync(target, 0o600);
const check = new DatabaseSync(target, { readOnly: true });
if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
  throw new Error("Backup integrity check failed.");
check.close();
console.log("Created an integrity-checked, owner-readable database backup.");
