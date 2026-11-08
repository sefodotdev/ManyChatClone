import { spawn } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  appendFileSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { chromium, expect as baseExpect } from "@playwright/test";
import { createRequire } from "node:module";
const { createClerkClient } = createRequire(import.meta.url)(
  "@clerk/nextjs/server",
);
import assert from "node:assert/strict";
const expect = baseExpect.configure({ timeout: 20000 });
// An explicit, opt-in integration check against a DEVELOPMENT Clerk instance.
// Reserved Clerk test addresses never receive real emails. Local storage is temporary.
assert.match(
  process.env.CLERK_SECRET_KEY || "",
  /^sk_test_/,
  "Use development Clerk keys only.",
);
assert.match(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "", /^pk_test_/);
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const testingToken = await clerk.testingTokens.createTestingToken();
const frontendHost = Buffer.from(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.split("_").slice(2).join("_"),
  "base64",
)
  .toString()
  .replace(/\$$/, "");
assert.match(frontendHost, /^[a-z0-9.-]+\.clerk\.accounts\.dev$/);
const email = `comment-e2e-${randomBytes(10).toString("hex")}+clerk_test@example.com`;
assert.equal(
  (await clerk.users.getUserList({ emailAddress: [email] })).totalCount,
  0,
);
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const origin = `http://localhost:${port}`,
  dir = mkdtempSync(join(tmpdir(), "comment-auth-")),
  password = randomBytes(24).toString("hex");
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      AUTH_PROVIDER: "clerk",
      NODE_ENV: "production",
      APP_URL: origin,
      DATABASE_PATH: join(dir, "test.sqlite"),
      OWNER_PASSWORD: password,
      SESSION_SECRET: randomBytes(32).toString("hex"),
      TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
      META_APP_ID: "",
      META_APP_SECRET: "",
      META_WEBHOOK_VERIFY_TOKEN: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let output = "",
  browser,
  inspect,
  failed = false;
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (data) => {
    output = (output + data).slice(-8000);
    if (process.env.AUTH_DEBUG_LOG) {
      appendFileSync(process.env.AUTH_DEBUG_LOG, data, { mode: 0o600 });
      chmodSync(process.env.AUTH_DEBUG_LOG, 0o600);
    }
  });
try {
  let ready = false;
  for (let i = 0; i < 8; i++) {
    try {
      if (
        (
          await fetch(`${origin}/sign-in`, {
            redirect: "manual",
            signal: AbortSignal.timeout(5000),
          })
        ).ok
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, "Isolated Clerk server did not start.");
  console.log("Clerk smoke: isolated server ready.");
  assert.equal(
    (
      await fetch(`${origin}/api/automations`, {
        signal: AbortSignal.timeout(10000),
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${origin}/api/workspaces`, {
        signal: AbortSignal.timeout(10000),
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${origin}/api/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace: "owner", password }),
      })
    ).status,
    410,
  );
  inspect = new DatabaseSync(join(dir, "test.sqlite"));
  inspect.exec("PRAGMA busy_timeout=5000");
  inspect
    .prepare("INSERT INTO channels(id,data,token,workspace) VALUES(?,?,?,?)")
    .run(
      "preserved-owner-channel",
      JSON.stringify({
        id: "preserved-owner-channel",
        name: "Preserved owner fixture",
        platform: "instagram",
        accountId: "test",
      }),
      "opaque-encrypted-fixture",
      "owner",
    );
  inspect
    .prepare("INSERT INTO sessions(id,expires,workspace) VALUES(?,?,?)")
    .run("old-owner-session", Date.now() + 60000, "owner");
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname === frontendHost) {
      if (url.pathname.startsWith("/v1/"))
        url.searchParams.set("__clerk_testing_token", testingToken.token);
      return route.continue({ url: url.toString() });
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  await page.goto(`${origin}/automation?folder=all`);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await expect(
    page.getByRole("heading", { name: "Welcome back", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in with Facebook", exact: true }),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  if (process.env.AUTH_ARTIFACT_DIR) {
    mkdirSync(process.env.AUTH_ARTIFACT_DIR, { recursive: true });
    await page.screenshot({
      path: join(process.env.AUTH_ARTIFACT_DIR, "login-desktop.png"),
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  if (process.env.AUTH_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.AUTH_ARTIFACT_DIR, "login-mobile.png"),
    });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(email);
  await page
    .getByRole("button", { name: "Sign in with email", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check your email", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Check your email", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Verification code", exact: true })
    .fill("111111");
  await page
    .getByRole("button", { name: "Verify and continue", exact: true })
    .click();
  await expect(page.locator(".auth-error")).toContainText(/incorrect/i);
  await page
    .getByRole("textbox", { name: "Verification code", exact: true })
    .fill("424242");
  await page
    .getByRole("button", { name: "Verify and continue", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Set up your workspace", exact: true }),
  ).toBeVisible();
  assert.equal(
    (await page.request.get(`${origin}/api/automations`)).status(),
    401,
    "Unlinked identity must not inherit owner access",
  );
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("Clerk test workspace");
  await page
    .getByRole("button", { name: "Create workspace", exact: true })
    .click();
  await expect(page).toHaveURL(`${origin}/automation?folder=all`);
  const workspaces = await (
    await page.request.get(`${origin}/api/workspaces`)
  ).json();
  assert.equal(workspaces.items.length, 1);
  const own = workspaces.active.id;
  assert.notEqual(own, "owner");
  assert.equal(
    (
      await page.request.post(`${origin}/api/workspaces`, {
        data: { action: "switch", id: "owner" },
      })
    ).status(),
    404,
  );
  assert.equal(
    (
      await page.request.post(`${origin}/api/workspaces`, {
        headers: { Origin: "https://untrusted.invalid" },
        data: { action: "create", name: "Blocked" },
      })
    ).status(),
    403,
  );
  await page.goto(`${origin}/onboarding`);
  await page
    .getByRole("button", { name: "Link existing workspace", exact: true })
    .click();
  await page
    .getByLabel("Existing workspace password", { exact: true })
    .fill(password);
  await page
    .getByRole("button", { name: "Link workspace", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome to My workspace", exact: true }),
  ).toBeVisible();
  assert.equal(
    inspect
      .prepare("SELECT id FROM sessions WHERE id='old-owner-session'")
      .get(),
    undefined,
  );
  assert.equal(
    inspect
      .prepare("SELECT token FROM channels WHERE id='preserved-owner-channel'")
      .get().token,
    "opaque-encrypted-fixture",
  );
  assert.equal(
    (await (await page.request.get(`${origin}/api/workspaces`)).json()).items
      .length,
    2,
  );
  const [logoutResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/session" &&
        response.request().method() === "DELETE",
    ),
    page.getByRole("button", { name: "Sign out", exact: true }).click(),
  ]);
  assert.equal(logoutResponse.status(), 200);
  console.log("Clerk smoke: owner session revoked.");
  await expect(page).toHaveURL(/\/sign-in/);
  assert.equal(
    (await page.request.get(`${origin}/api/automations`)).status(),
    401,
  );
  // Existing-account OTP sign-in must work as well as first-time enrollment.
  await page
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(email);
  await page
    .getByRole("button", { name: "Sign in with email", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check your email", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Verification code", exact: true })
    .fill("424242");
  await page
    .getByRole("button", { name: "Verify and continue", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome to My workspace", exact: true }),
  ).toBeVisible();
  await page.goto(`${origin}/onboarding`);
  await page
    .getByRole("button", { name: /Clerk test workspace Open workspace/ })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Welcome to Clerk test workspace",
      exact: true,
    }),
  ).toBeVisible();
  const [secondLogoutResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/session" &&
        response.request().method() === "DELETE",
    ),
    page.getByRole("button", { name: "Sign out", exact: true }).click(),
  ]);
  assert.equal(secondLogoutResponse.status(), 200);
  console.log("Clerk smoke: switched workspace session revoked.");
  await expect(page).toHaveURL(/\/sign-in/);
  // Verify the actual provider redirect without signing in to a real Facebook account.
  let facebookRedirect = false;
  await page.route(/^https:\/\/(?:www\.)?facebook\.com\//, (route) => {
    facebookRedirect = true;
    return route.abort();
  });
  await page
    .getByRole("button", { name: "Sign in with Facebook", exact: true })
    .click();
  await expect.poll(() => facebookRedirect, { timeout: 25000 }).toBe(true);
  console.log(
    "Clerk smoke passed: new and existing email OTP, incorrect code, cooldown, workspace isolation/create/link/switch, sign-out/revocation, and Facebook authorization redirect. No real messages or emails sent.",
  );
} catch (error) {
  failed = true;
  const privateLog = join(tmpdir(), "comment-auth-failure-private.log");
  appendFileSync(privateLog, output, { mode: 0o600 });
  chmodSync(privateLog, 0o600);
  // Do not dump provider responses, cookies, tokens, credentials or captured server logs.
  console.error(
    "Clerk smoke failed:",
    error instanceof Error
      ? error.message.replace(/https:\/\/[^\s]+/g, "[provider URL]")
      : "unknown error",
  );
  if (browser && process.env.AUTH_ARTIFACT_DIR) {
    const pages = browser.contexts()[0]?.pages();
    if (pages?.[0]) {
      mkdirSync(process.env.AUTH_ARTIFACT_DIR, { recursive: true });
      await pages[0]
        .screenshot({
          path: join(process.env.AUTH_ARTIFACT_DIR, "failure.png"),
        })
        .catch(() => {});
      console.error(
        (await pages[0].locator(".auth-error").allTextContents())
          .join(" ")
          .slice(0, 500),
      );
    }
  }
} finally {
  if (browser) await browser.close();
  if (inspect) inspect.close();
  child.kill("SIGTERM");
  await new Promise((resolve) =>
    child.exitCode !== null || child.signalCode !== null
      ? resolve()
      : child.once("exit", resolve),
  );
  rmSync(dir, { recursive: true, force: true });
  // The exact random test email was confirmed absent before this run. Never delete other users.
  const users = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of users.data)
    if (user.emailAddresses.some((address) => address.emailAddress === email))
      await clerk.users.deleteUser(user.id);
}
if (failed) process.exitCode = 1;
