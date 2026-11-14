import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { testBackend } from "./test-backend.mjs";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { verifyControlSteps } from "./control-steps-check.mjs";
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const origin = `http://localhost:${port}`,
  dir = mkdtempSync(join(tmpdir(), "comment-studio-ui-")),
  password = randomBytes(24).toString("hex");
const backend = await testBackend({
  APP_URL: origin,
  OWNER_PASSWORD: password,
  META_APP_ID: "",
  META_APP_SECRET: "unusable-meta-secret",
  META_WEBHOOK_VERIFY_TOKEN: "unusable-verify-token",
  META_API_VERSION: "v27.0",
});
const child = spawn(process.execPath, ["scripts/run.mjs", "start"], {
  env: {
    ...process.env,
    ...backend.env,
    NODE_ENV: "production",
    PORT: String(port),
    CLERK_SECRET_KEY: "",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "",
  browser;
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (data) => {
    output = (output + data).slice(-10000);
  });
try {
  let ready = false;
  for (let n = 0; n < 100; n++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, "Isolated UI server did not start.");
  const channel = {
    id: "instagram:ui-fixture",
    platform: "instagram",
    accountId: "ui-fixture",
    pageId: "ui-page",
    name: "UI fixture account",
    username: "fixture",
    connectedAt: new Date().toISOString(),
  };
  await backend.seed("channels", [
    {
      id: channel.id,
      workspace: "owner",
      pageId: channel.pageId,
      data: channel,
      token: "deliberately-unusable-fixture-token",
    },
  ]);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  // Browser tests must never authorize with Meta or request non-local resources.
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/channels" && url.searchParams.has("media"))
      return route.fulfill({ json: { data: [], after: null } });
    return route.continue();
  });
  const page = await context.newPage(),
    pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(15000);
  await page.goto(origin);
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("owner");
  await page
    .getByRole("textbox", { name: "Workspace password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome My" })).toBeVisible();
  const theme = {
    id: randomUUID(),
    name: "Reference controls",
    platform: channel.platform,
    channelId: channel.id,
    postId: "",
    trigger: "any",
    keywords: [],
    publicReply: "",
    dm: "Reply to start controls",
    link: "",
    status: "draft",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await verifyControlSteps({
    page,
    backend,
    origin,
    theme,
    workspace: "owner",
  });
  assert.deepEqual(pageErrors, [], "Browser runtime errors");
  await context.close();
  console.log(
    "Control-step UI passed: reference colors/icons, sliders and branch ports, next-step connections, sticky toggle, date/duration/hours settings, saved reloads, 320/390px full-screen inspectors, and isolated long-delay preview.",
  );
} catch (error) {
  if (process.env.UI_ARTIFACT_DIR) {
    try {
      await browser
        ?.contexts()[0]
        ?.pages()[0]
        ?.screenshot({
          path: join(process.env.UI_ARTIFACT_DIR, "automation-failure.png"),
        });
    } catch {}
  }
  console.error(output);
  throw error;
} finally {
  await browser?.close();
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    child.once("exit", resolve);
    setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 3000).unref();
  });
  await backend.close();
  rmSync(dir, { recursive: true, force: true });
}
