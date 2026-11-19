import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function verifyFoundations({
  page,
  api,
  goto,
  capture,
  check,
  flow,
  backend,
  report,
}) {
  const target = async (locator) => {
    const box = await locator.boundingBox();
    assert.ok(
      box && box.width >= 44 && box.height >= 44,
      `Touch target ${(await locator.getAttribute("aria-label")) || (await locator.innerText())}: ${JSON.stringify(box)}`,
    );
  };
  for (const banner of [true, false]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await goto("/automation?layout=list");
    await expect(
      page.getByRole("button", { name: "New automation", exact: true }),
    ).toBeVisible();
    if (!banner)
      await page
        .getByRole("button", { name: "Dismiss reconnect notification" })
        .click();
    const toggle = page.getByRole("button", {
      name: "Toggle navigation",
      exact: true,
    });
    await target(toggle);
    await toggle.click();
    const drawer = page.getByRole("dialog", {
      name: "Workspace navigation",
      exact: true,
    });
    const close = drawer.getByRole("button", {
      name: "Close navigation",
      exact: true,
    });
    await expect(close).toBeFocused();
    await target(close);
    const bounds = await close.boundingBox();
    assert.ok(
      bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= 390 &&
        bounds.y + bounds.height <= 844,
    );
    assert.equal(
      await page.locator(".main-shell").evaluate((e) => e.inert),
      true,
    );
    await page.keyboard.press("Shift+Tab");
    assert.ok(await drawer.evaluate((e) => e.contains(document.activeElement)));
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await close.click();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await page
      .locator(".navigation-scrim")
      .click({ position: { x: 380, y: 300 } });
    await expect(toggle).toBeFocused();
    await toggle.click();
    await drawer.getByRole("button", { name: "Help", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Getting started", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await toggle.click();
    await drawer.getByRole("link", { name: "Automation", exact: true }).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    check(
      `Mobile drawer with banner=${banner}: close, Escape, scrim, focus trap/return, nested help, current-route link`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await goto("/automation?layout=list");
  await page
    .getByRole("button", {
      name: "Actions for Reference automation",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("menu", { name: "Automation actions" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("menu", { name: "Automation actions" }),
  ).toHaveCount(0);
  check(
    "Automation menu closes on viewport resize without a DOM-target exception",
  );
  for (const width of [320, 390, 761, 768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await goto("/automation?layout=list");
    await expect(
      page.getByRole("button", { name: "Reference automation", exact: true }),
    ).toBeVisible();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await goto("/settings/general");
    await expect(
      page.getByRole("heading", { name: "General settings", exact: true }),
    ).toBeVisible();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width <= 760) {
      await target(page.locator(".check-field"));
      await target(
        page.getByRole("textbox", { name: "Workspace name", exact: true }),
      );
      await page
        .getByRole("button", { name: "Save settings", exact: true })
        .click();
      await expect(
        page
          .getByRole("status")
          .filter({ hasText: "Workspace settings saved." }),
      ).toBeVisible();
    }
  }
  check(
    "Library and Settings have no document overflow across required320/390/761/768/820/1024/1280 widths; mobile fields, checkbox label, save feedback",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await goto("/contacts?search=Alex");
  await expect(page.getByRole("link", { name: /Alex Fixture/ })).toBeVisible();
  await target(page.getByRole("button", { name: "Search", exact: true }));
  await target(page.getByRole("link", { name: "Clear filters", exact: true }));
  await page
    .getByRole("button", { name: "Create tag", exact: true })
    .last()
    .click();
  const tagDialog = page.getByRole("dialog", {
    name: "Create tag",
    exact: true,
  });
  await target(tagDialog.getByRole("button", { name: "Close dialog" }));
  await capture("targets-tag-mobile", tagDialog);
  await page.keyboard.press("Escape");
  await goto("/");
  await expect(page.locator(".home-channel .status")).toHaveText("Not checked");
  await capture("home-status-mobile", page.locator("body"));
  await goto("/settings/channels");
  await expect(page.locator(".connected-account .status")).toHaveText(
    "Not checked",
  );
  await expect(
    page.getByText("Message sending is paused.", { exact: true }),
  ).toBeVisible();
  await capture("account-status-mobile", page.locator("body"));
  check(
    "Home and Account settings agree for unchecked fixture; sending availability remains independent",
  );
  await goto("/automation/" + flow.id);
  await expect(
    page.getByRole("region", { name: "Comment automation flow" }),
  ).toBeVisible();
  const toggle = page.getByRole("button", {
    name: "Toggle navigation",
    exact: true,
  });
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await page.route("**/api/rpc/saveDraft", (route) => route.abort());
  const failedSave = page.waitForEvent("requestfailed", {
    predicate: (request) =>
      new URL(request.url()).pathname === "/api/rpc/saveDraft",
  });
  await page
    .getByRole("textbox", { name: "Automation name", exact: true })
    .fill("Unsaved reference edits");
  await failedSave;
  await toggle.click();
  let declined = false;
  page.once("dialog", (dialog) => {
    declined = true;
    return dialog.dismiss();
  });
  await page
    .getByRole("dialog", { name: "Workspace navigation", exact: true })
    .getByRole("link", { name: "Contacts", exact: true })
    .click();
  assert.equal(
    declined,
    true,
    "The unsaved-draft confirmation was actually declined",
  );
  assert.ok(page.url().endsWith("/automation/" + flow.id));
  await expect(
    page.getByRole("dialog", { name: "Workspace navigation", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(
    page.getByRole("textbox", { name: "Automation name", exact: true }),
  ).toHaveValue("Unsaved reference edits");
  check(
    "Editor navigation dismissal preserves edits; declined unsaved-draft route confirmation preserves URL and drawer",
  );
  const persisted = await backend.record("automations", flow.id);
  assert.equal(persisted.data.name, "Reference automation");
  await page.unroute("**/api/rpc/saveDraft");
  report.unverified = [
    "Physical iOS/Android input",
    "Live Clerk/Meta authorization and provider readiness",
  ];
}
