import assert from "node:assert/strict";
import { testBackend } from "./test-backend.mjs";
import { convexCli } from "./convex-cli.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
const backend = await testBackend();
try {
  async function reconcile(args) {
    // Only this idempotent reporting maintenance call can retry a confirmed
    // local write-quota rejection. No delivery or uncertain mutation is retried.
    for (let attempt = 0; ; attempt++) {
      try {
        return await backend.run("reporting:backfill", args);
      } catch (error) {
        if (attempt >= 10 || !String(error).includes('"code":"TooManyWrites"'))
          throw error;
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }
    }
  }
  // Bulk fixtures model existing data before contribution backfill. Application
  // migration deliberately quarantines pending imports, so it cannot create a
  // genuine pending-queue fixture. Append only to this disposable loopback target.
  async function appendFixtures(table, rows) {
    const target = join(backend.dir, "target.env");
    const local = parseEnv(readFileSync(target, "utf8"));
    assert.equal(local.CONVEX_SELF_HOSTED_URL, backend.url);
    assert.equal(new URL(backend.url).hostname, "127.0.0.1");
    const path = join(backend.dir, `${table}-fixture.jsonl`);
    writeFileSync(path, rows.map((row) => JSON.stringify(row)).join("\n"), {
      mode: 0o600,
    });
    const result = await convexCli(
      [
        "import",
        "--append",
        "--table",
        table,
        "--format",
        "jsonLines",
        path,
        "--env-file",
        target,
      ],
      {
        capture: true,
        env: {
          ...process.env,
          ...local,
          CONVEX_DEPLOYMENT: "",
          CONVEX_DEPLOY_KEY: "",
          CONVEX_DEPLOYMENT_TOKEN: "",
        },
      },
    );
    if (result.code !== 0)
      throw new Error(
        `Local ${table} fixture import failed: ${result.stderr.replaceAll(local.CONVEX_SELF_HOSTED_ADMIN_KEY, "[redacted]")}`,
      );
  }
  const workspace = "owner",
    flowId = "123e4567-e89b-42d3-a456-426614174000",
    session = "disposable-report-session";
  await backend.seed("sessions", [
    { id: session, workspace, expires: Date.now() + 3600000 },
  ]);
  const credential = { gateway: backend.env.BACKEND_GATEWAY_SECRET, session };
  const now = new Date().toISOString();
  await backend.seed("automations", [
    {
      id: flowId,
      workspace,
      data: {
        id: flowId,
        name: "Capacity flow",
        platform: "instagram",
        channelId: "instagram:fixture",
        postId: "",
        trigger: "any",
        keywords: [],
        publicReply: "",
        dm: "Fixture",
        link: "",
        status: "draft",
        createdAt: now,
        updatedAt: now,
      },
    },
  ]);
  await backend.seed("channels", [
    {
      id: "instagram:fixture",
      workspace,
      pageId: "fixture",
      token: "unusable-fixture",
      data: {
        id: "instagram:fixture",
        platform: "instagram",
        accountId: "fixture",
        pageId: "fixture",
        name: "Fixture",
        username: "fixture",
        connectedAt: now,
      },
    },
  ]);
  const indexes = Array.from({ length: 10001 }, (_, i) => i);
  await appendFixtures(
    "contacts",
    indexes.map((i) => ({
      id: `capacity-contact-${i}`,
      workspace,
      created: now,
      updated: now,
      name: `Person ${i}`,
      platform: "instagram",
      account_id: "fixture",
      author_id: String(i),
      subscription: "unknown",
    })),
  );
  await appendFixtures(
    "jobs",
    indexes.map((i) => ({
      id: `capacity-job-${i}`,
      workspace,
      created: now,
      status: "sent",
      attempts: 1,
      due: 0,
      error: "",
      automationId: flowId,
      channelId: "instagram:fixture",
      data: { action: "dm" },
    })),
  );
  process.stdout.write(
    "Imported 10001 contacts and completed jobs into disposable local storage.\n",
  );
  // Backfill is bounded, resumable and idempotent against already maintained
  // contributions. These are actual Convex indexes and transaction limits.
  let batch = { table: 0, cursor: null };
  let pages = 0;
  for (;;) {
    const result = await reconcile({
      ...batch,
      schedule: false,
    });
    assert.ok(result.count <= 64);
    pages++;
    if (pages % 50 === 0)
      process.stdout.write(`Reconciled ${pages} bounded pages\n`);
    if (result.done) break;
    batch = { table: result.table, cursor: result.cursor };
  }
  const args = { workspace, credential };
  assert.equal(
    (await backend.query("workspace:contactCount", args)).total,
    10001,
  );
  assert.equal((await backend.query("workspace:stats", args)).sentDm, 10001);
  assert.equal(
    (await backend.query("workspace:readiness", args)).evidence.accepted,
    10001,
  );
  assert.equal(
    (
      await backend.query("workspace:automationDetail", {
        ...args,
        id: flowId,
      })
    ).metrics.dmsAccepted,
    10001,
  );
  const library = await backend.query("workspace:automationLibrary", {
    ...args,
    sort: "sent",
  });
  assert.equal(library.metrics[flowId].accepted, 10001);
  assert.equal(
    (await backend.query("workspace:readiness", args)).channels[0].contacts,
    10001,
  );
  process.stdout.write(
    `Exact reporting capacity passed: 10001 contacts, 10001 completed jobs; ${pages} bounded pages.\n`,
  );
  // A row limit alone cannot bound bytes for historical payloads. Exercise
  // stop controls and reconciliation with a queue exceeding 16 MiB in total.
  await appendFixtures(
    "jobs",
    Array.from({ length: 64 }, (_, i) => ({
      id: `wide-job-${i}`,
      workspace,
      created: now,
      status: "pending",
      attempts: 0,
      due: Date.now() + 86400000,
      error: "",
      automationId: flowId,
      channelId: "instagram:fixture",
      data: { action: "dm", text: "x".repeat(350000) },
    })),
  );
  assert.equal((await backend.record("jobs", "wide-job-0")).status, "pending");
  process.stdout.write(
    "Wide fixture confirmed pending; waiting for local import write budget.\n",
  );
  await new Promise((resolve) => setTimeout(resolve, 2200));
  await backend.run("workspace:setAutomationState", {
    ...args,
    id: flowId,
    state: "pause",
  });
  process.stdout.write(
    "Wide queue pause committed; allowing bounded cleanup to finish.\n",
  );
  await new Promise((resolve) => setTimeout(resolve, 8000));
  let wideCursor = null;
  let widePages = 0;
  for (;;) {
    const result = await reconcile({
      table: 1,
      cursor: wideCursor,
      schedule: false,
    });
    assert.ok(result.count <= 64);
    widePages++;
    if (result.table !== 1) break;
    wideCursor = result.cursor;
  }
  assert.ok(
    widePages > Math.ceil((10001 + 64) / 64),
    "Wide records must split the byte-bounded backfill",
  );
  const wideRows = (await backend.rows("jobs")).filter((row) =>
    row.id.startsWith("wide-job-"),
  );
  assert.equal(wideRows.length, 64);
  assert.ok(
    wideRows.every((row) => row.status === "cancelled"),
    "Bounded stop cleanup must finish the entire wide pending queue",
  );
  process.stdout.write(
    "Wide-payload stop and reconciliation passed: 64 jobs of 350000 text bytes.\n",
  );
} finally {
  await backend.close();
}
