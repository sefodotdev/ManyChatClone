// Phase 1 reference capture and behavior proof. Only disposable local records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { parseEnv } from "node:util";
import { chromium, expect } from "@playwright/test";
import { testBackend } from "./test-backend.mjs";
import { freePort } from "./local-convex.mjs";

const args = process.argv.slice(2),
  captureOnly = args.includes("--capture-only"),
  serve = args.includes("--serve");
const evidence = resolve(
  process.env.FOUNDATIONS_EVIDENCE_DIR || "data/verification/foundations",
);
mkdirSync(evidence, { recursive: true });
assert.ok(
  !existsSync(join(evidence, "report.json")),
  "Use a fresh evidence directory.",
);
const report = {
  mode: captureOnly ? "baseline" : "verification",
  result: "running",
  build: readFileSync(".next-validation/BUILD_ID", "utf8").trim(),
  captures: [],
  checks: [],
  comparison: [],
  cleanup: {},
};
const save = () =>
  writeFileSync(
    join(evidence, "report.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
const envFiles = readdirSync(".").filter((n) => n.startsWith(".env"));
const fingerprints = () =>
  Object.fromEntries(
    envFiles.map((n) => [
      n,
      createHash("sha256").update(readFileSync(n)).digest("hex"),
    ]),
  );
const before = fingerprints(),
  env = { ...process.env };
for (const n of envFiles)
  for (const k of Object.keys(parseEnv(readFileSync(n, "utf8")))) env[k] = "";
for (const k of Object.keys(env))
  if (
    /^(META_|CLERK_|NEXT_PUBLIC_CLERK_|CONVEX_|NEXT_PUBLIC_CONVEX_|OPENAI_|AI_STEP_|DYNAMIC_CONTENT_)/.test(
      k,
    )
  )
    env[k] = "";
let backend,
  child,
  browser,
  page,
  logs = "";
let finish;
const stopped = new Promise((r) => (finish = r));
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => finish());
const check = (name) => {
  report.checks.push(name);
  save();
};
try {
  const origin = `http://127.0.0.1:${await freePort()}`,
    password = randomBytes(24).toString("hex");
  backend = await testBackend({
    APP_URL: origin,
    OWNER_PASSWORD: password,
    DELIVERY_MODE: "disabled",
    APP_ENVIRONMENT: "test",
    ALLOW_DEVELOPMENT_DELIVERY: "false",
    META_APP_ID: "",
    META_APP_SECRET: "",
    META_WEBHOOK_VERIFY_TOKEN: "",
  });
  const date = "2026-11-19T00:00:00Z";
  const channel = {
    id: "instagram:foundations",
    platform: "instagram",
    accountId: "foundations",
    pageId: "foundations-page",
    name: "Reference fixture account",
    username: "fixture",
    connectedAt: date,
  };
  await backend.seed("channels", [
    {
      id: channel.id,
      workspace: "owner",
      pageId: channel.pageId,
      data: channel,
      token: "unusable-fixture-token",
    },
  ]);
  await backend.seed("folders", [
    { id: "reference-folder", workspace: "owner", name: "Seasonal campaigns" },
  ]);
  await backend.seed("contacts", [
    {
      id: "reference-contact",
      workspace: "owner",
      created: date,
      updated: date,
      platform: "instagram",
      account_id: channel.accountId,
      author_id: "synthetic",
      name: "Alex Fixture",
      subscription: "unknown",
    },
  ]);
  child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      new URL(origin).port,
    ],
    {
      env: {
        ...env,
        ...backend.env,
        NODE_ENV: "production",
        NEXT_VALIDATION_BUILD: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (d) => (logs = (logs + d).slice(-12000)));
  report.pid = child.pid;
  let ready = false;
  for (let i = 0; i < 150; i++) {
    assert.equal(child.exitCode, null);
    try {
      ready = (await fetch(origin)).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, "Owned server did not become ready.");
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
  await page.goto(origin);
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("owner");
  await page
    .getByRole("textbox", { name: "Workspace password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome", exact: true, level: 1 }),
  ).toBeVisible();
  const api = async (path, body) => {
    const res = await context.request.fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: { Origin: origin },
      ...(body ? { data: body } : {}),
    });
    assert.ok(res.ok(), `${path}: ${await res.text()}`);
    return res.json();
  };
  assert.equal((await fetch(origin + "/api/folders")).status, 401);
  const readiness = await api("/api/readiness");
  assert.equal(readiness.delivery.enabled, false);
  assert.equal(readiness.delivery.environment, "test");
  assert.equal(readiness.evidence.accepted, 0);
  report.delivery = readiness.delivery;
  check(
    "Doctor: authenticated scope, anonymous401, delivery disabled in test, zero accepted",
  );
  const flow = await api("/api/automations", {
    name: "Reference automation",
    platform: "instagram",
    channelId: channel.id,
    trigger: "keywords",
    keywords: ["GUIDE"],
    dm: "Here is the requested guide.",
    publicReply: "",
    link: "",
    status: "draft",
    intent: "save",
  });
  await api("/api/automations", {
    name: "Seasonal collection",
    platform: "instagram",
    channelId: channel.id,
    trigger: "any",
    keywords: [],
    dm: "Collection details",
    publicReply: "",
    link: "",
    status: "draft",
    intent: "save",
  });
  const goto = async (path) => {
    await page.goto(origin + path);
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async (name, locator = page.locator("main")) => {
    const options = {
      path: join(evidence, name + ".png"),
      animations: "disabled",
      mask: [page.locator(".library-modified")],
    };
    if (name.includes("-menu-")) {
      const bounds = await locator.boundingBox();
      const scroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
      await page.screenshot({
        ...options,
        clip: { ...bounds, x: bounds.x + scroll.x, y: bounds.y + scroll.y },
      });
      await expect(
        page.getByRole("menu", { name: "Automation actions" }),
      ).toBeVisible();
    } else await locator.screenshot(options);
    writeFileSync(
      join(evidence, name + ".aria.txt"),
      await locator.ariaSnapshot(),
    );
    const dimensions = await locator.boundingBox();
    report.captures.push({
      name,
      viewport: page.viewportSize(),
      dimensions,
      sha256: createHash("sha256")
        .update(readFileSync(join(evidence, name + ".png")))
        .digest("hex"),
    });
    save();
  };
  for (const width of args.includes("--checks-only") ? [] : [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    for (const layout of ["list", "grid"]) {
      await goto("/automation?layout=" + layout);
      await expect(
        page.getByRole("button", { name: "New automation", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reference automation", exact: true }),
      ).toBeVisible();
      await capture(`library-${layout}-${width}`);
      await page
        .getByRole("button", {
          name: "Actions for Reference automation",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("menu", { name: "Automation actions" }),
      ).toBeVisible();
      await capture(`library-${layout}-menu-${width}`);
      await page.keyboard.press("Escape");
    }
    await goto("/automation/" + flow.id);
    await expect(
      page.getByRole("region", { name: "Comment automation flow" }),
    ).toBeVisible();
    // Fit settles the same viewport-dependent graph geometry in both builds.
    await page
      .getByRole("button", { name: "Fit flow to screen", exact: true })
      .click();
    if (width === 390) {
      await page
        .locator('.react-flow__node[data-id="comment-trigger"] .node-card')
        .click();
      await page
        .getByRole("button", { name: "Edit Comment trigger", exact: true })
        .click();
    }
    const inspector = page.getByRole(
      width === 390 ? "dialog" : "complementary",
      { name: "Selected node settings" },
    );
    await expect(inspector).toBeVisible();
    await capture(
      `canvas-inspector-${width}`,
      width === 390 ? inspector : page.locator("main"),
    );
    if (width === 390)
      await page
        .getByRole("button", { name: "Close node settings", exact: true })
        .click();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(
      page.getByRole("complementary", { name: "Automation preview" }),
    ).toBeVisible();
    await expect(
      page.getByRole("log", { name: "Preview conversation" }),
    ).toContainText("Here is the requested guide.");
    await capture(`canvas-preview-${width}`);
    await page
      .getByRole("button", { name: "Close preview", exact: true })
      .click();
    await goto("/automation?layout=list");
    if (width === 390) {
      await page
        .getByRole("button", { name: "Toggle navigation", exact: true })
        .click();
      await capture("navigation-banner-mobile", page.locator("body"));
      // Baseline has no dismissal; route navigation also returns it to a known state.
      await goto("/automation?layout=list");
      await page
        .getByRole("button", { name: "Dismiss reconnect notification" })
        .click();
      await capture("library-no-banner-mobile");
      await page
        .getByRole("button", { name: "Toggle navigation", exact: true })
        .click();
      await capture("navigation-no-banner-mobile", page.locator("body"));
    }
  }
  if (!captureOnly) {
    const { verifyFoundations } = await import("./foundations-check.mjs");
    await verifyFoundations({
      page,
      context,
      api,
      goto,
      capture,
      check,
      flow,
      backend,
      report,
    });
  }
  report.pageErrors = errors;
  if (!captureOnly) assert.deepEqual(errors, [], "Uncaught page errors");
  const afterReady = await api("/api/readiness");
  assert.equal(afterReady.delivery.enabled, false);
  assert.equal(afterReady.evidence.accepted, 0);
  for (const table of ["jobs", "delivery_attempts", "runs"])
    assert.equal(
      (await backend.rows(table)).length,
      0,
      `${table} must remain empty`,
    );
  check(
    "No jobs, delivery attempts, runs, or accepted sends; delivery remains disabled",
  );
  report.result = "passed";
  save();
  if (serve) {
    writeFileSync(
      join(evidence, "session.json"),
      JSON.stringify({ origin, password, flowId: flow.id, pid: process.pid }),
      { mode: 0o600 },
    );
    console.log(
      `Interactive fixture ready: ${origin}; private session file: ${join(evidence, "session.json")}`,
    );
    await stopped;
  }
} catch (error) {
  report.result = "failed";
  report.error = error.stack;
  process.exitCode = 1;
  if (page)
    await page
      .screenshot({ path: join(evidence, "failure.png") })
      .catch(() => {});
} finally {
  await browser?.close();
  if (child && child.exitCode === null && child.signalCode === null)
    await new Promise((r) => {
      const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        r();
      });
      child.kill("SIGTERM");
    });
  await backend?.close();
  report.cleanup = {
    serverStopped:
      !child || child.exitCode !== null || child.signalCode !== null,
    backendScratchRemoved: !backend || !existsSync(backend.dir),
    envFilesUnchanged:
      JSON.stringify(before) === JSON.stringify(fingerprints()),
  };
  if (Object.values(report.cleanup).some((v) => !v)) {
    report.result = "failed";
    process.exitCode = 1;
  }
  rmSync(join(evidence, "session.json"), { force: true });
  writeFileSync(join(evidence, "server.log"), logs);
  save();
  console.log(`${report.result}: ${join(evidence, "report.json")}`);
}
