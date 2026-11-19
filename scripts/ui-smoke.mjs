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
import { verifyReconnectBanner } from "./reconnect-banner-check.mjs";
function draftRequest(request) {
  const body = request.postDataJSON();
  return new URL(request.url()).pathname === "/api/rpc/saveDraft"
    ? {
        ...body.document,
        intent: "save",
        expectedVersion: body.expectedVersion,
      }
    : body;
}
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
const automationTrace = [];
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
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/rpc/saveDraft") {
      const body = request.postDataJSON();
      automationTrace.push({
        phase: "request",
        version: body.expectedVersion,
        reply: body.document.publicReply,
        edges: body.document.graph?.edges.map((edge) => edge.id),
      });
    }
  });
  page.on("response", async (response) => {
    if (
      new URL(response.url()).pathname === "/api/rpc/saveDraft" &&
      response.ok()
    ) {
      try {
        const body = await response.json();
        automationTrace.push({
          phase: "response",
          version: body.draftVersion,
          reply: body.publicReply,
          edges: body.graph?.edges.map((edge) => edge.id),
        });
      } catch {}
    }
  });
  const nodeIds = {
    "Comment trigger": "comment-trigger",
    "Public response": "public-response",
    "Private reply": "private-reply",
  };
  const editNode = async (title) => {
    await page
      .locator(`.react-flow__node[data-id="${nodeIds[title]}"] .node-card`)
      .click();
    if (page.viewportSize().width <= 760) {
      await page
        .getByRole("button", { name: `Edit ${title}`, exact: true })
        .click();
    }
    await expect(page.locator(".node-inspector")).toBeVisible();
  };

  const connectionPoint = async (edge, fraction = 0.5) =>
    edge.locator(".react-flow__edge-path").evaluate((path, fraction) => {
      const point = path.getPointAtLength(path.getTotalLength() * fraction);
      const screen = new DOMPoint(point.x, point.y).matrixTransform(
        path.getScreenCTM(),
      );
      return { x: screen.x, y: screen.y };
    }, fraction);
  const toolbarAction = async (name, role = "menuitem") => {
    await page
      .getByRole("button", { name: "More automation actions", exact: true })
      .click();
    await page.getByRole(role, { name, exact: true }).click();
  };
  const renameMessage = async (name) => {
    await page
      .getByRole("button", { name: "Rename message", exact: true })
      .click();
    const field = page.getByRole("textbox", {
      name: "Message name",
      exact: true,
    });
    await field.fill(name);
    await field.press("Enter");
    await expect(page.locator(".inspector-node-title")).toHaveText(name);
    await expect(field).toHaveCount(0);
  };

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
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await verifyReconnectBanner({ page, backend, channel, origin });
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
  await expect(
    page.getByRole("heading", {
      name: "Create a comment automation",
      exact: true,
    }),
  ).toBeVisible();
  const cacheRequests = [];
  const trackCacheRequests = (request) => {
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname.startsWith("/api/")
    )
      cacheRequests.push(request.url());
  };
  page.on("request", trackCacheRequests);
  await page.waitForTimeout(16_000);
  assert.deepEqual(
    cacheRequests,
    [],
    "The old 15-second dashboard/list polling loop is gone",
  );
  for (const name of ["Grid", "List"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(250);
  }
  assert.deepEqual(
    cacheRequests,
    [],
    "Presentation-only list/grid changes reuse the same data",
  );
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Automation", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Create a comment automation",
      exact: true,
    }),
  ).toBeVisible();
  await page.waitForTimeout(250);
  assert.deepEqual(
    cacheRequests,
    [],
    "Workspace navigation retains cached lists, folders, and server-seeded dashboard data",
  );
  page.off("request", trackCacheRequests);

  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const modal = page.getByRole("dialog").and(page.locator("dialog"));
  const previewPanel = page.getByRole("complementary", {
    name: "Automation preview",
    exact: true,
  });
  await modal.getByRole("textbox", { name: "Folder name" }).fill("Launch");
  await modal.getByRole("button", { name: "Save folder" }).click();
  await expect(modal).not.toBeVisible();
  let releaseFirstDraft;
  const firstDraftGate = new Promise((resolve) => {
    releaseFirstDraft = resolve;
  });
  let heldFirstDraft = false;
  const holdFirstDraft = async (route) => {
    if (
      route.request().method() === "POST" &&
      !draftRequest(route.request()).id &&
      draftRequest(route.request()).intent === "save" &&
      !heldFirstDraft
    ) {
      heldFirstDraft = true;
      await firstDraftGate;
    }
    await route.fallback();
  };
  await page.route("**/api/rpc/saveDraft", holdFirstDraft);
  const firstDraftRequest = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/rpc/saveDraft" &&
      !draftRequest(request).id &&
      draftRequest(request).intent === "save",
  );
  // Preserve the original assertion failure if cleanup closes this pending listener.
  void firstDraftRequest.catch(() => {});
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
  await expect(page.locator(".node-actions")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Close node settings", exact: true })
    .click();
  await expect(page.locator(".node-inspector")).toHaveCount(0);
  await page
    .locator('.react-flow__node[data-id="comment-trigger"] .node-card')
    .click();
  await expect(page.locator(".node-inspector")).toBeVisible();
  await page
    .locator('.react-flow__node[data-id="comment-trigger"] .node-card')
    .hover();
  await page.locator('.react-flow__node[data-id="comment-trigger"]').focus();
  await expect(
    page.getByRole("button", {
      name: "Duplicate Comment trigger",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Edit Comment trigger", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Delete Comment trigger", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .fill("UI regression flow");
  await expect(
    page.getByRole("combobox", { name: "Connected account", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Channel", exact: true }),
  ).toHaveCount(0);
  await expect(
    canvas.getByText("A Trigger is an event that starts your Automation.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .locator(".trigger-overview")
    .getByRole("button", { name: "+ New Trigger", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "New Trigger", exact: true })
    .getByRole("button", { name: /User comments on your Post or Reel/ })
    .click();
  await expect(canvas.getByText(/UI fixture account/)).toBeVisible();
  await page.getByRole("textbox", { name: /Excluded keywords/ }).fill("STOP");
  await page.getByRole("textbox", { name: /Excluded keywords/ }).press("Enter");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await previewPanel.getByRole("tab", { name: "Test", exact: true }).click();
  await previewPanel
    .getByRole("textbox", { name: "Comment text", exact: true })
    .fill("LINK STOP");
  await previewPanel.getByRole("button", { name: "Test automation" }).click();
  await expect(
    previewPanel.getByText("Excluded keyword matched: STOP.", { exact: true }),
  ).toBeVisible();
  await previewPanel
    .getByRole("textbox", { name: "Comment text", exact: true })
    .fill("LINK");
  await previewPanel.getByRole("button", { name: "Test automation" }).click();
  await expect(
    previewPanel.getByText(/Matched. This comment would start the automation./),
  ).toBeVisible();
  await previewPanel.getByRole("button", { name: "Close preview" }).click();
  assert.equal((await backend.rows("jobs")).length, 0);
  assert.equal((await backend.rows("contacts")).length, 0);
  await firstDraftRequest;
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await page
    .locator(".node-palette")
    .getByRole("button", { name: /Public response/ })
    .click();
  await editNode("Public response");
  await page
    .getByRole("textbox", { name: "Reply variant 1", exact: true })
    .fill("First public variant");
  releaseFirstDraft();
  await expect(page).toHaveURL(/\/automation\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("textbox", { name: "Reply variant 1", exact: true }),
  ).toHaveAttribute("data-value", "First public variant");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(sessionStorage).filter(
            (key) => key.startsWith("comment-studio:") && key.endsWith(":new"),
          ).length,
      ),
    )
    .toBe(0);
  await page.unroute("**/api/rpc/saveDraft", holdFirstDraft);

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
  await previewPanel
    .getByRole("combobox", { name: "Content to preview", exact: true })
    .click();
  await expect(
    page.getByRole("option", { name: "Published revision", exact: true }),
  ).toHaveAttribute("data-disabled", "");
  await page.keyboard.press("Escape");
  await expect(previewPanel).toBeVisible();
  await previewPanel.locator(".public-preview summary").click();
  await previewPanel
    .getByLabel("Preview public reply variant", { exact: true })
    .click();
  await page.getByRole("option", { name: "Variant 1", exact: true }).click();
  await expect(previewPanel.locator(".public-preview p")).toHaveText(
    "Second public variant",
  );
  await previewPanel.getByRole("button", { name: "Close preview" }).click();
  // Move a real node; its saved layout must survive reopening the editor.
  const dragTarget = page.locator(
    '.react-flow__node[data-id="public-response"] .node-type',
  );
  // Closing a preview or remounting Flow can animate fitView. Measure after it settles.
  async function stableCanvas() {
    await expect
      .poll(async () => {
        const viewport = page.locator(".react-flow__viewport");
        const before = await viewport.getAttribute("style");
        await page.waitForTimeout(120);
        return before === (await viewport.getAttribute("style"));
      })
      .toBe(true);
  }
  await stableCanvas();
  const nodeBox = await dragTarget.boundingBox();
  assert.ok(nodeBox);
  await page.mouse.move(nodeBox.x + 60, nodeBox.y + 20);
  await page.mouse.down();
  await page.mouse.move(nodeBox.x + 110, nodeBox.y + 52, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/automation\/[0-9a-f-]{36}$/);
  const flowUrl = page.url();
  const moved = JSON.parse(
    JSON.stringify((await backend.rows("automations"))[0].data),
  );
  assert.ok(
    moved.graph?.positions["public-response"],
    "Dragged node position was not saved",
  );
  assert.notEqual(moved.graph.positions["public-response"].x, 510);
  // Basic/Flow switch edits the same document; undo and redo retain history after saving.
  await toolbarAction("Basic builder", "menuitemradio");
  await page.getByRole("button", { name: /Initial private reply/ }).click();
  await page
    .getByRole("textbox", { name: "Private reply text", exact: true })
    .fill("A basic-view edit");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).not.toHaveAttribute("data-value", "A basic-view edit");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toHaveAttribute("data-value", "A basic-view edit");
  await toolbarAction("Flow builder", "menuitemradio");
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    "A basic-view edit",
  );
  // Remove a connection by keyboard; disconnected drafts save, but cannot publish.
  const privateEdge = page.locator(
    '.react-flow__edge[data-id="comment-trigger:private-reply"]',
  );
  await expect(page.locator(".react-flow__edge-text")).toHaveCount(0);
  await expect(page.locator(".connection-tools")).toHaveCount(0);
  const privateDelete = page.locator(
    '.connection-delete-toolbar[data-edge-id="comment-trigger:private-reply"]',
  );
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .hover();
  await expect(privateDelete).toHaveCount(0);
  await stableCanvas();
  const privatePoint = await connectionPoint(privateEdge, 0.75);
  await page.mouse.move(privatePoint.x, privatePoint.y);
  await expect(
    privateDelete.getByRole("button", { name: /^Delete connection/ }),
  ).toBeVisible();
  const floatingDelete = privateDelete.getByRole("button", {
    name: /^Delete connection/,
  });
  const floatingBounds = await floatingDelete.boundingBox();
  assert.ok(
    Math.abs(floatingBounds.x + floatingBounds.width / 2 - privatePoint.x) <= 2,
  );
  assert.ok(
    Math.abs(floatingBounds.y + floatingBounds.height + 24 - privatePoint.y) <=
      2,
  );
  // Stay clear of the overlapping hit area where the two response edges fork.
  const movedPoint = await connectionPoint(privateEdge, 0.65);
  await page.mouse.move(movedPoint.x, movedPoint.y);
  await expect
    .poll(async () => {
      const bounds = await floatingDelete.boundingBox();
      return Math.abs(bounds.x + bounds.width / 2 - privatePoint.x);
    })
    .toBeLessThanOrEqual(2);
  // Passing onto the button preserves the same hover anchor, including on return.
  await floatingDelete.hover();
  const buttonHoverBounds = await floatingDelete.boundingBox();
  assert.ok(Math.abs(buttonHoverBounds.x - floatingBounds.x) <= 2);
  await page.mouse.move(movedPoint.x, movedPoint.y);
  const returnedBounds = await floatingDelete.boundingBox();
  assert.ok(Math.abs(returnedBounds.x - floatingBounds.x) <= 2);
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .hover();
  await expect(privateDelete).toHaveCount(0);
  // Re-enter near the target: the earlier fork position can belong to the
  // public response's wider hit area, so it does not test this edge's re-entry.
  const reentryPoint = await connectionPoint(privateEdge, 0.9);
  assert.equal(
    await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest(".react-flow__edge")
          ?.getAttribute("data-id"),
      reentryPoint,
    ),
    "comment-trigger:private-reply",
  );
  await page.mouse.move(reentryPoint.x, reentryPoint.y + 80);
  await expect(page.locator(".connection-delete-toolbar")).toHaveCount(0);
  await page.mouse.move(reentryPoint.x, reentryPoint.y);
  await expect
    .poll(async () => {
      const bounds = await floatingDelete.boundingBox();
      if (!bounds) return Infinity;
      return Math.max(
        Math.abs(bounds.x + bounds.width / 2 - reentryPoint.x),
        Math.abs(bounds.y + bounds.height + 24 - reentryPoint.y),
      );
    })
    .toBeLessThanOrEqual(2);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "connection-delete-desktop.png"),
    });
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .hover();
  await expect(privateDelete).toHaveCount(0);
  await page.keyboard.press("Tab");
  await privateEdge.focus();
  await expect(
    privateDelete.getByRole("button", { name: /^Delete connection/ }),
  ).toBeVisible();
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
      async () =>
        JSON.parse(JSON.stringify((await backend.rows("automations"))[0].data))
          .graph.edges.length,
    )
    .toBe(1);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(modal).toContainText("Connect the comment trigger");
  await modal
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await editNode("Private reply");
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
  await publicNode.hover();
  await expect(
    page.getByRole("button", { name: "Delete Public response", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete Public response", exact: true })
    .click();
  await expect(publicNode).toHaveCount(0);
  await expect(page.locator(".node-inspector")).toHaveCount(0);
  await expect(page.locator(".flow-warning")).toHaveCount(0);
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
    page.getByRole("button", { name: "Update", exact: true }),
  ).toBeVisible();
  const before = JSON.parse(
    JSON.stringify((await backend.rows("automations"))[0].data),
  );
  assert.ok(before.publishedRevisionId);
  await editNode("Private reply");
  await page
    .getByRole("textbox", { name: "Private reply text", exact: true })
    .fill("A saved draft must not change the published message.");
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    "A saved draft must not change the published message.",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const after = JSON.parse(
    JSON.stringify((await backend.rows("automations"))[0].data),
  );
  assert.equal(after.published.dm, before.published.dm);
  assert.notEqual(after.dm, after.published.dm);
  // The compact header stays a single row with long titles and every saved state.
  const toolbar = page.locator(".editor-header");
  await expect(page.locator(".topbar")).toHaveCount(0);
  await expect(page.locator(".builder-view-toolbar")).toHaveCount(0);
  const originalToolbarName = await page
    .getByLabel("Automation name", { exact: true })
    .inputValue();
  await page
    .getByLabel("Automation name", { exact: true })
    .fill(
      "A deliberately long automation title to check the compact toolbar across desktop and tablet widths",
    );
  for (const width of [1920, 1440, 1024, 820, 761]) {
    await page.setViewportSize({ width, height: 1000 });
    const bounds = await toolbar.boundingBox();
    assert.equal(bounds.y, 0);
    assert.equal(bounds.height, 66);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `Toolbar overflows at ${width}`,
    );
    for (const name of ["Preview", "Save draft", "More automation actions"]) {
      const action = await toolbar
        .getByRole("button", { name, exact: true })
        .boundingBox();
      assert.ok(
        action.x >= 0 && action.x + action.width <= width,
        `${name} at ${width}`,
      );
      assert.ok(action.y >= 0 && action.y + action.height <= 64);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByLabel("Automation name", { exact: true })
    .fill(originalToolbarName);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const more = page.getByRole("button", {
    name: "More automation actions",
    exact: true,
  });
  await more.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "Duplicate", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("menuitem", { name: "Revert to published", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await more.click();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "compact-toolbar-menu-desktop.png",
      ),
    });
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await toolbarAction("Show version history");
  await expect(
    page.getByRole("heading", { name: "Published revisions", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await toolbarAction("Revert to published");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    after.dm,
  );
  await toolbarAction("Revert to published");
  await page.getByRole("button", { name: "Revert draft", exact: true }).click();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    before.published.dm,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    after.dm,
  );

  await toolbarAction("View published");
  await expect(page.locator(".trigger-overview")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove comment trigger", exact: true }),
  ).toBeDisabled();
  await page.locator(".trigger-configured-main").click();
  await expect(
    page.getByRole("heading", { name: "Published revision", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".automation-node.dm .node-message")).toHaveText(
    before.published.dm,
  );
  const readOnlyPoint = await connectionPoint(
    page.locator('.react-flow__edge[data-id="comment-trigger:private-reply"]'),
  );
  await page.mouse.move(readOnlyPoint.x, readOnlyPoint.y);
  await expect(page.locator(".connection-delete-toolbar")).toHaveCount(0);
  await toolbarAction("Edit draft");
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
  await editNode("Private reply");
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
  await editNode("Private reply");
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toHaveAttribute(
    "data-value",
    "Recover this unsaved draft after navigation.",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  // Inspect the actual desktop and phone builder layout using fixture data only.
  if (process.env.UI_ARTIFACT_DIR) {
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "automation-desktop.png"),
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileInspector = page.getByRole("dialog", {
    name: "Selected node settings",
  });
  await expect(mobileInspector).toBeVisible();
  const inspectorBounds = await mobileInspector.boundingBox();
  assert.deepEqual(inspectorBounds, { x: 0, y: 0, width: 390, height: 844 });
  await expect(
    page.getByRole("textbox", { name: "Private reply text", exact: true }),
  ).toBeVisible();
  const mobileDraft = "A reply edited on mobile and retained after Done.";
  await mobileInspector
    .getByLabel("Private reply text", { exact: true })
    .fill(mobileDraft);
  await expect(
    mobileInspector.getByRole("button", { name: "Done", exact: true }),
  ).toBeInViewport();
  await mobileInspector.locator(".builder-form").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(
    mobileInspector.getByRole("button", {
      name: "Close node settings",
      exact: true,
    }),
  ).toBeInViewport();
  await expect(
    mobileInspector.getByRole("button", { name: "Done", exact: true }),
  ).toBeInViewport();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "mobile-node-fullscreen.png"),
    });
  await mobileInspector
    .getByRole("button", { name: "Done", exact: true })
    .click();
  await expect(mobileInspector).toHaveCount(0);
  await editNode("Private reply");
  await expect(
    mobileInspector.getByLabel("Private reply text", { exact: true }),
  ).toHaveAttribute("data-value", mobileDraft);
  // A short viewport checks that the scroll region shrinks while both actions stay reachable.
  await page.setViewportSize({ width: 390, height: 480 });
  await expect(mobileInspector).toHaveCSS("height", "480px");
  await expect(
    mobileInspector.getByRole("button", { name: "Done", exact: true }),
  ).toBeInViewport();
  await mobileInspector
    .getByLabel("Private reply text", { exact: true })
    .fill("Recover this unsaved draft after navigation.");
  await page.keyboard.press("Escape");
  await expect(mobileInspector).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit Private reply", exact: true }),
  ).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    "Node editor overflows the narrow screen",
  );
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
  for (const width of [320, 390, 760]) {
    await page.setViewportSize({ width, height: 844 });
    const toolbar = page.locator(".editor-header-actions");
    const preview = await toolbar
      .getByRole("button", { name: "Preview", exact: true })
      .boundingBox();
    const undo = await toolbar
      .getByRole("button", { name: "Undo", exact: true })
      .boundingBox();
    const redo = await toolbar
      .getByRole("button", { name: "Redo", exact: true })
      .boundingBox();
    const save = await toolbar
      .getByRole("button", { name: "Save draft", exact: true })
      .boundingBox();
    const publish = await toolbar
      .getByRole("button", { name: /^(Publish|Update)/ })
      .boundingBox();
    assert.equal(preview.y, undo.y);
    assert.equal(undo.y, redo.y);
    assert.equal(save.y, publish.y);
    assert.equal(save.height, publish.height);
    for (const bounds of [preview, undo, redo, save, publish]) {
      assert.ok(bounds.height >= 44);
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
    }
  }
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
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
  await backend.seed("contacts", [
    {
      id: "contact-ui",
      workspace: "owner",
      platform: "instagram",
      account_id: "ui-fixture",
      author_id: "person-ui",
      name: "UI fixture contact",
      subscription: "unknown",
      created: now,
      updated: now,
    },
  ]);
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
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(
    page
      .locator(".workspace-account-settings")
      .getByText("UI fixture account", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Account settings", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Connect in a new workspace", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Disable account", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Disable account", exact: true })
    .click();
  await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
  assert.equal(
    JSON.parse(JSON.stringify((await backend.rows("automations"))[0].data))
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
  await expect(
    modal.getByRole("combobox", { name: /Account|Template channel/ }),
  ).toHaveCount(0);
  await expect(
    modal.getByText("UI fixture account", { exact: true }),
  ).toBeVisible();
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
  assert.equal((await backend.rows("template_installations")).length, 1);
  assert.equal((await backend.rows("jobs")).length, 0);
  // Full-history filtering reaches records older than the previous latest-100 limit.
  const history = Array.from({ length: 105 }, (_, i) => ({
    id: `ui-history-${i}`,
    workspace: "owner",
    data: {
      automationId: moved.id,
      automationName: i === 0 ? "Old searchable outcome" : "History fixture",
      platform: "instagram",
      accountId: "ui-fixture",
      channelId: channel.id,
      username: "fixture",
      comment: "LINK",
      action: "dm",
      text: "Saved fixture",
    },
    status: "review",
    attempts: 0,
    due: Date.now() + 86400000,
    created: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    error: "Isolated review fixture",
    automationId: moved.id,
    channelId: channel.id,
  }));
  await backend.seed("jobs", history.slice(0, 100));
  await backend.seed("jobs", history.slice(100));
  await page
    .getByRole("link", { name: "Delivery activity", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search this page", exact: true })
    .fill("Old searchable");
  const outcomeFilter = page.getByRole("combobox", {
    name: "Delivery outcome",
    exact: true,
  });
  await outcomeFilter.click();
  await page.getByRole("option", { name: "Needs review", exact: true }).click();
  assert.equal(
    await outcomeFilter.evaluate((element) =>
      new FormData(element.closest("form")).get("status"),
    ),
    "review",
    "Shared dropdowns submit the original domain value",
  );
  await outcomeFilter.click();
  await page.getByRole("option", { name: "All outcomes", exact: true }).click();
  await page
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Old searchable outcome", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/search=Old/);
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await modal
    .getByLabel("Review evidence (exclude credentials)")
    .fill("Isolated fixture: no real provider request occurred.");
  await modal
    .getByRole("button", { name: "Record verified outcome", exact: true })
    .click();
  await expect(page.locator("tbody .status.cancelled").first()).toBeVisible();
  assert.equal(
    (await backend.record("jobs", "ui-history-0")).status,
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
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  // Facebook workspaces also inherit their account without any channel picker.
  const registered = await page.request.post(`${origin}/api/session`, {
    data: { mode: "register", workspace: "facebook-ui", password },
  });
  assert.equal(registered.status(), 200);
  const facebookWorkspace = (await backend.rows("workspaces")).find(
    (workspace) => workspace.slug === "facebook-ui",
  );
  assert.ok(facebookWorkspace);
  const facebookChannel = {
    ...channel,
    id: "facebook:777",
    platform: "facebook",
    accountId: "777",
    pageId: "777",
    name: "Facebook workspace fixture",
  };
  await backend.seed("channels", [
    {
      id: facebookChannel.id,
      workspace: facebookWorkspace.id,
      pageId: "777",
      data: facebookChannel,
      token: "unusable-fixture-token",
    },
  ]);
  await page.goto(`${origin}/automation/new`);
  await expect(
    page.getByRole("combobox", { name: "Channel", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Connected account", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".automation-node.trigger")).toContainText(
    "Click to add a Trigger.",
  );
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .fill("Facebook automatic binding");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page).toHaveURL(/\/automation\/[0-9a-f-]{36}$/);
  const facebookDraft = (await backend.rows("automations")).find(
    (row) => row.workspace === facebookWorkspace.id,
  ).data;
  assert.equal(facebookDraft.channelId, facebookChannel.id);
  assert.equal(facebookDraft.platform, "facebook");
  // Use real browser touch events, including an unreleased hold, rather than
  // mouse emulation: selecting must never open the full-screen editor.
  const touchContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    storageState: await context.storageState(),
    serviceWorkers: "block",
  });
  await touchContext.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== origin) return route.abort();
    return route.continue();
  });
  const touchPage = await touchContext.newPage();
  touchPage.on("pageerror", (error) => pageErrors.push(error.message));
  await touchPage.goto(page.url());
  const touchNode = touchPage.locator(
    '.react-flow__node[data-id="private-reply"]',
  );
  await expect(touchNode).toBeVisible();
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  await expect(touchPage.locator(".node-actions")).toHaveCount(0);
  await touchNode.locator(".node-card").tap();
  const touchActions = touchPage.getByRole("group", {
    name: "Private reply actions",
    exact: true,
  });
  await expect(touchActions).toBeVisible();
  await expect(
    touchActions.getByRole("button", {
      name: "Edit Private reply",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    touchActions.getByRole("button", {
      name: "Delete Private reply",
      exact: true,
    }),
  ).toBeDisabled();
  assert.equal(
    (await touchActions.innerText()).trim(),
    "",
    "Node actions should have icons without visible text",
  );
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  const touchSession = await touchContext.newCDPSession(touchPage);
  const bounds = await touchNode.locator(".node-card").boundingBox();
  const start = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  const originalPosition = await touchNode.evaluate(
    (element) => element.style.transform,
  );
  await touchSession.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ ...start, id: 1 }],
  });
  await touchPage.waitForTimeout(400);
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  for (let i = 1; i <= 5; i++) {
    await touchSession.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: start.x - i * 8, y: start.y - i * 10, id: 1 }],
    });
  }
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  await touchSession.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(() => touchNode.evaluate((element) => element.style.transform))
    .not.toBe(originalPosition);
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  await touchNode.locator(".node-card").tap();
  await expect(touchActions).toBeVisible();
  if (process.env.UI_ARTIFACT_DIR)
    await touchPage.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "touch-node-actions.png"),
    });
  await touchActions
    .getByRole("button", { name: "Edit Private reply", exact: true })
    .tap();
  const touchInspector = touchPage.getByRole("dialog", {
    name: "Selected node settings",
    exact: true,
  });
  await expect(touchInspector).toBeVisible();
  await touchInspector.getByRole("button", { name: "Done", exact: true }).tap();
  await touchPage
    .getByRole("button", { name: "Save draft", exact: true })
    .tap();
  await expect(touchPage.getByText("Saved.", { exact: true })).toBeVisible();
  const movedTouchDraft = (await backend.rows("automations")).find(
    (row) => row.data.id === facebookDraft.id,
  ).data;
  assert.notEqual(movedTouchDraft.graph.positions["private-reply"].x, 510);
  await touchPage.reload();
  await expect(touchPage.locator(".node-inspector")).toHaveCount(0);
  await expect(touchNode).toHaveCSS(
    "transform",
    new RegExp(String(movedTouchDraft.graph.positions["private-reply"].x)),
  );
  await touchSession.detach();
  await touchContext.close();
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Build two independent Facebook button branches and verify the same saved
  // definition drives canvas outputs, rich blocks, variable insertion and preview.
  await page.goto(`${origin}/automation/${facebookDraft.id}`);
  await editNode("Private reply");
  const privateText = page.getByLabel("Private reply text", { exact: true });
  await privateText.fill("Hello ");
  await privateText.press("End");
  await page
    .getByRole("button", {
      name: "Insert variable into Private reply text",
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Search variables", exact: true })
    .fill("First Name");
  await page
    .locator(".variable-options")
    .getByRole("button", { name: /First Name/ })
    .click();
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{first_name}}",
  );
  await expect(privateText.locator(".variable-chip")).toHaveText("First Name");
  await expect(privateText.locator(".variable-chip")).toHaveAttribute(
    "contenteditable",
    "false",
  );
  const canvasVariable = page.locator(
    '.react-flow__node[data-id="private-reply"] .node-message .variable-chip',
  );
  await expect(canvasVariable).toHaveText("First Name");
  await expect(canvasVariable).toHaveCSS(
    "background-color",
    "rgb(255, 138, 0)",
  );
  await expect(canvasVariable).toHaveCSS("color", "rgb(255, 255, 255)");
  await privateText.press("End");
  await privateText.press("Backspace");
  await expect(privateText).toHaveAttribute("data-value", "Hello ");
  await expect(privateText.locator(".variable-chip")).toHaveCount(0);
  await privateText.press("Control+z");
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{first_name}}",
  );
  await privateText.press("End");
  await privateText.pressSequentially("!");
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{first_name}}!",
  );
  // Inserting at an existing caret keeps both surrounding text and tokens.
  await privateText.evaluate((element) => {
    const range = document.createRange();
    range.setStart(element.firstChild, 6);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page
    .getByRole("button", {
      name: "Insert variable into Private reply text",
      exact: true,
    })
    .click();
  await page
    .locator(".variable-options")
    .getByRole("button", { name: /^Email/ })
    .click();
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{email}}{{first_name}}!",
  );
  await expect(privateText.locator(".variable-chip")).toHaveCount(2);
  await privateText.press("Control+z");
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{first_name}}!",
  );
  // Pasted rich HTML never becomes executable content. Arabic direction and
  // newlines coexist with isolated, LTR variable labels.
  await privateText.press("Control+a");
  const pastedMessage = "Hi {{email}}\nإزيك {{first_name}} ❤️";
  await privateText.evaluate((element, text) => {
    const clipboard = new DataTransfer();
    clipboard.setData("text/plain", text);
    clipboard.setData(
      "text/html",
      '<img src=x onerror="window.chipPasteError=true">',
    );
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboard,
      }),
    );
  }, pastedMessage);
  await expect(privateText).toHaveAttribute("data-value", pastedMessage);
  await expect(privateText.locator("img")).toHaveCount(0);
  await expect(privateText.locator(".variable-chip")).toHaveText([
    "Email",
    "First Name",
  ]);
  await privateText.press("Control+a");
  const copied = await privateText.evaluate((element) => {
    const clipboard = new DataTransfer();
    element.dispatchEvent(
      new ClipboardEvent("copy", {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboard,
      }),
    );
    return clipboard.getData("text/plain");
  });
  assert.equal(copied, pastedMessage);
  await privateText.fill("Hello ");
  await privateText.press("End");
  await privateText.pressSequentially("{{first_name}}");
  await expect(privateText.locator(".variable-chip")).toHaveText("First Name");
  await expect(privateText).toHaveAttribute(
    "data-value",
    "Hello {{first_name}}",
  );
  if (process.env.UI_ARTIFACT_DIR) {
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "variable-chips-desktop.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(privateText.locator(".variable-chip")).toBeVisible();
    await expect(privateText).toHaveText("Hello First Name");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "variable-chips-mobile.png"),
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
  }

  await page.getByRole("button", { name: /^Add Button/ }).click();
  await page
    .getByRole("textbox", { name: "Button 1 label", exact: true })
    .fill("Products");
  await page
    .getByRole("dialog", { name: "Create Button", exact: true })
    .getByRole("button", { name: /^Messenger/ })
    .click();
  await renameMessage("Products message");
  await page
    .getByLabel("Message text", { exact: true })
    .fill("Browse our products.");
  await page
    .locator(".content-type-picker")
    .getByRole("button", { name: /^Image/ })
    .click();
  await page
    .getByLabel("image URL", { exact: true })
    .fill("https://example.com/products.png");
  await page.getByLabel("Display name", { exact: true }).fill("Products image");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await editNode("Private reply");
  await page.getByRole("button", { name: /^Add Button/ }).click();
  await page
    .getByRole("textbox", { name: "Button 2 label", exact: true })
    .fill("Help");
  await page
    .getByRole("dialog", { name: "Create Button", exact: true })
    .getByRole("button", { name: /^Messenger/ })
    .click();
  await renameMessage("Help message");
  await page
    .getByLabel("Message text", { exact: true })
    .fill("How can we help?");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await editNode("Private reply");
  const messagePreview = page.locator(
    ".message-content-preview.has-message-text",
  );
  const buttonRows = messagePreview.locator(".message-choice-row");
  const buttonTitles = messagePreview.locator(".message-choice-title");
  await expect(buttonTitles).toHaveText(["Products", "Help"]);
  assert.deepEqual(
    await messagePreview.evaluate((element) =>
      Array.from(element.children).map((child) => child.className),
    ),
    [
      "variable-field message-text-bubble",
      "message-button-rows",
      "add-message-button",
    ],
  );
  // Click-to-move, pointer dragging, and keyboard reordering all preserve IDs.
  await buttonRows.nth(1).hover();
  await page.getByRole("button", { name: "Reorder Help", exact: true }).click();
  await page.getByRole("button", { name: "Move Help up", exact: true }).click();
  await expect(buttonTitles).toHaveText(["Help", "Products"]);
  await buttonRows.nth(1).hover();
  const grip = await page
    .getByRole("button", { name: "Reorder Products", exact: true })
    .boundingBox();
  const firstRow = await buttonRows.nth(0).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, firstRow.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(buttonTitles).toHaveText(["Products", "Help"]);
  await page
    .getByRole("button", { name: "Reorder Products", exact: true })
    .focus();
  await page.keyboard.press("ArrowDown");
  await expect(buttonTitles).toHaveText(["Help", "Products"]);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "message-buttons-desktop.png"),
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Reorder Products", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reorder Products", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Move Products up", exact: true })
    .click();
  await expect(buttonTitles).toHaveText(["Products", "Help"]);
  await page
    .getByRole("button", { name: "Reorder Products", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Move Products down", exact: true })
    .click();
  await expect(buttonTitles).toHaveText(["Help", "Products"]);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "message-buttons-mobile.png"),
    });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const richSaveResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/rpc/saveDraft" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  const savedRich = await richSaveResponse;
  assert.equal(savedRich.status(), 200, await savedRich.text());
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const richDraft = (await backend.rows("automations")).find(
    (row) => row.data.id === facebookDraft.id,
  ).data;
  assert.equal(richDraft.messageNodes.length, 3);
  assert.equal(richDraft.messageNodes[1].blocks[1].type, "image");
  assert.equal(
    richDraft.graph.edges.filter((edge) => edge.source === "private-reply")
      .length,
    2,
  );
  const rootOutputs = page.locator(
    '.react-flow__node[data-id="private-reply"] .node-output',
  );
  await expect(rootOutputs).toHaveCount(2);
  await expect(rootOutputs.nth(0)).toContainText("Help");
  await expect(rootOutputs.nth(1)).toContainText("Products");
  assert.deepEqual(
    richDraft.messageNodes[0].blocks[0].buttons.map((button) => button.title),
    ["Help", "Products"],
  );
  for (const button of richDraft.messageNodes[0].blocks[0].buttons) {
    const edge = richDraft.graph.edges.find(
      (edge) =>
        edge.source === "private-reply" && edge.sourceHandle === button.id,
    );
    assert.equal(
      richDraft.messageNodes.find((node) => node.id === edge.target).name,
      `${button.title} message`,
    );
  }
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await previewPanel.getByRole("tab", { name: "Test", exact: true }).click();
  await previewPanel
    .getByLabel("Sample first name (optional)", { exact: true })
    .fill("Jules");
  await previewPanel.getByRole("tab", { name: "Preview", exact: true }).click();
  await expect(previewPanel.locator(".message-bubble").first()).toHaveText(
    "Hello Jules",
  );
  await previewPanel.getByRole("button", { name: "Help", exact: true }).click();
  await expect(previewPanel.locator(".message-bubble").last()).toHaveText(
    "How can we help?",
  );
  await previewPanel
    .getByRole("button", { name: "Restart preview", exact: true })
    .click();
  await previewPanel
    .getByRole("button", { name: "Products", exact: true })
    .click();
  await expect(previewPanel.locator(".message-bubble").last()).toHaveText(
    "Browse our products.",
  );
  await expect(previewPanel.locator("img.preview-chat-image")).toHaveAttribute(
    "src",
    "https://example.com/products.png",
  );
  await expect(previewPanel.locator(".preview-outgoing-bubble")).toHaveText(
    "Products",
  );
  const previewBounds = await previewPanel.boundingBox();
  const canvasBounds = await page.locator(".flow-workspace").boundingBox();
  assert.ok(
    canvasBounds.width > 0 &&
      canvasBounds.x + canvasBounds.width <= previewBounds.x + 1,
  );
  await expect(modal).toHaveCount(0);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "docked-automation-preview.png"),
    });
  for (const width of [320, 390, 760]) {
    await page.setViewportSize({ width, height: 844 });
    const phone = await previewPanel.locator(".preview-phone").boundingBox();
    assert.ok(phone.x >= 0 && phone.x + phone.width <= width);
    await expect(previewPanel.locator(".preview-phone")).toBeInViewport({
      ratio: 1,
    });
    await previewPanel
      .getByRole("button", { name: "Restart preview", exact: true })
      .click();
    await previewPanel
      .getByRole("button", { name: "Help", exact: true })
      .click();
    await expect(previewPanel.locator(".message-bubble").last()).toHaveText(
      "How can we help?",
    );
    if (width === 390 && process.env.UI_ARTIFACT_DIR)
      await page.screenshot({
        path: join(
          process.env.UI_ARTIFACT_DIR,
          "mobile-automation-preview.png",
        ),
      });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press("Escape");
  await expect(previewPanel).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Preview", exact: true }),
  ).toBeFocused();
  // Desktop actions are hover-only for pointer users, even on a selected node.
  const productNodeId = richDraft.messageNodes[1].id;
  const productNode = page.locator(
    `.react-flow__node[data-id="${productNodeId}"]`,
  );
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await productNode.locator(".node-card").hover();
  const productActions = page.getByRole("group", {
    name: "Products message actions",
    exact: true,
  });
  await expect(productActions).toBeVisible();
  await expect(
    productActions.getByRole("button", {
      name: "Duplicate Products message",
      exact: true,
    }),
  ).toBeEnabled();
  await expect(
    productActions.getByRole("button", {
      name: "Edit Products message",
      exact: true,
    }),
  ).toHaveCount(0);
  await productNode.locator(".node-card").click();
  await expect(page.locator(".inspector-node-title")).toHaveText(
    "Products message",
  );
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .hover();
  await expect(productActions).toHaveCount(0);
  await productNode.locator(".node-card").hover();
  await productActions
    .getByRole("button", { name: "Duplicate Products message", exact: true })
    .click();
  await expect(page.locator(".inspector-node-title")).toHaveText(
    "Products message (copy)",
  );
  await expect(
    page.getByLabel("Message text", { exact: true }),
  ).toHaveAttribute("data-value", "Browse our products.");
  await expect(page.getByLabel("image URL", { exact: true })).toHaveValue(
    "https://example.com/products.png",
  );
  const copySaveResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/rpc/saveDraft" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  const savedCopy = await copySaveResponse;
  assert.equal(savedCopy.status(), 200, await savedCopy.text());
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const duplicatedDraft = (await backend.rows("automations")).find(
    (row) => row.data.id === facebookDraft.id,
  ).data;
  assert.equal(duplicatedDraft.messageNodes.length, 4);
  const duplicate = duplicatedDraft.messageNodes.at(-1);
  assert.notEqual(duplicate.id, productNodeId);
  assert.notEqual(
    duplicate.blocks[0].id,
    richDraft.messageNodes[1].blocks[0].id,
  );
  assert.equal(
    duplicatedDraft.graph.edges.some((edge) => edge.target === duplicate.id),
    false,
  );
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  const copyNode = page.locator(`.react-flow__node[data-id="${duplicate.id}"]`);
  await copyNode.locator(".node-card").hover();
  await page
    .getByRole("button", {
      name: "Delete Products message (copy)",
      exact: true,
    })
    .click();
  await expect(copyNode).toHaveCount(0);
  await editNode("Private reply");
  await renameMessage("Welcome message");
  await expect(
    page.locator(
      '.react-flow__node[data-id="private-reply"] .node-type strong',
    ),
  ).toContainText("Welcome message");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Rename message", exact: true })
    .click();
  await page.getByLabel("Message name", { exact: true }).fill("Cancelled name");
  await page.getByLabel("Message name", { exact: true }).press("Escape");
  await expect(page.locator(".inspector-node-title")).toHaveText(
    "Welcome message",
  );
  await expect(page.locator(".node-inspector")).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const nameSave = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/rpc/saveDraft" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  assert.equal((await nameSave).status(), 200);
  await page.reload();
  await page
    .locator('.react-flow__node[data-id="private-reply"] .node-card')
    .click();
  await expect(page.locator(".inspector-node-title")).toHaveText(
    "Welcome message",
  );
  await expect(
    page.locator(
      ".message-content-preview.has-message-text .message-choice-title",
    ),
  ).toHaveText(["Help", "Products"]);
  // Autosave keeps later edits made while an earlier request is still in flight.
  let releaseAutosave;
  const heldAutosave = new Promise((resolve) => {
    releaseAutosave = resolve;
  });
  const delaySave = async (route) => {
    if (
      route.request().method() === "POST" &&
      draftRequest(route.request()).dm === "Autosave first {{first_name}}"
    ) {
      await heldAutosave;
    }
    await route.fallback();
  };
  await page.route("**/api/rpc/saveDraft", delaySave);
  const firstAutoRequest = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/rpc/saveDraft" &&
      draftRequest(request).dm === "Autosave first {{first_name}}",
  );
  await page
    .getByLabel("Private reply text", { exact: true })
    .fill("Autosave first {{first_name}}");
  await firstAutoRequest;
  await expect(page.locator(".save-state")).toHaveText("Saving…");
  await page
    .getByLabel("Private reply text", { exact: true })
    .fill("Autosave latest {{first_name}} ");
  releaseAutosave();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const autoSaved = (await backend.rows("automations")).find(
    (row) => row.data.id === facebookDraft.id,
  ).data;
  assert.equal(autoSaved.dm, "Autosave latest {{first_name}}");
  await expect(
    page.getByLabel("Private reply text", { exact: true }),
  ).toHaveAttribute("data-value", "Autosave latest {{first_name}} ");
  await page.getByLabel("Private reply text", { exact: true }).press("End");
  await page
    .getByLabel("Private reply text", { exact: true })
    .pressSequentially("next");
  await expect(
    page.getByLabel("Private reply text", { exact: true }),
  ).toHaveAttribute("data-value", "Autosave latest {{first_name}} next");
  await expect(page.locator(".save-state")).toHaveText("Saved");

  await page.unroute("**/api/rpc/saveDraft", delaySave);
  // Failed saves retain editable local content and expose a manual retry.
  const failSave = async (route) => {
    if (route.request().method() === "POST")
      return route.fulfill({
        status: 503,
        json: { error: "Temporary save failure" },
      });
    await route.fallback();
  };
  await page.route("**/api/rpc/saveDraft", failSave);
  await page
    .getByLabel("Private reply text", { exact: true })
    .fill("Retry retained draft {{first_name}}");
  await expect(page.locator(".save-state")).toHaveText("Couldn't save");
  await expect(
    page.getByLabel("Private reply text", { exact: true }),
  ).toHaveAttribute("data-value", "Retry retained draft {{first_name}}");
  await page.unroute("**/api/rpc/saveDraft", failSave);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await page
    .locator('.react-flow__node[data-id="private-reply"] .node-card')
    .click();
  await expect(
    page.getByLabel("Private reply text", { exact: true }),
  ).toHaveAttribute("data-value", "Retry retained draft {{first_name}}");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const originalId = facebookDraft.id;
  await toolbarAction("Duplicate");
  await expect(page).not.toHaveURL(new RegExp(`/automation/${originalId}$`));
  const copiedAutomation = (await backend.rows("automations")).find(
    (row) => row.data.id === new URL(page.url()).pathname.split("/").at(-1),
  ).data;
  assert.notEqual(copiedAutomation.id, originalId);
  assert.equal(copiedAutomation.status, "draft");
  assert.equal(copiedAutomation.published, undefined);
  assert.deepEqual(
    copiedAutomation.messageNodes,
    (await backend.rows("automations")).find(
      (row) => row.data.id === originalId,
    ).data.messageNodes,
  );
  await toolbarAction("Delete");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(
    (await backend.rows("automations")).find(
      (row) => row.data.id === copiedAutomation.id,
    ).data.deletedAt,
    undefined,
  );
  await toolbarAction("Delete");
  await page
    .getByRole("button", { name: "Delete automation", exact: true })
    .click();
  await expect(page).toHaveURL(/\/automation$/);
  const trashed = (await backend.rows("automations")).find(
    (row) => row.data.id === copiedAutomation.id,
  ).data;
  assert.equal(trashed.status, "paused");
  assert.ok(trashed.deletedAt);
  // Reference-theme fixture: no provider requests or live activation.
  const themeId = randomUUID();
  const themeText =
    "🌐{{first_name}} إزيك يا\nدلوقتي تقدر تنضم لعيلة عطور وتكون من أول\nالناس اللي يوصلهم:\n\n💥 العروض الحصرية\n🌟 المنتجات الجديدة قبل أي حد\n🎁 مفاجآت وخصومات مخصوص ليك\n\nكل اللي عليك إنك تضغط على Get Updates\nاللي تحت وتبقى واحد مننا في عالم عطور ✨";
  const themeSource = (await backend.rows("automations")).find(
    (row) => row.data.id === originalId,
  );
  const theme = {
    ...themeSource.data,
    id: themeId,
    name: "Reference node theme",
    status: "draft",
    published: undefined,
    publishedAt: undefined,
    publishedRevisionId: undefined,
    messageNodes: [
      {
        id: "private-reply",
        name: "Welcome",
        blocks: [{ id: "welcome", type: "text", text: "Welcome", buttons: [] }],
        quickReplies: [],
      },
      {
        id: "reference-message",
        name: "Send Message",
        blocks: [
          {
            id: "reference-text",
            type: "text",
            text: themeText,
            buttons: [
              {
                id: "reference-button",
                title: "New Button #1",
                action: "node",
                url: "",
              },
            ],
          },
          {
            id: "reference-subscription",
            type: "messenger_list",
            title: "Subscribe to our updates",
            imageUrl: "https://example.com/widget.png",
            timezone: "UTC",
          },
        ],
        quickReplies: [],
      },
      {
        id: "reference-followup",
        name: "Follow-up",
        blocks: [
          { id: "follow-up", type: "text", text: "Thank you", buttons: [] },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {
        "comment-trigger": { x: 30, y: 160 },
        "private-reply": { x: 410, y: 160 },
        "reference-message": { x: 810, y: 60 },
        "reference-followup": { x: 1220, y: 200 },
      },
      edges: [
        { id: "entry", source: "comment-trigger", target: "private-reply" },
        {
          id: "welcome-next",
          source: "private-reply",
          sourceHandle: "response",
          target: "reference-message",
        },
        ...["reference-button", "optin", "next"].map((handle) => ({
          id: `reference:${handle}`,
          source: "reference-message",
          sourceHandle: handle,
          target: "reference-followup",
        })),
      ],
    },
  };
  await backend.seed("automations", [
    { id: themeId, workspace: themeSource.workspace, data: theme },
  ]);
  await page.goto(`${origin}/automation/${themeId}`);
  await page
    .getByRole("button", { name: "Close node settings", exact: true })
    .click();
  const referenceNode = page.locator(
    '.react-flow__node[data-id="reference-message"]',
  );
  await expect(referenceNode.locator(".node-heading small")).toHaveText(
    "Facebook",
  );
  await expect(referenceNode.locator(".node-heading strong")).toHaveText(
    "Send Message",
  );
  await expect(referenceNode.locator(".automation-node")).toHaveCSS(
    "width",
    "326px",
  );
  await expect(referenceNode.locator(".automation-node")).toHaveCSS(
    "border-radius",
    "20px",
  );
  await expect(referenceNode.locator(".canvas-text-block")).toHaveCSS(
    "background-color",
    "rgb(245, 245, 245)",
  );
  await expect(referenceNode.locator(".node-message")).toContainText(
    "Get Updates",
  );
  await expect(referenceNode.locator(".variable-chip")).toHaveCSS(
    "background-color",
    "rgb(255, 138, 0)",
  );
  await expect(referenceNode.locator(".canvas-subscription")).toContainText(
    "Subscribe to our updates",
  );
  await expect(referenceNode.locator(".node-state-dot")).toHaveCount(0);
  await expect(referenceNode.locator(".react-flow__handle.source")).toHaveCount(
    3,
  );
  const endDot = referenceNode.locator(
    '.react-flow__handle[data-handleid="next"]',
  );
  await endDot.click();
  const nextPicker = page.getByRole("dialog", {
    name: "Choose next step",
    exact: true,
  });
  await expect(nextPicker).toBeVisible();
  for (const name of [
    "Messenger",
    "AI Step",
    "Actions",
    "Condition",
    "Randomizer",
    "Smart Delay",
    "Start Automation",
  ])
    await expect(
      nextPicker.getByRole("button", { name, exact: true }),
    ).toBeVisible();
  await nextPicker.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.deepEqual(
    (await backend.rows("automations")).find((row) => row.data.id === themeId)
      .data.graph,
    theme.graph,
  );
  await endDot.focus();
  await page.keyboard.press("Enter");
  await expect(nextPicker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(endDot).toBeFocused();
  await expect(nextPicker).toHaveCount(0);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "reference-canvas-nodes-desktop.png",
      ),
    });
  await endDot.click();
  await nextPicker.locator("summary").click();
  await nextPicker
    .getByRole("combobox", { name: "Connect existing message", exact: true })
    .click();
  await page
    .locator('[role="option"][data-value="reference-followup"]')
    .click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const sourceDot = await referenceNode
    .locator('.react-flow__handle[data-handleid="reference-button"]')
    .boundingBox();
  const flowBounds = await page.locator(".react-flow").boundingBox();
  const drop = {
    x: flowBounds.x + 100,
    y: flowBounds.y + flowBounds.height - 160,
  };
  const expectedPosition = await page
    .locator(".react-flow__viewport")
    .evaluate((element, point) => {
      const matrix = new DOMMatrix(getComputedStyle(element).transform);
      const bounds = document
        .querySelector(".react-flow")
        .getBoundingClientRect();
      return {
        x: Math.round((point.x - bounds.x - matrix.e) / matrix.a / 16) * 16,
        y: Math.round((point.y - bounds.y - matrix.f) / matrix.d / 16) * 16,
      };
    }, drop);
  await page.mouse.move(
    sourceDot.x + sourceDot.width / 2,
    sourceDot.y + sourceDot.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 20 });
  await page.mouse.up();
  await expect(nextPicker).toBeVisible();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "reference-next-step-selector.png",
      ),
    });
  await nextPicker
    .getByRole("button", { name: "Messenger", exact: true })
    .click();
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const connectedTheme = (await backend.rows("automations")).find(
    (row) => row.data.id === themeId,
  ).data;
  const addedNode = connectedTheme.messageNodes.at(-1);
  assert.equal(
    connectedTheme.graph.edges.find(
      (edge) =>
        edge.source === "reference-message" &&
        edge.sourceHandle === "reference-button",
    ).target,
    addedNode.id,
  );
  assert.deepEqual(
    connectedTheme.graph.positions[addedNode.id],
    expectedPosition,
  );
  assert.equal(
    connectedTheme.graph.edges.find((edge) => edge.sourceHandle === "optin")
      .target,
    "reference-followup",
  );
  await expect(
    page.locator(
      `.react-flow__node[data-id="${addedNode.id}"] .automation-node`,
    ),
  ).toHaveCSS("border-radius", "20px");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await referenceNode
    .locator('.react-flow__handle[data-handleid="optin"]')
    .click();
  await expect(nextPicker).toBeVisible();
  const pickerBounds = await nextPicker.boundingBox();
  assert.ok(pickerBounds.x >= 0 && pickerBounds.x + pickerBounds.width <= 390);
  await nextPicker.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".node-inspector")).toHaveCount(0);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "reference-canvas-nodes-mobile.png",
      ),
    });
  await page.reload();
  await expect(
    page.locator(`.react-flow__node[data-id="${addedNode.id}"]`),
  ).toHaveCount(1);
  // The inline delete action removes only the chosen connection and supports Undo.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  const branchEdgeId = connectedTheme.graph.edges.find(
    (edge) =>
      edge.source === "reference-message" &&
      edge.sourceHandle === "reference-button",
  ).id;
  const branchEdge = page.locator(
    `.react-flow__edge[data-id="${branchEdgeId}"]`,
  );
  const branchDelete = page.locator(
    `.connection-delete-toolbar[data-edge-id="${branchEdgeId}"]`,
  );
  const branchPoint = await connectionPoint(branchEdge);
  await page.mouse.move(branchPoint.x, branchPoint.y);
  await branchDelete
    .getByRole("button", { name: /^Delete connection/ })
    .click();
  await expect(branchEdge).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const removedConnection = (await backend.rows("automations")).find(
    (row) => row.data.id === themeId,
  ).data;
  assert.equal(
    removedConnection.graph.edges.some((edge) => edge.id === branchEdgeId),
    false,
  );
  assert.equal(
    removedConnection.graph.edges.filter(
      (edge) => edge.sourceHandle === "optin",
    ).length,
    1,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(branchEdge).toHaveCount(1);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  const mobileEdgePoint = await connectionPoint(branchEdge);
  await page.mouse.click(mobileEdgePoint.x, mobileEdgePoint.y);
  const mobileDelete = branchDelete.getByRole("button", {
    name: /^Delete connection/,
  });
  await expect(mobileDelete).toBeVisible();
  const deleteBounds = await mobileDelete.boundingBox();
  assert.ok(deleteBounds.width >= 44 && deleteBounds.height >= 44);
  assert.ok(
    Math.abs(deleteBounds.x + deleteBounds.width / 2 - mobileEdgePoint.x) <= 2,
  );
  assert.ok(
    Math.abs(deleteBounds.y + deleteBounds.height + 24 - mobileEdgePoint.y) <=
      2,
  );

  await expect(page.locator(".connection-tools")).toHaveCount(0);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "connection-delete-mobile.png"),
    });
  await mobileDelete.click();
  await expect(branchEdge).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(branchEdge).toHaveCount(1);
  // Reference composer interactions use an isolated draft and never publish.
  const composerId = randomUUID();
  const composerFixture = {
    ...theme,
    id: composerId,
    name: "Composer reference interactions",
    platform: "instagram",
    channelId: channel.id,
    messageNodes: [
      {
        id: "private-reply",
        name: "Welcome",
        blocks: [
          {
            id: "intro",
            type: "text",
            text: "Welcome",
            buttons: [
              { id: "continue", title: "Continue", action: "node", url: "" },
            ],
          },
        ],
        quickReplies: [],
      },
      {
        id: "composer-message",
        name: "Compose message",
        blocks: [
          {
            id: "composer-text",
            type: "text",
            text: "Keep this text",
            buttons: [
              { id: "learn", title: "Learn more", action: "node", url: "" },
            ],
          },
        ],
        quickReplies: [],
      },
      {
        id: "composer-target",
        name: "Existing reply",
        blocks: [
          { id: "answer", type: "text", text: "Your answer", buttons: [] },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {},
      edges: [
        { id: "entry", source: "comment-trigger", target: "private-reply" },
        {
          id: "continue-branch",
          source: "private-reply",
          sourceHandle: "continue",
          target: "composer-message",
        },
        {
          id: "learn-branch",
          source: "composer-message",
          sourceHandle: "learn",
          target: "composer-target",
        },
      ],
    },
  };
  await backend.seed("automations", [
    { id: composerId, workspace: themeSource.workspace, data: composerFixture },
  ]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/automation/${composerId}`);
  const openComposer = async () => {
    const node = page.locator(
      '.react-flow__node[data-id="composer-message"] .node-card',
    );
    await node.locator(".node-heading").click();
    if (page.viewportSize().width <= 760)
      await page
        .getByRole("button", { name: "Edit Compose message", exact: true })
        .click();
  };
  await openComposer();
  const quickAdd = page.getByRole("button", { name: /^Add quick reply/ });
  await expect(quickAdd).toHaveCount(0);
  await expect(page.locator(".add-message-button").first()).toHaveCSS(
    "border-bottom-color",
    "rgb(211, 211, 211)",
  );
  await page
    .getByRole("button", { name: "Edit button Learn more", exact: true })
    .click();
  const actionDialog = page.getByRole("dialog", {
    name: "Edit Button",
    exact: true,
  });
  await expect(actionDialog).toBeVisible();
  await expect(actionDialog.getByRole("combobox")).toHaveCount(0);
  await expect(
    actionDialog.getByRole("textbox", { name: "Button 1 label" }),
  ).toBeFocused();
  await actionDialog
    .getByRole("button", { name: "Open website", exact: false })
    .click();
  await actionDialog
    .getByRole("textbox", { name: "Website URL for Learn more", exact: true })
    .fill("https://example.com/learn");
  await actionDialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page
    .getByRole("button", { name: "Edit button Learn more", exact: true })
    .click();
  await actionDialog
    .getByRole("button", { name: "Choose a different action", exact: true })
    .click();
  await actionDialog.locator("summary").click();
  await actionDialog
    .getByRole("button", { name: "Existing reply", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Edit button Learn more", exact: true }),
  ).toBeFocused();
  const firstBlock = page.locator(".content-block-editor").first();
  await firstBlock.hover();
  await firstBlock
    .getByRole("button", { name: "Duplicate text block 1", exact: true })
    .click();
  await expect(page.locator(".content-block-editor")).toHaveCount(2);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const duplicated = (await backend.rows("automations")).find(
    (row) => row.data.id === composerId,
  ).data;
  const copiedBlock = duplicated.messageNodes[1].blocks[1];
  assert.notEqual(copiedBlock.id, "composer-text");
  assert.notEqual(copiedBlock.buttons[0].id, "learn");
  assert.equal(
    duplicated.graph.edges.find(
      (edge) => edge.sourceHandle === copiedBlock.buttons[0].id,
    ).target,
    "composer-target",
  );
  const secondBlock = page.locator(".content-block-editor").nth(1);
  await secondBlock.hover();
  await secondBlock
    .getByRole("button", { name: "Move text block 2", exact: true })
    .click();
  await secondBlock
    .getByRole("button", { name: "Move up", exact: true })
    .click();
  await expect(
    page.locator(".content-block-editor").first().locator("[data-button-id]"),
  ).toHaveAttribute("data-button-id", copiedBlock.buttons[0].id);
  await firstBlock.hover();
  await firstBlock
    .getByRole("button", { name: "Remove text block 1", exact: true })
    .click();
  await expect(page.locator(".content-block-editor")).toHaveCount(1);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const removedCopy = (await backend.rows("automations")).find(
    (row) => row.data.id === composerId,
  ).data;
  assert.equal(
    removedCopy.graph.edges.some(
      (edge) => edge.sourceHandle === copiedBlock.buttons[0].id,
    ),
    false,
  );
  assert.equal(
    removedCopy.graph.edges.find((edge) => edge.sourceHandle === "learn")
      .target,
    "composer-target",
  );
  await page
    .locator(".content-type-picker")
    .getByRole("button", { name: /^Image/ })
    .click();
  await expect(page.locator(".content-block-editor")).toHaveCount(2);
  await expect(
    page.getByLabel("Message text", { exact: true }),
  ).toHaveAttribute("data-value", "Keep this text");
  await page
    .getByLabel("image URL", { exact: true })
    .fill("https://example.com/added.png");
  await expect(quickAdd).toHaveCount(0);
  await page
    .locator(".content-type-picker")
    .getByRole("button", { name: /^Text/ })
    .click();
  await expect(page.locator(".content-block-editor")).toHaveCount(3);
  await expect(quickAdd).toBeEnabled();
  await quickAdd.click();
  const quickDialog = page.getByRole("dialog", {
    name: "Create Quick Reply",
    exact: true,
  });
  await quickDialog
    .getByRole("textbox", { name: "Quick reply 1 label", exact: true })
    .fill("Help me");
  await quickDialog.locator("summary").click();
  await quickDialog
    .getByRole("button", { name: "Existing reply", exact: true })
    .click();
  await quickDialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page
      .locator(".content-block-editor")
      .last()
      .getByRole("button", { name: /^Add Button/ }),
  ).toBeDisabled();
  await expect(
    page.locator(".quick-replies-editor .message-choice-title"),
  ).toHaveText("Help me");
  await expect(
    page.locator(".quick-replies-editor .add-message-button"),
  ).toHaveCSS("border-radius", "22px");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "reference-composer-desktop.png"),
    });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await openComposer();
  await page
    .getByRole("button", { name: "Edit quick reply Help me", exact: true })
    .click();
  const mobileQuickDialog = page.getByRole("dialog", {
    name: "Edit Quick Reply",
    exact: true,
  });
  await expect(mobileQuickDialog).toBeVisible();
  const mobileQuickBounds = await mobileQuickDialog.boundingBox();
  assert.ok(
    mobileQuickBounds.x >= 0 &&
      mobileQuickBounds.x + mobileQuickBounds.width <= 390,
  );
  await mobileQuickDialog
    .getByRole("textbox", { name: "Quick reply 1 label", exact: true })
    .fill("Get help");
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "reference-composer-mobile-popup.png",
      ),
    });
  await mobileQuickDialog
    .getByRole("button", { name: "Done", exact: true })
    .click();
  await expect(page.locator(".node-inspector")).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(
    page.locator(
      '.react-flow__node[data-id="composer-message"] .canvas-quick-replies',
    ),
  ).toHaveText("Get help");
  // Deleting the final block is a durable draft edit, including attached quick replies.
  await openComposer();
  await page
    .getByRole("button", { name: "text block 3 actions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove text block 3", exact: true })
    .click();
  await expect(page.locator(".quick-replies-editor")).toHaveCount(0);
  await page
    .getByRole("button", { name: "image block 2 actions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove image block 2", exact: true })
    .click();
  await page
    .getByRole("button", { name: "text block 1 actions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove text block 1", exact: true })
    .click();
  await expect(page.locator(".message-composer-empty")).toHaveText(
    "Use the buttons below to add text and pictures.",
  );
  await expect(
    page
      .locator(".content-type-picker")
      .getByRole("button", { name: /^Image/ }),
  ).toBeEnabled();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const emptyFollowup = (await backend.rows("automations")).find(
    (row) => row.data.id === composerId,
  ).data;
  assert.deepEqual(emptyFollowup.messageNodes[1].blocks, []);
  assert.deepEqual(emptyFollowup.messageNodes[1].quickReplies, []);
  assert.equal(
    emptyFollowup.graph.edges.some(
      (edge) => edge.source === "composer-message",
    ),
    false,
  );
  await page.reload();
  await expect(
    page.locator(
      '.react-flow__node[data-id="composer-message"] .canvas-empty-message',
    ),
  ).toHaveText("Add content");
  await openComposer();
  await expect(page.locator(".message-composer-empty")).toBeVisible();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "empty-message-mobile.png"),
    });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  // Private replies omit the palette and refill through a compact add action.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await page
    .locator('.react-flow__node[data-id="private-reply"] .node-card')
    .click();
  await page.locator(".content-block-editor").hover();
  await page
    .getByRole("button", { name: "Remove text block 1", exact: true })
    .click();
  await expect(page.locator(".message-composer-empty")).toBeVisible();
  await expect(page.locator(".content-palette")).toHaveCount(0);
  await expect(page.locator(".message-composer .branch-target")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add content", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await page
    .locator('.react-flow__node[data-id="private-reply"] .node-card')
    .click();
  await expect(page.locator(".message-composer-empty")).toBeVisible();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "empty-message-desktop.png"),
    });
  await page.getByRole("button", { name: "Add content", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Add content", exact: true })
    .getByRole("button", { name: /^Image/ })
    .click();
  await expect(page.locator(".media-block-fields")).toBeVisible();
  await expect(
    page.locator(".media-block-fields .field-label").first(),
  ).toHaveCSS("margin-top", "0px");
  await expect(
    page.getByRole("button", { name: /^Add quick reply/ }),
  ).toHaveCount(0);
  const mediaSpacing = await page
    .locator(".media-block-fields")
    .evaluate((element) => {
      const hint = element.querySelector(".field-hint").getBoundingClientRect();
      const name = element
        .querySelectorAll(".field-label")[1]
        .getBoundingClientRect();
      return name.top - hint.bottom;
    });
  assert.ok(mediaSpacing >= 10 && mediaSpacing <= 16);
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "image-block-spacing-desktop.png",
      ),
    });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await page
    .locator('.react-flow__node[data-id="private-reply"] .node-card')
    .click();
  await page.getByRole("button", { name: "Edit Welcome", exact: true }).click();
  await expect(page.locator(".media-block-fields")).toBeVisible();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "image-block-spacing-mobile.png"),
    });
  await page
    .getByLabel("image URL", { exact: true })
    .fill("https://example.com/refilled.png");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  assert.equal(
    (await backend.rows("automations")).find(
      (row) => row.data.id === composerId,
    ).data.messageNodes[0].blocks[0].type,
    "image",
  );
  await expect(page.locator(".content-palette")).toHaveCount(0);
  await expect(page.locator(".message-composer .branch-target")).toHaveCount(0);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await openComposer();
  await expect(page.locator(".content-palette")).toBeVisible();
  await expect(page.locator(".message-composer .branch-target")).toBeVisible();
  await page
    .locator(".content-type-picker")
    .getByRole("button", { name: /^Text/ })
    .click();
  const growingText = page.getByLabel("Message text", { exact: true });
  const shortHeight = (await growingText.boundingBox()).height;
  assert.ok(shortHeight <= 64, `Short message editor height: ${shortHeight}`);
  await growingText.fill(
    Array.from(
      { length: 12 },
      (_, n) => `Line ${n + 1}: this message grows with its content.`,
    ).join("\n"),
  );
  await expect
    .poll(async () => (await growingText.boundingBox()).height)
    .toBeGreaterThan(shortHeight * 2);
  await growingText.fill("A short message.");
  await expect
    .poll(async () => (await growingText.boundingBox()).height)
    .toBeLessThanOrEqual(64);
  await page
    .locator(".content-type-picker")
    .getByRole("button", { name: /^Delay/ })
    .click();
  await expect(
    page.getByLabel("Delay in seconds", { exact: true }),
  ).toHaveCount(0);
  const delayTrigger = page.getByRole("button", {
    name: "Edit delay: 3 seconds",
    exact: true,
  });
  assert.ok((await delayTrigger.boundingBox()).height <= 76);
  await delayTrigger.click();
  const delayDialog = page.getByRole("dialog", { name: "Delay", exact: true });
  const delaySeconds = delayDialog.getByLabel("Delay in seconds", {
    exact: true,
  });
  await expect(delaySeconds).toBeFocused();
  await delaySeconds.fill("9");
  await delayDialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit delay: 9 seconds", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page
    .getByRole("button", { name: "Edit delay: 9 seconds", exact: true })
    .click();
  await delaySeconds.fill("0");
  await expect(delaySeconds).toHaveAttribute("aria-invalid", "true");
  await expect(
    delayDialog.getByRole("button", { name: "Done", exact: true }),
  ).toBeDisabled();
  assert.equal(
    (await backend.rows("automations"))
      .find((row) => row.data.id === composerId)
      .data.messageNodes[1].blocks.find((block) => block.type === "delay")
      .seconds,
    9,
  );
  await delaySeconds.fill("4");
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "compact-delay-popup-desktop.png",
      ),
    });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Edit delay: 4 seconds", exact: true }),
  ).toBeFocused();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "compact-message-blocks-desktop.png",
      ),
    });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Fit flow to screen", exact: true })
    .click();
  await openComposer();
  await page
    .getByRole("button", { name: "Edit delay: 4 seconds", exact: true })
    .click();
  const mobileDelayBounds = await delayDialog.boundingBox();
  assert.ok(
    mobileDelayBounds.x >= 0 &&
      mobileDelayBounds.x + mobileDelayBounds.width <= 390,
  );
  await delaySeconds.fill("6");
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "compact-delay-popup-mobile.png"),
    });
  await delayDialog.getByRole("button", { name: "Done", exact: true }).click();
  const mobileBlockActions = page.getByRole("button", {
    name: "delay block 2 actions",
    exact: true,
  });
  await mobileBlockActions.click();
  const mobileDuplicateBlock = page.getByRole("button", {
    name: "Duplicate delay block 2",
    exact: true,
  });
  await expect(mobileDuplicateBlock).toBeVisible();
  assert.ok((await mobileDuplicateBlock.boundingBox()).height >= 44);
  await mobileBlockActions.click();
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(
        process.env.UI_ARTIFACT_DIR,
        "compact-message-blocks-mobile.png",
      ),
    });
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(
    page.locator('.react-flow__node[data-id="composer-message"] .canvas-delay'),
  ).toContainText("Wait 6 seconds");
  // The phone simulator executes locally, including input validation, delays,
  // quick replies and automatic Next Step continuation.
  const simulationId = randomUUID();
  const simulation = {
    ...themeSource.data,
    id: simulationId,
    name: "Interactive preview fixture",
    status: "draft",
    publicReply: "",
    replyVariants: [],
    published: undefined,
    publishedAt: undefined,
    publishedRevisionId: undefined,
    messageNodes: [
      {
        id: "private-reply",
        name: "Welcome",
        blocks: [
          {
            id: "hello",
            type: "text",
            text: "Choose your path",
            buttons: [
              { id: "start", title: "Start", action: "node", url: "" },
              {
                id: "website",
                title: "Visit website",
                action: "url",
                url: "https://example.com",
              },
            ],
          },
        ],
        quickReplies: [],
      },
      {
        id: "collect",
        name: "Collect email",
        blocks: [
          {
            id: "email",
            type: "collection",
            field: "email",
            prompt: "What is your email?",
            retry: "Please enter a valid email.",
          },
        ],
        quickReplies: [],
      },
      {
        id: "waiting",
        name: "Delayed reply",
        blocks: [
          { id: "before", type: "text", text: "Email: {{email}}", buttons: [] },
          { id: "pause", type: "delay", seconds: 1 },
          {
            id: "after",
            type: "text",
            text: "Your result is ready.",
            buttons: [],
          },
          { id: "another", type: "text", text: "One more thing.", buttons: [] },
        ],
        quickReplies: [
          { id: "finish", title: "Finish", action: "node", url: "" },
        ],
      },
      {
        id: "result",
        name: "Result",
        blocks: [
          {
            id: "result-text",
            type: "text",
            text: "Selected: {{last_text_input}}",
            buttons: [],
          },
        ],
        quickReplies: [],
      },
      {
        id: "end",
        name: "End",
        blocks: [
          { id: "end-text", type: "text", text: "All done!", buttons: [] },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {},
      edges: [
        { id: "entry", source: "comment-trigger", target: "private-reply" },
        {
          id: "start-output",
          source: "private-reply",
          sourceHandle: "start",
          target: "collect",
        },
        {
          id: "response-output",
          source: "private-reply",
          sourceHandle: "response",
          target: "collect",
        },
        {
          id: "collected",
          source: "collect",
          sourceHandle: "next",
          target: "waiting",
        },
        {
          id: "finished",
          source: "waiting",
          sourceHandle: "finish",
          target: "result",
        },
        {
          id: "automatic",
          source: "result",
          sourceHandle: "next",
          target: "end",
        },
      ],
    },
  };
  await backend.seed("automations", [
    { workspace: themeSource.workspace, id: simulationId, data: simulation },
  ]);
  const previewRecordsBefore = await Promise.all(
    ["jobs", "contacts", "runs"].map(async (table) => [
      table,
      (await backend.rows(table)).length,
    ]),
  );
  await page.goto(`${origin}/automation/${simulationId}`);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const website = previewPanel.getByRole("link", { name: "Visit website" });
  await expect(website).toHaveAttribute("href", "https://example.com");
  await website.evaluate((element) =>
    element.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    }),
  );
  await website.click();
  await expect(
    previewPanel.getByText(/Website links do not open/),
  ).toBeVisible();
  await expect(previewPanel.locator(".preview-message-group")).toHaveCount(1);
  const firstReplyStarted = Date.now();
  await previewPanel
    .getByRole("button", { name: "Start", exact: true })
    .click();
  await expect(previewPanel.locator(".preview-outgoing-bubble")).toHaveText(
    "Start",
  );
  await expect(
    previewPanel.getByRole("status", { name: /is typing$/ }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("What is your email?", { exact: true }),
  ).toHaveCount(0);
  const emailAnswer = previewPanel.getByRole("textbox", {
    name: "Preview answer for email",
  });
  await emailAnswer.fill("invalid");
  assert.ok(
    Date.now() - firstReplyStarted >= 600,
    "Button output should arrive after a short typing pause",
  );
  await previewPanel
    .getByRole("button", { name: "Send preview message" })
    .click();
  await expect(
    previewPanel.getByText("Please enter a valid email.", { exact: true }),
  ).toBeVisible();
  await emailAnswer.fill("jules@example.com");
  await previewPanel
    .getByRole("button", { name: "Send preview message" })
    .click();
  await expect(
    previewPanel.getByText("Email: jules@example.com", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("Your result is ready.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    previewPanel.getByText("Your result is ready.", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("One more thing.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    previewPanel.getByRole("status", { name: /is typing$/ }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("One more thing.", { exact: true }),
  ).toBeVisible();
  await previewPanel
    .getByRole("button", { name: "Finish", exact: true })
    .click();
  await expect(
    previewPanel.getByText("Selected: Finish", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("All done!", { exact: true }),
  ).toBeVisible();
  await expect(previewPanel.locator(".preview-outgoing-bubble")).toHaveText([
    "Start",
    "jules@example.com",
    "Finish",
  ]);
  await expect(
    previewPanel.getByRole("button", { name: "Start", exact: true }),
  ).toBeDisabled();
  await previewPanel
    .getByRole("button", { name: "Restart preview", exact: true })
    .click();
  await expect(previewPanel.locator(".preview-message-group")).toHaveCount(1);
  await previewPanel
    .getByRole("textbox", { name: "Preview message", exact: true })
    .fill("Hello");
  await previewPanel
    .getByRole("button", { name: "Send preview message" })
    .click();
  await emailAnswer.fill("second@example.com");
  await previewPanel
    .getByRole("button", { name: "Send preview message" })
    .click();
  await previewPanel.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(
    previewPanel.getByText("Your result is ready.", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("Email: second@example.com", { exact: true }),
  ).toBeVisible();
  // Closing while a delay is pending must cancel the timer and restart cleanly.
  await previewPanel
    .getByRole("button", { name: "Restart preview", exact: true })
    .click();
  await previewPanel
    .getByRole("button", { name: "Start", exact: true })
    .click();
  await emailAnswer.fill("cancel@example.com");
  await previewPanel
    .getByRole("button", { name: "Send preview message" })
    .click();
  await previewPanel
    .getByRole("button", { name: "Close preview", exact: true })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(previewPanel.locator(".preview-message-group")).toHaveCount(1);
  await expect(
    previewPanel.getByRole("status", { name: /is typing$/ }),
  ).toBeVisible();
  await previewPanel
    .getByRole("button", { name: "Restart preview", exact: true })
    .click();
  await expect(
    previewPanel.getByText("Choose your path", { exact: true }),
  ).toHaveCount(0);
  await expect(
    previewPanel.getByText("Choose your path", { exact: true }),
  ).toBeVisible();
  await expect(previewPanel.locator(".preview-message-group")).toHaveCount(1);
  await expect(
    previewPanel.getByText("Email: cancel@example.com", { exact: true }),
  ).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await previewPanel
    .getByRole("button", { name: "Start", exact: true })
    .click();
  await expect(
    previewPanel.getByText("What is your email?", { exact: true }),
  ).toBeVisible();
  assert.equal(
    await previewPanel
      .locator(".preview-content-block")
      .last()
      .evaluate((element) => getComputedStyle(element).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const previewRecordsAfter = await Promise.all(
    ["jobs", "contacts", "runs"].map(async (table) => [
      table,
      (await backend.rows(table)).length,
    ]),
  );
  assert.deepEqual(
    previewRecordsAfter,
    previewRecordsBefore,
    "Interactive previews never create runtime records",
  );
  await page.keyboard.press("Escape");
  await verifyControlSteps({
    page,
    backend,
    origin,
    theme,
    workspace: themeSource.workspace,
  });
  assert.deepEqual(pageErrors, [], "Browser runtime errors");
  await context.close();
  console.log(
    "UI smoke passed: default node canvas, drag/layout persistence, add/remove response nodes, keyboard edge deletion, handle reconnection, publication validation, live/draft separation, preview isolation, recovery/history, contacts/settings, responsive fit and keyboard dialogs, catalog installation, full-history URL filtering and evidence-based review resolution.",
  );
} catch (error) {
  try {
    const current = browser?.contexts()[0]?.pages()[0];
    if (current)
      console.error(
        "UI smoke diagnostics:",
        JSON.stringify({
          url: current.url(),
          warnings: await current.locator(".flow-warning").allTextContents(),
          edges: await current
            .locator(".react-flow__edge")
            .evaluateAll((edges) =>
              edges.map((edge) => edge.getAttribute("data-id")),
            ),
          saves: automationTrace.slice(-12),
          errors: await current.locator(".error-inline").allTextContents(),
        }),
      );
  } catch {}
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
