import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { testBackend } from "./test-backend.mjs";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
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
  await page.goto(origin);
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("owner");
  await page
    .getByRole("textbox", { name: "Workspace password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  // Shared framing must stay consistent when navigating between modules.
  const frameRoutes = [
    ["/automation", "Automation"],
    ["/", "Home"],
    ["/contacts", "Contacts"],
    ["/activity", "Delivery activity"],
    ["/settings/general", "Settings"],
    ["/settings/channels", "Settings"],
    ["/settings/templates", "Settings"],
    ["/settings/logs", "Settings"],
    ["/settings/access", "Settings"],
  ];
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    let reference;
    for (const [path, title] of frameRoutes) {
      await page.goto(`${origin}${path}`);
      await expect(page.locator(".topbar .app-page-title")).toHaveText(title);
      const frame = await page.locator(".topbar").evaluate((header) => {
        const style = getComputedStyle(header),
          title = getComputedStyle(header.querySelector(".app-page-title"));
        return {
          height: header.getBoundingClientRect().height,
          background: style.backgroundColor,
          fontSize: title.fontSize,
          fontWeight: title.fontWeight,
          padding: style.paddingInlineStart,
        };
      });
      reference ||= frame;
      assert.deepEqual(
        frame,
        reference,
        `${path} shares header tokens at ${width}px`,
      );
      assert.equal(
        await page
          .locator(".sidebar")
          .evaluate((sidebar) => getComputedStyle(sidebar).backgroundColor),
        frame.background,
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${path} fits ${width}px`,
      );
      await expect(page.locator(".edition-label")).toHaveCount(0);
      if (
        (width === 1440 && ["/", "/settings/general"].includes(path)) ||
        (width === 390 && path === "/contacts")
      )
        await page.screenshot({
          path: `/tmp/manychat-unified-${path === "/" ? "home" : path.replaceAll("/", "-")}-${width}.png`,
          fullPage: true,
        });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin);
  const api = async (path, body, method = "POST") => {
    const response = await context.request.fetch(`${origin}${path}`, {
      method,
      headers: { Origin: origin },
      ...(body ? { data: body } : {}),
    });
    assert.ok(response.ok(), `${method} ${path}: ${await response.text()}`);
    return response.json();
  };
  const flow = await api("/api/automations", {
    name: "Spring collection",
    platform: "instagram",
    channelId: channel.id,
    trigger: "keywords",
    keywords: ["SHOP"],
    dm: "Here is the new collection",
    intent: "save",
    status: "draft",
    publicReply: "",
    link: "",
  });
  const second = await api("/api/automations", {
    name: "Product guide",
    platform: "instagram",
    channelId: channel.id,
    trigger: "any",
    keywords: [],
    dm: "Your product guide",
    intent: "save",
    status: "draft",
    publicReply: "",
    link: "",
  });
  // Audit regressions use only disposable records and blocked external requests.
  const evidence = process.env.UI_ARTIFACT_DIR || "data/verification/library";
  mkdirSync(`${evidence}/screenshots`, { recursive: true });
  await backend.seed("contacts", [
    {
      id: "audit-contact",
      workspace: "owner",
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
      platform: "instagram",
      account_id: channel.accountId,
      author_id: "synthetic",
      name: "Alex Fixture",
      subscription: "unknown",
    },
  ]);
  const longFolder = await api("/api/folders", {
    name: "A deliberately long seasonal campaign folder name that must wrap without clipping the primary action",
  });
  const measurements = [];
  for (const width of [320, 390, 761, 768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const folder of ["", longFolder.id]) {
      await page.goto(
        `${origin}/automation?layout=list${folder ? `&folder=${folder}` : ""}`,
      );
      await expect(
        page.getByRole("heading", {
          name: folder ? `Rename ${longFolder.name}` : "My Automations",
          exact: true,
        }),
      ).toBeVisible();
      const action = page.getByRole("button", {
        name: "New automation",
        exact: true,
      });
      await expect(action).toBeInViewport({ ratio: 1 });
      const size = await page.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
      }));
      assert.ok(
        size.document <= size.viewport,
        `Automation ${width}px, folder=${!!folder}: ${JSON.stringify(size)}`,
      );
      if (!folder && width <= 760) {
        const row = page.getByRole("button", {
          name: `Actions for ${flow.name}`,
          exact: true,
        });
        await row.scrollIntoViewIfNeeded();
        await expect(row).toBeInViewport({ ratio: 0.99 });
        const target = await row.boundingBox();
        assert.ok(target.width >= 44 && target.height >= 44);
      }
      measurements.push({ width, longFolder: !!folder, ...size });
      if ([390, 768, 1280].includes(width))
        await page.screenshot({
          path: `${evidence}/screenshots/library-${width}${folder ? "-long-folder" : ""}.png`,
          fullPage: true,
        });
    }
    if (width === 390) {
      const heights = [];
      for (const path of ["/settings/general", "/settings/channels"]) {
        await page.goto(`${origin}${path}`);
        await expect(page.locator(".module-nav")).toBeVisible();
        const nav = await page.locator(".module-nav").evaluate((el) => ({
          height: el.getBoundingClientRect().height,
          wrap: getComputedStyle(el).flexWrap,
        }));
        heights.push(nav.height);
        assert.equal(nav.wrap, "nowrap");
        await page.screenshot({
          path: `${evidence}/screenshots/${path.split("/").at(-1)}-390.png`,
          fullPage: true,
        });
      }
      assert.equal(
        heights[0],
        heights[1],
        "Settings navigation height stays deterministic",
      );
      await page.goto(`${origin}/contacts`);
      await expect(
        page.getByRole("link", { name: /Alex Fixture/ }),
      ).toBeInViewport();
      await expect(page.locator(".contact-mobile-meta")).toHaveText(
        "instagram · unknown",
      );
      await page.screenshot({
        path: `${evidence}/screenshots/contacts-390.png`,
        fullPage: true,
      });
      await page.goto(`${origin}/settings/general`);
      assert.equal(
        await page
          .getByRole("textbox", { name: "Workspace name", exact: true })
          .evaluate((el) => getComputedStyle(el).fontSize),
        "16px",
      );
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${origin}/automation?layout=list`);
  const contrast = async (selector, state) => {
    const result = await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const parse = (c) =>
          c
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number);
        let parent = el,
          bg;
        while (parent) {
          const c = getComputedStyle(parent).backgroundColor;
          if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
            bg = c;
            break;
          }
          parent = parent.parentElement;
        }
        const fg = getComputedStyle(el).color;
        const luminance = (c) =>
          parse(c)
            .map((v) => {
              const x = v / 255;
              return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
            })
            .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
        const a = luminance(fg),
          b = luminance(bg || "rgb(255, 255, 255)");
        return {
          fg,
          bg,
          ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        };
      });
    assert.ok(
      result.ratio >= 4.5,
      `${selector} ${state}: ${JSON.stringify(result)}`,
    );
    measurements.push({ selector, state, ...result });
  };
  for (const selector of [
    ".library-table th:nth-child(2)",
    ".library-view-controls .app-select",
    ".library-view-toggle",
    ".library-status-label",
    ".library-trigger-state",
  ]) {
    await contrast(selector, "default");
    await page.locator(selector).first().hover();
    await contrast(selector, "hover");
    const focus = page.locator(selector).first();
    if (await focus.evaluate((el) => el.matches("button"))) {
      await focus.focus();
      await contrast(selector, "focus");
    }
  }
  // Selected/active labels are measured without changing publication or delivery state.
  await page
    .locator(".library-status-label")
    .first()
    .evaluate((el) => el.classList.add("active"));
  await contrast(".library-status-label.active", "active");
  await page
    .locator(".library-trigger-state")
    .first()
    .evaluate((el) => el.classList.add("is-on"));
  await contrast(".library-trigger-state.is-on", "on");
  writeFileSync(
    `${evidence}/measurements.json`,
    JSON.stringify(measurements, null, 2),
  );
  await api(`/api/folders?id=${longFolder.id}`, null, "DELETE");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Collapse navigation", exact: true })
    .click();
  await page.getByRole("link", { name: "Automation", exact: true }).click();
  await expect(page.locator(".app-page-title")).toHaveText("Automation");
  await expect(
    page.locator(".library-name-line").getByRole("button", { name: flow.name }),
  ).toBeVisible();
  // All filters use the shared menu, including keyboard selection and dismissal.
  const statusFilter = page.getByRole("combobox", { name: "Filter by status" });
  const triggerBounds = await statusFilter.boundingBox();
  await statusFilter.click();
  const statusMenu = page.getByRole("listbox");
  await expect(statusMenu).toBeVisible();
  await expect(
    statusMenu.getByText("Automation status", { exact: true }),
  ).toBeVisible();
  await statusMenu.screenshot({ path: "/tmp/shared-dropdown-desktop.png" });
  const menuBounds = await statusMenu.boundingBox();
  assert.ok(menuBounds.y >= triggerBounds.y + triggerBounds.height + 6);
  assert.ok(Math.abs(menuBounds.width - triggerBounds.width) < 2);
  await page.mouse.click(
    triggerBounds.x + triggerBounds.width / 2,
    triggerBounds.y + triggerBounds.height / 2,
  );
  await expect(statusMenu).not.toBeVisible();
  await statusFilter.click();
  await expect(statusMenu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(statusMenu).not.toBeVisible();
  await expect(statusFilter).toBeFocused();
  await statusFilter.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Any status", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("option", { name: "Paused", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(statusFilter).toHaveText("Paused");
  await expect(page.locator(".library-name-line")).toHaveCount(0);
  await statusFilter.click();
  await page.getByRole("option", { name: "Any status", exact: true }).click();
  await expect(page.locator(".library-name-line")).toHaveCount(2);
  await statusFilter.click();
  await page.mouse.click(700, 20);
  await expect(statusMenu).not.toBeVisible();
  // A real touch sequence must close on the second tap, without reopening.
  const touchContext = await browser.newContext({
    storageState: await context.storageState(),
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  await touchContext.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const touchPage = await touchContext.newPage();
  touchPage.on("pageerror", (error) => pageErrors.push(error.message));
  await touchPage.goto(`${origin}/automation`);
  // Match the visible trigger even while Radix hides it from the accessibility tree.
  const touchFilter = touchPage.locator(
    '[role="combobox"][aria-label="Filter by status"]:visible',
  );
  await expect(touchFilter).toBeVisible();
  const tapTrigger = () => touchFilter.tap();
  for (let cycle = 0; cycle < 3; cycle++) {
    await tapTrigger();
    await expect(touchPage.getByRole("listbox")).toBeVisible();
    await tapTrigger();
    await expect(touchPage.getByRole("listbox")).not.toBeVisible();
    await expect(touchFilter).toHaveAttribute("aria-expanded", "false");
  }
  await tapTrigger();
  await touchPage.getByRole("option", { name: "Draft", exact: true }).tap();
  await expect(touchFilter).toHaveText("Draft");
  await expect(touchPage.getByRole("listbox")).not.toBeVisible();
  await touchContext.close();
  const modal = page.getByRole("dialog");
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  await modal.getByRole("textbox", { name: "Folder name" }).fill("Launch");
  await modal.getByRole("button", { name: "Save folder" }).click();
  await expect(modal).not.toBeVisible();
  await page.screenshot({
    path: "/tmp/automation-library-list.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: `Actions for ${flow.name}`, exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  await modal.getByRole("textbox").fill("Spring launch");
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Spring launch", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Actions for Spring launch", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Move to folder", exact: true })
    .click();
  const destinationSelect = modal.getByRole("combobox");
  const destinationBounds = await destinationSelect.boundingBox();
  await destinationSelect.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.mouse.click(
    destinationBounds.x + destinationBounds.width / 2,
    destinationBounds.y + destinationBounds.height / 2,
  );
  await expect(page.getByRole("listbox")).not.toBeVisible();
  await expect(modal).toBeVisible();
  await destinationSelect.click();
  await page.getByRole("option", { name: "Launch", exact: true }).click();
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page.locator(".library-grid-card")).toHaveCount(2);
  await expect(page.locator(".automation-thumbnail").first()).toBeVisible();
  assert.ok(
    await page.locator(".automation-thumbnail").first().locator("path").count(),
  );
  await page.screenshot({
    path: "/tmp/automation-library-grid.png",
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "List", exact: true }),
  ).toBeVisible();
  await page
    .locator(".library-folder")
    .getByRole("link", { name: "Launch", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Folder breadcrumbs" }),
  ).toContainText("Launch");
  await expect(page.locator(".library-grid-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  await modal.getByRole("textbox", { name: "Folder name" }).fill("Offers");
  await modal.getByRole("button", { name: "Save folder" }).click();
  await expect(modal).not.toBeVisible();
  await page
    .locator(".library-folder")
    .getByRole("link", { name: "Offers", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Folder breadcrumbs" }),
  ).toContainText("LaunchOffers");
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Folder breadcrumbs" }),
  ).toContainText("Offers");
  await page
    .getByRole("button", { name: "Rename Offers", exact: true })
    .click();
  await modal
    .getByRole("textbox", { name: "Folder name" })
    .fill("Early access");
  await modal.getByRole("button", { name: "Save folder" }).click();
  await expect(modal).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Rename Early access", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Folder breadcrumbs" })
    .getByRole("link", { name: "Launch", exact: true })
    .click();
  await page.screenshot({
    path: "/tmp/automation-library-folder.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Select Spring launch", exact: true })
    .check();
  await expect(page.locator(".bulk-bar")).toContainText("1 selected");
  await page
    .getByRole("checkbox", { name: "Select Spring launch", exact: true })
    .uncheck();
  await page
    .getByRole("textbox", { name: "Search automations", exact: true })
    .fill("no matching automation");
  await expect(
    page.getByRole("heading", { name: "No automations match these filters" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Clear filters", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Spring launch", exact: true }),
  ).toBeVisible();
  for (const width of [390, 760, 761, 768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await statusFilter.click();
    const mobileMenu = await page.getByRole("listbox").boundingBox();
    assert.ok(mobileMenu.x >= 0 && mobileMenu.x + mobileMenu.width <= width);
    await expect(
      page.getByRole("option", { name: "Paused", exact: true }),
    ).toBeInViewport();
    await page.keyboard.press("Escape");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `Page fits ${width}px: ${JSON.stringify(
        await page.evaluate(() =>
          [...document.querySelectorAll("body *")]
            .filter(
              (e) =>
                e.getBoundingClientRect().right > innerWidth + 1 &&
                getComputedStyle(e).position !== "fixed",
            )
            .map((e) => [
              e.tagName,
              e.className,
              e.getBoundingClientRect().right,
            ])
            .slice(0, 20),
        ),
      )}`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page.locator(".library-grid-card")).toHaveCount(1);
  const gridActions = page.getByRole("button", {
    name: "Actions for Spring launch",
    exact: true,
  });
  await gridActions.scrollIntoViewIfNeeded();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await gridActions.focus();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await gridActions.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "Rename", exact: true }),
  ).toBeInViewport();
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: "/tmp/automation-library-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Rename Launch", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Remove folder", exact: true })
    .click();
  await modal.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(page).toHaveURL(/\/automation\?layout=grid$/);
  await expect(
    page
      .locator(".library-folder")
      .getByRole("link", { name: "Early access", exact: true }),
  ).toBeVisible();
  assert.equal(
    (await api("/api/automations?id=" + flow.id, null, "GET")).automation
      .folderId,
    "",
  );
  await page
    .locator(".library-folder")
    .getByRole("link", { name: "Early access", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Folder breadcrumbs" }),
  ).toContainText("Early access");
  const targetFolder = new URL(page.url()).searchParams.get("folder");
  await page
    .getByRole("button", { name: "New automation", exact: true })
    .click();
  const firstSave = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/rpc/saveDraft" &&
      !response.request().postDataJSON().document.id,
  );
  await modal
    .getByRole("button", { name: "Start from scratch", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .fill("Folder draft");
  const createdResponse = await firstSave;
  assert.ok(createdResponse.ok());
  assert.equal(
    (await createdResponse.json()).folderId,
    targetFolder,
    "New drafts retain their folder",
  );
  assert.deepEqual(pageErrors, [], "Browser runtime errors");
  console.log(
    "Automation library smoke passed: shared dropdown appearance/positioning, keyboard selection, dismissal, dialog selection, mobile menus, list/grid, graph thumbnails, overflow actions, saved layout, nested folders, rename/move, search, bulk selection and safe folder removal.",
  );
} catch (error) {
  await browser
    ?.contexts()[0]
    ?.pages()[0]
    ?.screenshot({
      path: "/tmp/automation-library-failure.png",
      fullPage: true,
    })
    .catch(() => {});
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
