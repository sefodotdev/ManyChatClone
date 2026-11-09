import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const origin = `http://localhost:${port}`,
  dir = mkdtempSync(join(tmpdir(), "comment-studio-ui-")),
  password = randomBytes(24).toString("hex");
const child = spawn(process.execPath, ["scripts/run.mjs", "start"], {
  env: {
    ...process.env,
    AUTH_PROVIDER: "legacy",
    CLERK_SECRET_KEY: "",
    NODE_ENV: "production",
    PORT: String(port),
    APP_URL: origin,
    DATABASE_PATH: join(dir, "test.sqlite"),
    OWNER_PASSWORD: password,
    SESSION_SECRET: randomBytes(32).toString("hex"),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    ALLOW_SIGNUP: "true",
    META_APP_ID: "",
    META_APP_SECRET: randomBytes(32).toString("hex"),
    META_WEBHOOK_VERIFY_TOKEN: randomBytes(32).toString("hex"),
    META_API_VERSION: "v27.0",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "",
  browser,
  inspect;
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
  inspect = new DatabaseSync(join(dir, "test.sqlite"));
  inspect.exec("PRAGMA busy_timeout=5000");
  const channel = {
    id: "instagram:ui-fixture",
    platform: "instagram",
    accountId: "ui-fixture",
    pageId: "ui-page",
    name: "UI fixture account",
    username: "fixture",
    connectedAt: new Date().toISOString(),
  };
  inspect
    .prepare("INSERT INTO channels(id,data,token,workspace) VALUES(?,?,?,?)")
    .run(
      channel.id,
      JSON.stringify(channel),
      "deliberately-unusable-fixture-token",
      "owner",
    );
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
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(origin);
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("owner");
  await page
    .getByRole("textbox", { name: "Workspace password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome to My workspace" }),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("font-family", /InterVariable/);
  await page
    .getByRole("button", { name: "Collapse navigation", exact: true })
    .click();
  await expect(page.locator(".sidebar")).toHaveCSS("width", "64px");
  await page
    .getByRole("button", { name: "Expand navigation", exact: true })
    .click();
  await page.getByRole("link", { name: "Automation", exact: true }).click();
  await expect(page).toHaveURL(`${origin}/automation`);
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("textbox", { name: "Folder name" }).fill("Launch");
  await modal.getByRole("button", { name: "Save folder" }).click();
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "New automation", exact: true })
    .click();
  await expect(
    modal.getByRole("heading", { name: "Automation templates", exact: true }),
  ).toBeVisible();
  await modal
    .getByRole("button", { name: "Start from scratch", exact: true })
    .click();
  const canvas = page.getByRole("region", { name: "Comment automation flow" });
  await expect(canvas).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Flow view", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit Comment trigger", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .fill("UI regression flow");
  await page
    .getByLabel("Connected account", { exact: true })
    .selectOption(channel.id);
  await page.getByRole("textbox", { name: /Excluded keywords/ }).fill("STOP");
  await page.getByRole("textbox", { name: /Excluded keywords/ }).press("Enter");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await modal
    .getByRole("textbox", { name: "Comment text", exact: true })
    .fill("LINK STOP");
  await modal.getByRole("button", { name: "Run local test" }).click();
  await expect(
    modal.getByText("Excluded keyword matched: STOP.", { exact: true }),
  ).toBeVisible();
  await modal
    .getByRole("textbox", { name: "Comment text", exact: true })
    .fill("LINK");
  await modal.getByRole("button", { name: "Run local test" }).click();
  await expect(
    modal.getByText(/Matched. This configuration would enqueue/),
  ).toBeVisible();
  await modal.getByRole("button", { name: "Close dialog" }).click();
  assert.equal(inspect.prepare("SELECT COUNT(*) AS n FROM jobs").get().n, 0);
  assert.equal(
    inspect.prepare("SELECT COUNT(*) AS n FROM contacts").get().n,
    0,
  );
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await page
    .locator(".node-palette")
    .getByRole("button", { name: /Public response/ })
    .click();
  await page
    .getByRole("button", { name: "Edit Public response", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Reply variant 1", exact: true })
    .fill("First public variant");
  await page
    .getByRole("button", { name: "Add reply variant", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Reply variant 2", exact: true })
    .fill("Second public variant");
  await page
    .getByRole("button", { name: "Move reply variant 2 up", exact: true })
    .click();
  await expect(page.locator(".automation-node.reply .node-message")).toHaveText(
    "Second public variant",
  );
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await modal
    .getByLabel("Preview public reply variant", { exact: true })
    .selectOption("0");
  await expect(modal.locator(".public-preview p")).toHaveText(
    "Second public variant",
  );
  await modal.getByRole("button", { name: "Close dialog" }).click();
  // Move a real node; its saved layout must survive reopening the editor.
  const dragTarget = page.locator(
    '.react-flow__node[data-id="public-response"] .node-type',
  );
  const nodeBox = await dragTarget.boundingBox();
  assert.ok(nodeBox);
  await page.mouse.move(nodeBox.x + 60, nodeBox.y + 20);
  await page.mouse.down();
  await page.mouse.move(nodeBox.x + 110, nodeBox.y + 52, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page).toHaveURL(/\/automation\/[0-9a-f-]{36}$/);
  const flowUrl = page.url();
  const moved = JSON.parse(
    inspect.prepare("SELECT data FROM automations").get().data,
  );
  assert.ok(
    moved.graph?.positions["public-response"],
    "Dragged node position was not saved",
  );
  assert.notEqual(moved.graph.positions["public-response"].x, 510);
  // Basic/Flow switch edits the same document; undo and redo retain history after saving.
  await page
    .getByRole("button", { name: "Basic builder", exact: true })
    .click();
  await page.getByRole("button", { name: /Initial private reply/ }).click();
  await page
    .getByRole("textbox", { name: "Private reply text", exact: true })
    .fill("A basic-view edit");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).not.toHaveValue("A basic-view edit");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toHaveValue("A basic-view edit");
  await page.getByRole("button", { name: "Flow builder", exact: true }).click();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    "A basic-view edit",
  );
  // Remove a connection by keyboard; disconnected drafts save, but cannot publish.
  const privateEdge = page.locator(
    '.react-flow__edge[data-id="comment-trigger:private-reply"]',
  );
  await privateEdge.focus();
  await privateEdge.press("Enter");
  await privateEdge.press("Delete");
  await expect(
    page.getByText(
      "Connect the comment trigger to the private reply before publishing.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect
    .poll(
      () =>
        JSON.parse(inspect.prepare("SELECT data FROM automations").get().data)
          .graph.edges.length,
    )
    .toBe(1);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(modal).toContainText("Connect the comment trigger");
  await modal
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit Private reply", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bounds = document
          .querySelector(".flow-workspace")
          .getBoundingClientRect();
        return [...document.querySelectorAll(".react-flow__node")].every(
          (node) => {
            const r = node.getBoundingClientRect();
            return (
              r.left >= bounds.left &&
              r.right <= bounds.right &&
              r.top >= bounds.top &&
              r.bottom <= bounds.bottom
            );
          },
        );
      }),
    )
    .toBe(true);
  const sourceHandle = await page
    .locator(
      '.react-flow__node[data-id="comment-trigger"] .react-flow__handle.source',
    )
    .boundingBox();
  const targetHandle = await page
    .locator(
      '.react-flow__node[data-id="private-reply"] .react-flow__handle.target',
    )
    .boundingBox();
  assert.ok(sourceHandle && targetHandle);
  await page.mouse.move(
    sourceHandle.x + sourceHandle.width / 2,
    sourceHandle.y + sourceHandle.height / 2,
  );
  await expect
    .poll(() =>
      page.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.classList.contains("react-flow__handle"),
        {
          x: sourceHandle.x + sourceHandle.width / 2,
          y: sourceHandle.y + sourceHandle.height / 2,
        },
      ),
    )
    .toBe(true);
  await page.mouse.down();
  await page.mouse.move(
    targetHandle.x + targetHandle.width / 2,
    targetHandle.y + targetHandle.height / 2,
    { steps: 15 },
  );
  await page.mouse.up();
  await expect(page.locator(".flow-warning")).toHaveCount(0);
  const publicNode = page.locator(
    '.react-flow__node[data-id="public-response"]',
  );
  await publicNode.focus();
  await publicNode.press("Enter");
  await publicNode.press("Delete");
  await expect(publicNode).toHaveCount(0);
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await page
    .locator(".node-palette")
    .getByRole("button", { name: /Public response/ })
    .click();
  await expect(publicNode).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await modal
    .getByRole("button", { name: "Publish revision", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Publish changes", exact: true }),
  ).toBeVisible();
  const before = JSON.parse(
    inspect.prepare("SELECT data FROM automations").get().data,
  );
  assert.ok(before.publishedRevisionId);
  await page
    .getByRole("button", { name: "Edit Private reply", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Private reply text", exact: true })
    .fill("A saved draft must not change the published message.");
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    "A saved draft must not change the published message.",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const after = JSON.parse(
    inspect.prepare("SELECT data FROM automations").get().data,
  );
  assert.equal(after.published.dm, before.published.dm);
  assert.notEqual(after.dm, after.published.dm);
  await page
    .getByRole("button", { name: "View published", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Published revision", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    before.published.dm,
  );
  await page.getByRole("button", { name: "Edit draft", exact: true }).click();
  const priorZoom = Number(
    (await page.locator(".canvas-zoom>span").innerText()).replace("%", ""),
  );
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(async () =>
      Number(
        (await page.locator(".canvas-zoom>span").innerText()).replace("%", ""),
      ),
    )
    .toBeGreaterThan(priorZoom);
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit Private reply", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Private reply text", exact: true })
    .fill("Recover this unsaved draft after navigation.");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.values(sessionStorage).some((v) =>
          v.includes("Recover this unsaved draft"),
        ),
      ),
    )
    .toBe(true);
  await page.goBack();
  await page.goForward();
  await expect(
    page.getByRole("dialog", { name: "Recover unsaved edits?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Recover draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit Private reply", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toHaveValue("Recover this unsaved draft after navigation.");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  // Inspect the actual desktop and phone builder layout using fixture data only.
  if (process.env.UI_ARTIFACT_DIR) {
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "automation-desktop.png"),
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toBeVisible();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    "Node editor overflows the narrow screen",
  );
  await page
    .getByRole("button", { name: "Close node settings", exact: true })
    .click();
  await expect(page.locator(".node-inspector")).toHaveCount(0);
  await expect(canvas).toBeVisible();
  await expect
    .poll(async () => {
      const card = await page.locator(".automation-node.dm").boundingBox();
      return card && card.x >= 0 && card.x + card.width <= 390;
    })
    .toBeTruthy();
  if (process.env.UI_ARTIFACT_DIR) {
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "automation-mobile.png"),
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Browser back/forward must restore the saved flow URL and content.
  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contacts", exact: true, level: 1 }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(flowUrl);
  await expect(
    page.getByRole("textbox", { name: "Automation name", exact: true }),
  ).toHaveValue("UI regression flow");
  await page.goForward();
  await expect(page).toHaveURL(`${origin}/contacts`);
  const now = new Date().toISOString();
  inspect
    .prepare(
      "INSERT INTO contacts(id,workspace,platform,account_id,author_id,name,created,updated) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(
      "contact-ui",
      "owner",
      "instagram",
      "ui-fixture",
      "person-ui",
      "UI fixture contact",
      now,
      now,
    );
  await page.reload();
  await page
    .getByRole("button", { name: "Create tag", exact: true })
    .first()
    .click();
  await modal.getByRole("textbox", { name: "Tag name" }).fill("Interested");
  await modal.getByRole("button", { name: "Create tag", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("link", { name: "UI fixture contact", exact: false })
    .click();
  await expect(modal).toBeVisible();
  await modal.getByRole("button", { name: "Interested", exact: true }).click();
  await expect(
    modal.getByRole("button", { name: "Interested", exact: true }),
  ).toHaveClass(/primary/);
  await page.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("Regression workspace");
  await page.getByLabel("Timezone", { exact: true }).fill("Africa/Cairo");
  await page
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Workspace settings saved." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(
    page.getByText("UI fixture account", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Disable", exact: true }).click();
  await modal
    .getByRole("button", { name: "Disable channel", exact: true })
    .click();
  await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
  assert.equal(
    JSON.parse(inspect.prepare("SELECT data FROM automations").get().data)
      .status,
    "paused",
  );
  // Catalog installation creates a persistent draft and records an installation without sending.
  await page
    .getByRole("link", { name: "Installed templates", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Choose a template", exact: true })
    .click();
  await modal
    .getByRole("textbox", { name: "Search templates", exact: true })
    .fill("guide");
  await modal
    .getByRole("button", { name: "Preview and set up", exact: true })
    .click();
  await modal
    .getByRole("textbox", { name: "Draft name", exact: true })
    .fill("Installed guide draft");
  await modal
    .getByRole("textbox", { name: "Destination URL (required)", exact: true })
    .fill("https://example.com/guide");
  await modal
    .getByRole("button", { name: "Install as draft", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Automation name", exact: true }),
  ).toHaveValue("Installed guide draft");
  assert.equal(
    inspect.prepare("SELECT COUNT(*) AS n FROM template_installations").get().n,
    1,
  );
  assert.equal(inspect.prepare("SELECT COUNT(*) AS n FROM jobs").get().n, 0);
  // Full-history filtering reaches records older than the previous latest-100 limit.
  for (let i = 0; i < 105; i++) {
    inspect
      .prepare(
        "INSERT INTO jobs(id,data,status,due,created,workspace) VALUES(?,?,?,?,?,?)",
      )
      .run(
        `ui-history-${i}`,
        JSON.stringify({
          automationId: moved.id,
          automationName:
            i === 0 ? "Old searchable outcome" : "History fixture",
          platform: "instagram",
          accountId: "ui-fixture",
          channelId: channel.id,
          username: "fixture",
          comment: "LINK",
          action: "dm",
          text: "Saved fixture",
        }),
        "pending",
        Date.now() + 86400000,
        new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
        "owner",
      );
  }
  await page
    .getByRole("link", { name: "Delivery activity", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search retained history", exact: true })
    .fill("Old searchable");
  await page
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Old searchable outcome", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/search=Old/);
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await modal
    .getByRole("button", { name: "Cancel pending delivery", exact: true })
    .click();
  const cancellation = page.getByRole("dialog", {
    name: "Cancel 1 pending delivery?",
    exact: true,
  });
  await cancellation
    .getByRole("button", { name: "Cancel deliveries", exact: true })
    .click();
  await expect(page.locator("tbody .status.cancelled").first()).toBeVisible();
  assert.equal(
    inspect.prepare("SELECT status FROM jobs WHERE id='ui-history-0'").get()
      .status,
    "cancelled",
  );
  // Narrow layout and keyboard dialog focus containment.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page
    .getByRole("button", { name: "Toggle navigation", exact: true })
    .click();
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await expect(modal).toBeVisible();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => !!document.activeElement?.closest("dialog")),
    true,
  );
  await page.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    "Narrow screen has horizontal page overflow",
  );
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome to Regression workspace" }),
  ).toBeVisible();
  assert.deepEqual(pageErrors, [], "Browser runtime errors");
  await context.close();
  console.log(
    "UI smoke passed: default node canvas, drag/layout persistence, add/remove response nodes, keyboard edge deletion, handle reconnection, publication validation, live/draft separation, preview isolation, recovery/history, contacts/settings, responsive fit and keyboard dialogs, catalog installation, full-history URL filtering and pending cancellation.",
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
  inspect?.close();
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    child.once("exit", resolve);
    setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 3000).unref();
  });
  rmSync(dir, { recursive: true, force: true });
}
