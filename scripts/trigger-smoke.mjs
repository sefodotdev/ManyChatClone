import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { testBackend } from "./test-backend.mjs";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { PNG } from "pngjs";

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
  page.on("dialog", (dialog) => dialog.accept());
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
  const picker = page.getByRole("dialog", { name: "New Trigger", exact: true });
  const overview = page.locator(".trigger-overview");
  const triggerNode = page.locator(
    '.react-flow__node[data-id="comment-trigger"]',
  );
  const seedFlowId = randomUUID();
  const seedFlow = {
    id: seedFlowId,
    name: "Sequence target",
    platform: "instagram",
    channelId: channel.id,
    postId: "",
    trigger: "any",
    keywords: [],
    publicReply: "",
    dm: "Welcome",
    link: "",
    status: "active",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await backend.seed("automations", [
    {
      id: seedFlowId,
      workspace: "owner",
      data: {
        ...seedFlow,
        published: seedFlow,
        publishedRevisionId: "fixture-revision",
      },
    },
  ]);
  const tagResponse = await page.request.post(`${origin}/api/tags`, {
    data: { name: "Trigger tag" },
  });
  assert.equal(tagResponse.status(), 200);
  const sequenceResponse = await page.request.post(`${origin}/api/sequences`, {
    data: {
      name: "Welcome series",
      enabled: true,
      steps: [{ automationId: seedFlowId, delaySeconds: 3600 }],
    },
  });
  assert.equal(sequenceResponse.status(), 200);
  const openOverview = async () => {
    if (
      page.url().endsWith("/automation/new") &&
      (await page
        .getByRole("button", { name: "Discard local edits", exact: true })
        .isVisible())
    )
      await page
        .getByRole("button", { name: "Discard local edits", exact: true })
        .click();
    if (await page.locator(".node-inspector").isVisible())
      await page
        .getByRole("button", { name: "Close node settings", exact: true })
        .click();
    await triggerNode.locator(".node-type").click();
    if (page.viewportSize().width <= 760)
      await page
        .getByRole("button", { name: "Edit Comment trigger", exact: true })
        .click();
    await expect(overview).toBeVisible();
  };
  const openPicker = async (contact = false) => {
    await overview
      .getByRole("button", { name: "+ New Trigger", exact: true })
      .click();
    await expect(picker).toBeVisible();
    if (contact) {
      await picker
        .getByRole("combobox", { name: "Trigger category", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Contact Events", exact: true })
        .click();
      await expect(picker.locator(".trigger-choice")).toHaveCount(8);
    } else await expect(picker.locator(".trigger-choice")).toHaveCount(6);
    await expect(picker.locator(".trigger-choice:disabled")).toHaveCount(0);
    await expect(picker.getByText("Coming soon", { exact: true })).toHaveCount(
      0,
    );
  };
  const choose = async (title, contact = false) => {
    await openPicker(contact);
    await picker
      .locator(".trigger-choice")
      .filter({ has: page.getByText(title, { exact: true }) })
      .click();
    await expect(picker).not.toBeVisible();
  };
  const back = async () => {
    await page
      .getByRole("button", { name: "All triggers", exact: true })
      .click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
  };
  const contacts = [
    ["New contact created", "contact-created"],
    ["Custom field value is changed", "custom-field"],
    ["System field value is changed", "system-field"],
    ["Tag is applied to a contact", "tag-applied"],
    ["Tag is removed from a contact", "tag-removed"],
    ["Contact subscribed to a sequence", "sequence-subscribed"],
    ["Contact unsubscribed from a sequence", "sequence-unsubscribed"],
    ["Date/Time occurred", "date-time"],
  ];
  await page.goto(`${origin}/automation/new`);
  await expect(triggerNode).toContainText("Click to add a Trigger.");
  await choose("User comments on your Post or Reel");
  await expect(
    page.getByRole("combobox", { name: "Comment matching", exact: true }),
  ).toBeVisible();
  await back();
  for (const [title, type] of [
    ["User replies to your Story", "instagram-story"],
    ["User sends a message", "instagram-message"],
    ["User clicks an Instagram Ad", "instagram-ad"],
    ["User comments on your Live", "instagram-live"],
    ["User clicks a referral link", "instagram-referral"],
    ...contacts,
  ]) {
    await choose(title, !type.startsWith("instagram-"));
    if (type === "custom-field")
      await page
        .getByRole("textbox", { name: "Custom field key", exact: true })
        .fill("score");
    if (type === "system-field") {
      await page
        .getByRole("combobox", { name: "System field", exact: true })
        .click();
      await page.getByRole("option", { name: "email", exact: true }).click();
    }
    if (type.startsWith("tag-")) {
      await page.getByRole("combobox", { name: "Tag", exact: true }).click();
      await page
        .getByRole("option", { name: "Trigger tag", exact: true })
        .click();
    }
    if (type.startsWith("sequence-")) {
      await page
        .getByRole("combobox", { name: "Sequence", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Welcome series", exact: true })
        .click();
    }
    if (type === "date-time") {
      await page
        .getByLabel("Date and time", { exact: true })
        .fill(new Date(Date.now() + 3600000).toISOString().slice(0, 16));
      await page
        .getByRole("textbox", { name: "Timezone", exact: true })
        .fill("UTC");
    }
    if (type === "instagram-message") {
      await page
        .getByRole("combobox", { name: "Message matching", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Included words or phrases", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: /Trigger keywords/ })
        .fill("help, price");
    }
    if (type === "instagram-referral")
      await expect(
        page.getByRole("textbox", { name: "Referral link", exact: true }),
      ).toHaveValue(/^https:\/\/ig\.me\/m\/fixture\?ref=mc_/);
    if (type === "instagram-referral") {
      await page
        .getByRole("textbox", { name: "Custom Ref parameter", exact: true })
        .fill("campaign_2026");
      await page
        .getByRole("textbox", {
          name: "Save Payload to a Custom User Field",
          exact: true,
        })
        .fill("referral_source");
      await expect(
        page.getByRole("link", { name: "Open referral link", exact: true }),
      ).toHaveAttribute("href", "https://ig.me/m/fixture?ref=campaign_2026");
    }
    if (type === "instagram-ad")
      await expect(page.locator(".trigger-ad-guide ol li")).toHaveCount(4);
    await back();
  }
  await expect(overview.locator(".trigger-configured-card")).toHaveCount(14);
  const flowId = new URL(page.url()).pathname.split("/").at(-1);
  await page.reload();
  await expect(overview.locator(".trigger-configured-card")).toHaveCount(14);
  const saved = (await backend.record("automations", flowId)).data;
  assert.equal(saved.entryTriggers.length, 14);
  assert.deepEqual(
    saved.entryTriggers.find((t) => t.type === "instagram-message").keywords,
    ["help", "price"],
  );
  await choose("New contact created", true);
  await back();
  await expect(overview.locator(".trigger-configured-card")).toHaveCount(14);
  // Removing comment entries switches the root to the complete window editor.
  await overview
    .getByRole("button", { name: "Remove comment trigger", exact: true })
    .click();
  await overview
    .getByRole("button", { name: "Remove Live Comments trigger", exact: true })
    .click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await overview.locator(".trigger-next-main").click();
  await expect(page.locator(".message-delivery-mode")).toContainText(
    "within 24 hour window",
  );
  await expect(page.locator(".content-palette")).toBeVisible();
  await expect(
    page.locator(".content-palette").getByRole("button", { name: /^Text/ }),
  ).toBeEnabled();
  await page
    .locator(".content-palette")
    .getByRole("button", { name: /^Text/ })
    .click();
  const messages = page.locator('.variable-text-editor[role="textbox"]');
  await expect(messages).toHaveCount(2);
  await messages.nth(1).fill("Second entry block");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const root = (await backend.record("automations", flowId)).data
    .messageNodes[0];
  assert.equal(root.sendMode, "within_window");
  assert.equal(root.blocks.length, 2);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("comment-studio:") && key.endsWith(":new"))
          sessionStorage.removeItem(key);
    });
    await page.goto(`${origin}/automation/new`);
    await openOverview();
    await openPicker(true);
    await picker
      .getByText("Date/Time occurred", { exact: true })
      .scrollIntoViewIfNeeded();
    assert.ok(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press("Tab");
    assert.ok(
      await page.evaluate(
        () => !!document.activeElement?.closest("dialog.modal"),
      ),
    );
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const contactId = randomUUID();
  await backend.seed("contacts", [
    {
      id: contactId,
      workspace: "owner",
      platform: "instagram",
      account_id: "ui-fixture",
      author_id: "contact",
      name: "Contact settings fixture",
      subscription: "unknown",
      fields: {},
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
    },
  ]);
  await page.goto(`${origin}/contacts/${contactId}`);
  const detail = page.getByRole("dialog", {
    name: "Contact settings fixture",
    exact: true,
  });
  await detail
    .getByRole("button", { name: "Edit contact fields", exact: true })
    .click();
  await detail
    .getByRole("textbox", { name: "Field key", exact: true })
    .fill("appointment_at");
  await detail
    .getByRole("textbox", { name: "Field value", exact: true })
    .fill("2027-01-01T12:00");
  await detail.getByRole("button", { name: "Save field", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await backend.record("contacts", contactId)).custom_fields
          ?.appointment_at,
    )
    .toBe("2027-01-01T12:00");
  await detail
    .getByRole("button", { name: "Edit contact fields", exact: true })
    .click();
  await detail
    .getByRole("combobox", { name: "Field type", exact: true })
    .click();
  await page.getByRole("option", { name: "System field", exact: true }).click();
  await detail
    .getByRole("combobox", { name: "Field key", exact: true })
    .click();
  await page.getByRole("option", { name: "email", exact: true }).click();
  await detail
    .getByRole("textbox", { name: "Field value", exact: true })
    .fill("fixture@example.com");
  await detail.getByRole("button", { name: "Save field", exact: true }).click();
  await expect
    .poll(
      async () => (await backend.record("contacts", contactId)).fields?.email,
    )
    .toBe("fixture@example.com");
  await detail
    .getByRole("button", { name: "Subscribe to Welcome series", exact: true })
    .click();
  await expect(
    detail.getByRole("button", {
      name: "Unsubscribe from Welcome series",
      exact: true,
    }),
  ).toBeVisible();
  await detail
    .getByRole("button", {
      name: "Unsubscribe from Welcome series",
      exact: true,
    })
    .click();
  await expect(
    detail.getByRole("button", {
      name: "Subscribe to Welcome series",
      exact: true,
    }),
  ).toBeVisible();
  assert.equal(
    (await backend.record("contacts", contactId)).subscription,
    "unknown",
  );
  await detail
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Manage sequences", exact: true })
    .click();
  const manager = page.getByRole("dialog", {
    name: "Manage sequences",
    exact: true,
  });
  await manager
    .getByRole("textbox", { name: "Sequence name", exact: true })
    .fill("Created in UI");
  await manager
    .getByRole("combobox", { name: "Step 1 automation", exact: true })
    .click();
  await page
    .getByRole("option", { name: "Sequence target", exact: true })
    .click();
  await manager
    .getByRole("spinbutton", { name: "Step 1 delay (seconds)", exact: true })
    .fill("3600");
  await manager
    .getByRole("button", { name: "Save sequence", exact: true })
    .click();
  await expect(
    manager.getByText("Created in UI", { exact: true }),
  ).toBeVisible();
  await manager
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  const registered = await page.request.post(`${origin}/api/session`, {
    data: { mode: "register", workspace: "facebook-triggers", password },
  });
  assert.equal(registered.status(), 200);
  const ws = (await backend.rows("workspaces")).find(
    (row) => row.slug === "facebook-triggers",
  );
  await backend.seed("channels", [
    {
      id: "facebook:777",
      workspace: ws.id,
      pageId: "777",
      data: {
        ...channel,
        id: "facebook:777",
        platform: "facebook",
        accountId: "777",
        pageId: "777",
        name: "Facebook trigger fixture",
      },
      token: "unusable-token",
    },
  ]);
  await page.goto(`${origin}/automation/new`);
  for (const title of [
    "User clicks a Facebook Ad",
    "User comments on your Post",
    "User sends a message",
    "User clicks a referral link",
    "User scans a QR code",
    "User messages from your Facebook Shop",
  ]) {
    await choose(title);
    if (title === "User scans a QR code") {
      await expect(
        page.getByRole("img", {
          name: "QR code for this Messenger referral link",
          exact: true,
        }),
      ).toHaveAttribute("src", /^data:image\/png;base64,/);
      await expect(
        page.getByRole("link", { name: "Download Code Image", exact: true }),
      ).toHaveAttribute("download", "messenger-trigger.png");
      await page
        .getByRole("button", { name: "Rename trigger", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "Trigger name", exact: true })
        .fill("Welcome QR");
      await page
        .getByRole("textbox", { name: "Trigger name", exact: true })
        .press("Enter");
      await page
        .getByRole("spinbutton", {
          name: "Image size (100–2000px)",
          exact: true,
        })
        .fill("400");
      await page
        .getByLabel("Foreground Color", { exact: true })
        .fill("#123456");
      await page
        .getByLabel("Background Color", { exact: true })
        .fill("#fff6e8");
      const logo = new PNG({ width: 32, height: 32 });
      for (let i = 0; i < logo.data.length; i += 4) {
        logo.data[i] = 230;
        logo.data[i + 1] = 50;
        logo.data[i + 2] = 70;
        logo.data[i + 3] = 255;
      }
      await page.locator('input[type="file"]').setInputFiles({
        name: "logo.png",
        mimeType: "image/png",
        buffer: PNG.sync.write(logo),
      });
      await expect(
        page.getByRole("img", { name: "QR logo", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("switch", {
          name: "Remove Background Behind Logo",
          exact: true,
        })
        .check();
      await page.getByRole("button", { name: "Activate", exact: true }).click();
      await expect(page.locator(".save-state")).toHaveText("Saved");
      const qrRecord = (
        await backend.record(
          "automations",
          new URL(page.url()).pathname.split("/").at(-1),
        )
      ).data.entryTriggers.find((t) => t.type === "facebook-qr");
      assert.equal(qrRecord.name, "Welcome QR");
      assert.equal(qrRecord.enabled, true);
      const qrImage = page.getByRole("img", {
        name: "QR code for this Messenger referral link",
        exact: true,
      });
      await expect(qrImage).toHaveAttribute("width", "400");
      await expect
        .poll(async () => {
          const src = await qrImage.getAttribute("src");
          if (!src) return null;
          const decoded = PNG.sync.read(
            Buffer.from(src.split(",")[1], "base64"),
          );
          if (decoded.width !== 400) return null;
          assert.deepEqual([...decoded.data.subarray(0, 3)], [255, 246, 232]);
          return jsQR(
            new Uint8ClampedArray(decoded.data),
            decoded.width,
            decoded.height,
          )?.data;
        })
        .toBe(`https://m.me/777?ref=${qrRecord.ref}`);
      assert.equal(qrRecord.qr.size, 400);
      assert.equal(qrRecord.qr.foreground, "#123456");
      assert.equal(qrRecord.qr.removeBackground, true);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await openOverview();
        await overview.getByRole("button", { name: /Welcome QR/ }).click();
        const inspector = page.locator(".node-inspector");
        const measurements = await inspector.evaluate((el) => ({
          width: el.clientWidth,
          scroll: el.scrollWidth,
          overflow: Array.from(el.querySelectorAll("*"))
            .filter(
              (child) =>
                child.getBoundingClientRect().right >
                el.getBoundingClientRect().right + 1,
            )
            .slice(0, 8)
            .map((child) => ({
              tag: child.tagName,
              cls: child.className,
              width: child.getBoundingClientRect().width,
              right: child.getBoundingClientRect().right,
            })),
        }));
        assert.ok(
          measurements.scroll <= measurements.width,
          JSON.stringify(measurements),
        );
        await page
          .getByRole("link", { name: "Download Code Image", exact: true })
          .scrollIntoViewIfNeeded();
        await expect(
          page.getByRole("button", { name: "Done", exact: true }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Done", exact: true }).click();
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await openOverview();
      await overview.getByRole("button", { name: /Welcome QR/ }).click();
    }
    if (title === "User messages from your Facebook Shop") {
      await expect(overview).toBeVisible();
      await expect(
        overview.getByRole("button", {
          name: /User messages from your Facebook Shop/,
        }),
      ).toBeDisabled();
      await expect(page.locator(".save-state")).toHaveText("Saved");
    } else await back();
  }
  await expect(overview.locator(".trigger-configured-card")).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await openOverview();
  await openPicker(true);
  await expect(picker.locator(".trigger-choice")).toHaveCount(8);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  assert.ok(
    (await backend.rows("jobs")).every((job) => job.status !== "sent"),
    "Isolated UI checks never send live messages",
  );
  assert.deepEqual(pageErrors, [], "Browser runtime errors");
  await context.close();
  console.log(
    "Trigger UI passed: all 20 event choices, persistent settings, Instagram/Facebook referral links, downloadable QR, full window-message editor, 320/390px dialogs, custom/system contact fields and sequence management.",
  );
} catch (error) {
  if (process.env.UI_ARTIFACT_DIR) {
    try {
      await browser
        ?.contexts()[0]
        ?.pages()[0]
        ?.screenshot({
          path: join(process.env.UI_ARTIFACT_DIR, "trigger-failure.png"),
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
