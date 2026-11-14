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
import { testBackend } from "./test-backend.mjs";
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
const backend = await testBackend({
  AUTH_PROVIDER: "clerk",
  CLERK_JWT_ISSUER_DOMAIN: `https://${frontendHost}`,
  APP_URL: origin,
  OWNER_PASSWORD: password,
  META_APP_ID: "",
  META_APP_SECRET: "",
  META_WEBHOOK_VERIFY_TOKEN: "",
});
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
    env: { ...process.env, ...backend.env, NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let output = "",
  browser,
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
  await backend.seed("channels", [
    {
      id: "preserved-owner-channel",
      workspace: "owner",
      pageId: "test-page",
      data: {
        id: "preserved-owner-channel",
        name: "Preserved owner fixture",
        platform: "instagram",
        accountId: "test",
      },
      token: "opaque-encrypted-fixture",
    },
  ]);
  await backend.seed("sessions", [
    {
      id: "old-owner-session",
      workspace: "owner",
      expires: Date.now() + 60000,
    },
  ]);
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
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.locator(".app-header .app-page-title")).toHaveText(
    "Sign in",
  );
  const headerStyle = (header) => ({
    height: header.getBoundingClientRect().height,
    background: getComputedStyle(header).backgroundColor,
    titleSize: getComputedStyle(header.querySelector(".app-page-title"))
      .fontSize,
  });
  const sharedHeader = await page.locator(".app-header").evaluate(headerStyle);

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
    page.getByRole("heading", { name: "Manage Accounts", exact: true }),
  ).toBeVisible();
  assert.equal(
    (await page.request.get(`${origin}/api/automations`)).status(),
    401,
    "Unlinked identity must not inherit owner access",
  );
  await expect(
    page.getByText("No connected accounts yet", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".app-header .app-page-title")).toHaveText(
    "Accounts",
  );
  assert.deepEqual(
    await page.locator(".app-header").evaluate(headerStyle),
    sharedHeader,
    "Account and sign-in pages share header styling",
  );

  const testUser = (await clerk.users.getUserList({ emailAddress: [email] }))
    .data[0];
  await page.locator("summary").filter({ hasText: "My Profile" }).click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await expect(page.locator(".cl-userProfile-root")).toBeVisible();
  await expect(page.locator(".profile-disclosure")).not.toHaveAttribute("open");
  await page.keyboard.press("Escape");
  await expect(page.locator(".cl-userProfile-root")).toHaveCount(0);
  await backend.seed(
    "account_assets",
    ["facebook", "instagram"].map((platform) => ({
      id: `${testUser.id}:${platform}:authorized-fixture`,
      user_id: testUser.id,
      platform,
      account_id: "authorized-fixture",
      pageId: "fixture-page",
      token: "unusable-fixture-ciphertext",
      updated: new Date().toISOString(),
      data: {
        name: "Authorized fixture",
        username: "authorized_fixture",
        pictureUrl: "https://images.example.test/profile.jpg",
      },
    })),
  );
  // Real account authorization returns from Meta by full document navigation.
  // The direct fixture insertion bypasses that handoff, so reproduce its cache reset.
  await page.reload();
  await page
    .locator(".account-content .page-heading")
    .getByRole("link", { name: "New Account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Where would you/ }),
  ).toBeVisible();
  await expect(page.locator(".app-header .app-page-title")).toHaveText(
    "Accounts",
  );
  assert.deepEqual(
    await page.locator(".app-header").evaluate(headerStyle),
    sharedHeader,
    "Account creation shares header styling",
  );
  await page
    .getByRole("link", { name: /Instagram Connect a professional/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Connect Instagram", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Search accounts" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Authorized fixture", { exact: true }),
  ).toHaveCount(0);
  await page.locator(".instagram-connect-options summary").click();
  await expect(
    page.getByText("Meta Business Suite", { exact: true }),
  ).toBeVisible();
  for (const width of [1880, 1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 760 ? 1017 : 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    const panel = await page.locator(".instagram-connect-main").boundingBox();
    const intro = await page.locator(".instagram-connect-intro").boundingBox();
    assert.ok(
      width > 760 ? panel.x >= intro.width - 1 : panel.y >= intro.height - 1,
    );
    if (process.env.AUTH_ARTIFACT_DIR)
      await page.screenshot({
        path: join(
          process.env.AUTH_ARTIFACT_DIR,
          `instagram-connect-${width}.png`,
        ),
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await backend.seed(
    "account_assets",
    Array.from({ length: 23 }, (_, index) => ({
      id: `${testUser.id}:facebook:layout-fixture-${index}`,
      user_id: testUser.id,
      platform: "facebook",
      account_id: `layout-fixture-${index}`,
      pageId: `layout-fixture-${index}`,
      token: "unusable-fixture-ciphertext",
      updated: new Date().toISOString(),
      data: {
        name:
          index === 0
            ? "A Facebook Page with a longer business name"
            : `Facebook Page ${index + 1}`,
        username: "",
      },
    })),
  );
  const facebookResponse = await page.request.get(
    `${origin}/account/new?platform=facebook`,
  );
  const facebookHtml = await facebookResponse.text();
  assert.match(
    facebookHtml,
    /facebook-connect-skeleton-row/,
    "Server data loading streams the Facebook skeleton",
  );
  await page.goto(`${origin}/account/new?platform=facebook`);
  await expect(
    page.getByRole("heading", { name: "Connect Facebook Page", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "We found 24 Facebook Pages managed by you.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Search accounts" }),
  ).toHaveCount(0);
  await expect(page.locator(".facebook-connect-page")).toHaveCount(24);
  await expect(page.locator(".facebook-connect-skeleton")).toHaveCount(0);
  for (const width of [1880, 1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 760 ? 1017 : 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `Facebook connection fits ${width}px`,
    );
    const panel = await page.locator(".facebook-connect-main").boundingBox();
    const intro = await page.locator(".facebook-connect-intro").boundingBox();
    assert.ok(
      width > 760 ? panel.x >= intro.width - 1 : panel.y >= intro.height - 1,
    );
    if (width > 760) {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollHeight <= window.innerHeight + 1,
        ),
        "Desktop Page list does not extend the document below the viewport",
      );
      assert.ok(
        await page
          .locator(".facebook-connect-pages")
          .evaluate((el) => el.scrollHeight > el.clientHeight),
        "Desktop Page list scrolls within its panel",
      );
      await expect(
        page.getByText("Create new Page", { exact: true }),
      ).toBeInViewport();
    }
    if (process.env.AUTH_ARTIFACT_DIR)
      await page.screenshot({
        path: join(
          process.env.AUTH_ARTIFACT_DIR,
          `facebook-connect-${width}.png`,
        ),
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const beforeRefresh = page.url();
  const refreshedCatalog = await (
    await page.request.get(`${origin}/api/account/channels`)
  ).json();
  refreshedCatalog.items.find((item) => item.platform === "facebook").name =
    "Refreshed Facebook Page";
  let releaseRefresh;
  const refreshPending = new Promise((resolve) => {
    releaseRefresh = resolve;
  });
  await page.route("**/api/account/channels", async (route) => {
    await refreshPending;
    await route.fulfill({ json: refreshedCatalog });
  });
  await page
    .getByRole("button", { name: "Refresh Page list", exact: true })
    .click();
  await expect(page.locator(".facebook-connect-skeleton-row")).toHaveCount(3);
  assert.equal(
    page.url(),
    beforeRefresh,
    "Refreshing does not navigate to Meta",
  );
  releaseRefresh();
  await expect(
    page.getByText("Refreshed Facebook Page", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".facebook-connect-skeleton")).toHaveCount(0);
  assert.equal(page.url(), beforeRefresh);
  await page.unroute("**/api/account/channels");
  await page.route("**/api/account/channels", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Page list refresh is temporarily unavailable." },
    }),
  );
  await page
    .getByRole("button", { name: "Refresh Page list", exact: true })
    .click();
  await expect(
    page.locator(".facebook-connect-main").getByRole("alert"),
  ).toHaveText("Page list refresh is temporarily unavailable.");
  await expect(
    page.getByText("Refreshed Facebook Page", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".facebook-connect-skeleton")).toHaveCount(0);
  assert.equal(page.url(), beforeRefresh);
  await page.unroute("**/api/account/channels");
  // Render the actual streamed fallback markup as an isolated CSS fixture to
  // verify its animation independently of the disposable backend's response time.
  await page.evaluate((html) => {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const fallback = parsed
      .querySelector(".facebook-connect-skeleton")
      ?.closest("main");
    if (!fallback) throw new Error("Facebook loading markup is missing");
    const fixture = document.createElement("div");
    fixture.id = "facebook-loading-fixture";
    fixture.style.cssText =
      "position:fixed;inset:0;z-index:9999;overflow:auto;background:white";
    fixture.append(fallback);
    document.body.append(fixture);
  }, facebookHtml);
  const loadingAvatar = page
    .locator("#facebook-loading-fixture .facebook-connect-skeleton-avatar")
    .first();
  await expect(loadingAvatar).toBeVisible();
  assert.equal(
    await loadingAvatar.evaluate((el) => getComputedStyle(el).animationName),
    "facebook-page-loading",
  );
  const initialOpacity = await loadingAvatar.evaluate(
    (el) => getComputedStyle(el).opacity,
  );
  await expect
    .poll(() => loadingAvatar.evaluate((el) => getComputedStyle(el).opacity))
    .not.toBe(initialOpacity);
  if (process.env.AUTH_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.AUTH_ARTIFACT_DIR, "facebook-connect-loading.png"),
    });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await loadingAvatar.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() =>
    document.getElementById("facebook-loading-fixture").remove(),
  );
  await page.getByText("I can’t see the Page I want", { exact: true }).click();
  await expect(
    page.getByText(/Make sure you’re logged into the Facebook account/),
  ).toBeVisible();
  await page.goto(`${origin}/account`);
  await expect(
    page.getByText("No connected accounts yet", { exact: true }),
  ).toBeVisible();
  // Compatibility fixture for existing saved work; new-user UI creates workspaces only by connecting a channel.
  const created = await page.request.post(`${origin}/api/workspaces`, {
    data: { action: "create", name: "Clerk test workspace" },
  });
  assert.equal(created.status(), 200);
  await page.goto(`${origin}/automation?folder=all`);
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
  await page.goto(`${origin}/onboarding?legacy=1`);
  await page
    .getByLabel("Existing workspace password", { exact: true })
    .fill(password);
  await page
    .getByRole("button", { name: "Link workspace", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome My", exact: true }),
  ).toBeVisible();
  assert.equal(await backend.record("sessions", "old-owner-session"), null);
  assert.equal(
    (await backend.record("channels", "preserved-owner-channel")).token,
    "opaque-encrypted-fixture",
  );
  assert.equal(
    (await (await page.request.get(`${origin}/api/workspaces`)).json()).items
      .length,
    2,
  );
  await page.locator("summary").filter({ hasText: "My Profile" }).click();
  if (process.env.AUTH_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.AUTH_ARTIFACT_DIR, "profile-menu.png"),
      fullPage: true,
    });
  await page
    .getByRole("link", { name: "Manage Accounts", exact: true })
    .click();
  await expect(
    page.getByRole("table", { name: "Connected accounts" }).getByRole("row"),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: /Open workspace for/ }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: /Connect Authorized fixture/ }),
  ).toHaveCount(0);
  if (process.env.AUTH_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.AUTH_ARTIFACT_DIR, "manage-accounts.png"),
      fullPage: true,
    });
  await page.getByRole("button", { name: /Open workspace for/ }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome My", exact: true }),
  ).toBeVisible();
  await page.locator("summary").filter({ hasText: "My Profile" }).click();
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
    page.getByRole("heading", { name: "Welcome My", exact: true }),
  ).toBeVisible();
  const workspaceTrigger = page.locator(".workspace-selector");
  const dropdown = page.getByRole("region", { name: "Switch workspace" });
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    if (viewport.width < 760)
      await page.getByRole("button", { name: "Toggle navigation" }).click();
    console.log(`Clerk smoke: opening workspace menu at ${viewport.width}px.`);
    await workspaceTrigger.click();
    console.log(
      `Clerk smoke: workspace menu expanded=${await workspaceTrigger.getAttribute("aria-expanded")}.`,
    );
    await expect(dropdown).toBeVisible();
    await expect(workspaceTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(dropdown.getByLabel("Search workspaces")).toBeFocused();
    const triggerBounds = await workspaceTrigger.boundingBox();
    const dropdownBounds = await dropdown.boundingBox();
    assert.ok(
      Math.abs(dropdownBounds.y - (triggerBounds.y + triggerBounds.height)) < 2,
    );
    assert.ok(Math.abs(dropdownBounds.x - triggerBounds.x) < 2);
    assert.ok(dropdownBounds.x + dropdownBounds.width <= viewport.width);
    await dropdown.getByLabel("Search workspaces").fill("no-such-workspace");
    await expect(
      dropdown.getByText("No workspaces match this search."),
    ).toBeVisible();
    await dropdown.getByLabel("Search workspaces").fill("Clerk test");
    await expect(
      dropdown.getByRole("button", {
        name: /Clerk test workspace Open workspace/,
      }),
    ).toBeVisible();
    if (process.env.AUTH_ARTIFACT_DIR)
      await page.screenshot({
        path: join(
          process.env.AUTH_ARTIFACT_DIR,
          `workspace-dropdown-${viewport.width}.png`,
        ),
      });
    await page.keyboard.press("Escape");
    await expect(dropdown).toHaveCount(0);
    await expect(workspaceTrigger).toBeFocused();
    await workspaceTrigger.click();
    await page.locator(".app-header-heading > .app-page-title").click();
    await expect(dropdown).toHaveCount(0);
    await workspaceTrigger.click();
    await workspaceTrigger.click();
    await expect(workspaceTrigger).toHaveAttribute("aria-expanded", "false");
    if (viewport.width < 760)
      await page.getByRole("button", { name: "Toggle navigation" }).click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Collapse navigation", exact: true })
    .click();
  await workspaceTrigger.click();
  await expect(dropdown).toBeVisible();
  const collapsedBounds = await workspaceTrigger.boundingBox();
  const collapsedDropdownBounds = await dropdown.boundingBox();
  assert.ok(
    Math.abs(
      collapsedDropdownBounds.y - (collapsedBounds.y + collapsedBounds.height),
    ) < 2,
  );
  await dropdown
    .getByRole("button", { name: /Clerk test workspace Open workspace/ })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Welcome Clerk",
      exact: true,
    }),
  ).toBeVisible();
  await page.locator("summary").filter({ hasText: "My Profile" }).click();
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
  // Verify provider redirects without signing in to real Google/Facebook accounts.
  let googleRedirect = false;
  await page.route(/^https:\/\/accounts\.google\.com\//, (route) => {
    googleRedirect = true;
    return route.abort();
  });
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect.poll(() => googleRedirect, { timeout: 25000 }).toBe(true);
  // The aborted Google navigation can still commit its browser error page.
  // Use a fresh tab for the independent Facebook redirect check.
  const facebookPage = await context.newPage();
  await facebookPage.goto(`${origin}/sign-in`);
  let facebookRedirect = false;
  await facebookPage.route(/^https:\/\/(?:www\.)?facebook\.com\//, (route) => {
    facebookRedirect = true;
    return route.abort();
  });
  await facebookPage
    .getByRole("button", { name: "Sign in with Facebook", exact: true })
    .click();
  await expect.poll(() => facebookRedirect, { timeout: 25000 }).toBe(true);
  console.log(
    "Clerk smoke passed: new and existing email OTP, incorrect code, cooldown, profile settings, workspace isolation/create/link/switch, sign-out/revocation, and Google/Facebook authorization redirects. No real messages or emails sent.",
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
  child.kill("SIGTERM");
  await new Promise((resolve) =>
    child.exitCode !== null || child.signalCode !== null
      ? resolve()
      : child.once("exit", resolve),
  );
  await backend.close();
  rmSync(dir, { recursive: true, force: true });
  // The exact random test email was confirmed absent before this run. Never delete other users.
  const users = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of users.data)
    if (user.emailAddresses.some((address) => address.emailAddress === email))
      await clerk.users.deleteUser(user.id);
}
if (failed) process.exitCode = 1;
