import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { parseArgs, isDeepStrictEqual } from "node:util";
import { convexCli } from "./convex-cli.mjs";
const { values } = parseArgs({
  options: { manifest: { type: "string" }, "env-file": { type: "string" } },
});
if (!values.manifest || !values["env-file"])
  throw new Error(
    "Pass --manifest <private manifest.json> and --env-file <verified target>.",
  );
const manifestPath = resolve(values.manifest),
  folder = resolve(manifestPath, ".."),
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
let checked = 0;
for (const batch of manifest.batches) {
  if (["pending", "limits", "sessions"].includes(batch.table)) continue;
  for (const source of JSON.parse(
    readFileSync(join(folder, batch.file), "utf8"),
  )) {
    const result = await convexCli(
      [
        "run",
        "migration:record",
        JSON.stringify({ table: batch.table, id: source.id }),
        "--env-file",
        values["env-file"],
      ],
      { capture: true },
    );
    if (result.code !== 0)
      throw new Error(
        `Reconciliation query failed for ${batch.table}; private output was suppressed.`,
      );
    const target = JSON.parse(result.stdout);
    if (!target) throw new Error(`Missing imported record in ${batch.table}.`);
    delete target._id;
    delete target._creationTime;
    const expected = { ...source };
    if (
      batch.table === "jobs" &&
      ["pending", "processing"].includes(expected.status)
    ) {
      expected.status = "review";
      expected.error = `Migration quarantine (${source.status}). Verify Meta before resolving. No automatic replay.`;
    }
    if (
      batch.table === "delivery_attempts" &&
      expected.outcome === "processing"
    ) {
      expected.outcome = "review";
      expected.finished = target.finished;
      expected.error =
        "Migration quarantine: interrupted provider outcome requires review.";
      if (!expected.finished)
        throw new Error("Quarantined attempt has no completion timestamp.");
    }
    if (!isDeepStrictEqual(target, expected))
      throw new Error(
        `Imported durable record differs in ${batch.table}; no credential data was logged.`,
      );
    checked++;
  }
}
writeFileSync(
  join(folder, "verification.json"),
  JSON.stringify(
    {
      verifiedAt: new Date().toISOString(),
      durableRecords: checked,
      includes: [
        "stable IDs/references",
        "Clerk membership",
        "immutable revisions",
        "delivery history",
        "encrypted token ciphertext",
      ],
      ephemeralTablesExcluded: ["pending", "limits", "sessions"],
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
console.log(
  `Verified ${checked} durable imported records field-for-field, including stable IDs, memberships, immutable revisions, delivery history and credential ciphertext.`,
);
