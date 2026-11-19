import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { join } from "node:path";
import {
  META_CONNECTION_REVISION,
  requiredMetaPermissions,
  requiredPageSubscriptions,
} from "../lib/meta-connection.ts";

export async function verifyReconnectBanner({
  page,
  backend,
  channel,
  origin,
}) {
  const banner = page.getByRole("status", {
    name: "Workspace connection notice",
    exact: true,
  });
  const reconnect = banner.getByRole("link", {
    name: `Reconnect ${channel.name}`,
    exact: true,
  });
  const save = async (data) => {
    // Replace only this disposable fixture; migration imports intentionally
    // reject overwriting records. No provider requests or real accounts exist.
    const removed = await page.request.delete(
      `${origin}/api/channels?id=${encodeURIComponent(channel.id)}`,
    );
    assert.equal(removed.status(), 200);
    await backend.seed("channels", [
      {
        id: channel.id,
        workspace: "owner",
        pageId: channel.pageId,
        data,
        token: "deliberately-unusable-fixture-token",
      },
    ]);
  };
  await expect(banner).toBeVisible();
  await expect(reconnect).toHaveAttribute(
    "href",
    "/api/meta/connect?platform=instagram",
  );
  if (process.env.UI_ARTIFACT_DIR)
    await page.screenshot({
      path: join(process.env.UI_ARTIFACT_DIR, "reconnect-desktop.png"),
    });
  const position = await banner.boundingBox(),
    header = await page.locator(".app-header.topbar").boundingBox();
  assert.ok(
    position.y + position.height <= header.y + 1,
    "Notice is above the header",
  );
  await banner
    .getByRole("button", {
      name: "Dismiss reconnect notification",
      exact: true,
    })
    .click();
  await expect(banner).toHaveCount(0);
  await page.getByRole("link", { name: "Automation", exact: true }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(banner).toBeVisible();
  const fixture = await page.request.post(`${origin}/api/automations`, {
    data: {
      name: "Reconnect banner layout fixture",
      platform: channel.platform,
      channelId: channel.id,
      postId: "",
      trigger: "any",
      keywords: [],
      publicReply: "",
      dm: "Layout fixture",
      link: "",
      status: "draft",
      entryTriggers: [],
      commentTriggerConfigured: false,
    },
  });
  assert.equal(fixture.status(), 200);
  const layoutId = (await fixture.json()).id;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${origin}/automation/${layoutId}`);
    await expect(page.locator(".editor-header")).toBeVisible();
    await expect(banner).toBeVisible();
    await expect(reconnect).toBeInViewport();
    await expect(
      banner.getByRole("button", {
        name: "Dismiss reconnect notification",
        exact: true,
      }),
    ).toBeInViewport();
    assert.ok(
      await banner.evaluate((el) => el.scrollWidth <= el.clientWidth),
      "Narrow banner has no overflow",
    );
    const rects = await page.evaluate(() => ({
      banner: document
        .querySelector(".reconnect-banner")
        .getBoundingClientRect()
        .toJSON(),
      toolbar: document
        .querySelector(".editor-header")
        .getBoundingClientRect()
        .toJSON(),
      editor: document
        .querySelector(".node-editor")
        .getBoundingClientRect()
        .toJSON(),
      height: window.innerHeight,
    }));
    assert.ok(
      rects.banner.bottom <= rects.toolbar.top + 1,
      "Notice is above editor toolbar",
    );
    assert.ok(
      rects.editor.bottom <= rects.height + 1,
      "Editor fits the remaining viewport",
    );
    if (process.env.UI_ARTIFACT_DIR)
      await page.screenshot({
        path: join(
          process.env.UI_ARTIFACT_DIR,
          `reconnect-mobile-${width}.png`,
        ),
      });
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const preview = page.getByRole("complementary", {
      name: "Automation preview",
      exact: true,
    });
    await expect(preview.locator(".preview-phone")).toBeInViewport({
      ratio: 1,
    });
    await preview
      .getByRole("button", { name: "Close preview", exact: true })
      .click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const updated = {
    ...channel,
    connectedAt: "2026-11-15T01:00:00Z",
    connection: {
      revision: META_CONNECTION_REVISION,
      permissions: requiredMetaPermissions(channel.platform),
    },
    subscription: {
      fields: requiredPageSubscriptions(channel.platform),
      checkedAt: "2026-11-15T01:00:00Z",
    },
  };
  await save(updated);
  await page.goto(origin);
  await expect(banner).toHaveCount(0);
  await save({ ...updated, reauthorizationRequired: true });
  await page.reload();
  await expect(banner).toContainText("restore account access");
  await save(updated);
  await page.reload();
  await expect(banner).toHaveCount(0);
  const trash = await page.request.delete(
    `${origin}/api/automations?id=${encodeURIComponent(layoutId)}`,
  );
  assert.equal(trash.status(), 200);
  const purge = await page.request.delete(
    `${origin}/api/automations?id=${encodeURIComponent(layoutId)}&permanent=true`,
  );
  assert.equal(purge.status(), 200);
  await page.evaluate(
    (id) => sessionStorage.removeItem(`comment-studio:owner:${id}`),
    layoutId,
  );
}
