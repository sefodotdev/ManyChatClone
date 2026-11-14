import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect } from "@playwright/test";

export async function verifyControlSteps({
  page,
  backend,
  origin,
  theme,
  workspace,
}) {
  const themeSource = { workspace };
  const nextPicker = page.getByRole("dialog", {
    name: "Choose next step",
    exact: true,
  });
  const previewPanel = page.getByRole("complementary", {
    name: "Automation preview",
    exact: true,
  });
  // Every reference picker row creates a real, autosaved step from an output.
  await page.setViewportSize({ width: 1440, height: 1000 });
  const stepFixtureId = randomUUID();
  const stepFixture = {
    ...theme,
    id: stepFixtureId,
    name: "Control step fixture",
    status: "draft",
    published: undefined,
    publicReply: "",
    replyVariants: [],
    steps: [],
    messageNodes: [
      {
        id: "private-reply",
        name: "Entry",
        blocks: [
          {
            id: "entry-text",
            type: "text",
            text: "Reply to start controls",
            buttons: [],
          },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {},
      edges: [
        { id: "trigger", source: "comment-trigger", target: "private-reply" },
      ],
    },
  };
  await backend.seed("automations", [
    { id: stepFixtureId, workspace: themeSource.workspace, data: stepFixture },
  ]);
  await page.goto(`${origin}/automation/${stepFixtureId}`);
  await page
    .getByRole("button", { name: "Close node settings", exact: true })
    .click();
  for (const [type, label] of [
    ["actions", "Actions"],
    ["condition", "Condition"],
    ["randomizer", "Randomizer"],
    ["smart_delay", "Smart Delay"],
    ["start_automation", "Start Automation"],
    ["ai", "AI Step"],
  ]) {
    await page
      .locator(
        '.react-flow__node[data-id="private-reply"] .react-flow__handle[data-handleid="response"]',
      )
      .click();
    await nextPicker.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator(".automation-step-settings")).toBeVisible();
    if (type === "actions") {
      await page
        .getByRole("button", { name: "Add action", exact: true })
        .click();
      await expect(page.getByLabel("Value", { exact: true })).toBeVisible();
    }
    if (type === "condition")
      await expect(
        page.getByRole("combobox", { name: "Contact field", exact: true }),
      ).toBeVisible();
    if (type === "randomizer")
      await expect(page.locator(".assigned-traffic")).toHaveText(
        "Assigned traffic100%",
      );
    if (type === "randomizer") {
      await expect(
        page.locator(".inspector-topbar.control-randomizer"),
      ).toHaveCSS("background-color", "rgb(225, 216, 250)");
      const toggle = page.getByRole("switch", {
        name: "Pick a random path every time",
        exact: true,
      });
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await toggle.click();
      await page
        .getByRole("spinbutton", { name: "A percent", exact: true })
        .fill("40");
      await page
        .getByRole("spinbutton", { name: "B percent", exact: true })
        .fill("60");
      await expect(
        page.getByRole("slider", { name: "A traffic percentage", exact: true }),
      ).toHaveValue("40");
      await expect(
        page
          .locator(".control-randomizer .canvas-random-output")
          .first()
          .locator(".react-flow__handle"),
      ).toHaveCSS("border-color", "rgb(136, 84, 217)");
      await expect(
        page
          .locator(".control-randomizer .canvas-random-output")
          .nth(1)
          .locator(".react-flow__handle"),
      ).toHaveCSS("border-color", "rgb(182, 81, 8)");
      const randomFrame = await page
        .locator(".automation-node.control-randomizer")
        .boundingBox();
      const randomPort = await page
        .locator(".control-randomizer .canvas-random-output")
        .first()
        .locator(".react-flow__handle")
        .boundingBox();
      assert.ok(
        Math.abs(
          randomPort.x +
            randomPort.width / 2 -
            randomFrame.x -
            randomFrame.width,
        ) <= 2,
      );
      await page
        .getByRole("button", { name: "New Variation", exact: true })
        .click();
      await expect(page.locator(".random-branch-block")).toHaveCount(3);
      await page.getByRole("button", { name: "Remove C", exact: true }).click();
      await page
        .getByRole("spinbutton", { name: "A percent", exact: true })
        .fill("40");
      await page
        .getByRole("spinbutton", { name: "B percent", exact: true })
        .fill("60");
      await page
        .locator(".random-branch-block")
        .first()
        .getByRole("button", { name: "Choose Next Step", exact: true })
        .click();
      const branchPicker = page.getByRole("dialog", {
        name: "Choose next step",
        exact: true,
      });
      await branchPicker
        .getByRole("combobox", { name: "Connect existing step", exact: true })
        .click();
      await page.getByRole("option", { name: "Actions", exact: true }).click();
      await expect(
        page
          .locator(".random-branch-block")
          .first()
          .getByRole("button", { name: "Actions", exact: true }),
      ).toBeVisible();
      if (process.env.UI_ARTIFACT_DIR)
        await page.screenshot({
          path: join(
            process.env.UI_ARTIFACT_DIR,
            "randomizer-reference-desktop.png",
          ),
        });
    }
    if (type === "smart_delay")
      await expect(page.getByLabel("Wait for", { exact: true })).toHaveValue(
        "",
      );
    if (type === "smart_delay") {
      await expect(
        page.locator(".inspector-topbar.control-smart_delay"),
      ).toHaveCSS("background-color", "rgb(255, 188, 176)");
      await page
        .getByRole("textbox", { name: "Wait for", exact: true })
        .fill("23");
      await page.getByRole("combobox", { name: "Unit", exact: true }).click();
      await page.getByRole("option", { name: "Hours", exact: true }).click();
      await page
        .getByRole("switch", {
          name: "Send within specific hours",
          exact: true,
        })
        .click();
      await page.getByLabel("From", { exact: true }).fill("10:00");
      await page.getByLabel("Until", { exact: true }).fill("18:00");
      if (process.env.UI_ARTIFACT_DIR)
        await page.screenshot({
          path: join(
            process.env.UI_ARTIFACT_DIR,
            "smart-delay-duration-desktop.png",
          ),
        });
      await page.getByRole("button", { name: "Date", exact: true }).click();
      await page
        .getByLabel("Select a date and time", { exact: true })
        .fill("2027-01-15T10:30");
      await expect(
        page.getByText(/Automation stops here if the date has already passed/),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Choose Next Step", exact: true })
        .click();
      const delayPicker = page.getByRole("dialog", {
        name: "Choose next step",
        exact: true,
      });
      await delayPicker
        .getByRole("combobox", { name: "Connect existing step", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Randomizer", exact: true })
        .click();
      if (process.env.UI_ARTIFACT_DIR)
        await page.screenshot({
          path: join(
            process.env.UI_ARTIFACT_DIR,
            "smart-delay-date-desktop.png",
          ),
        });
    }
    if (type === "start_automation")
      await expect(
        page.getByRole("combobox", { name: "Automation", exact: true }),
      ).toBeVisible();
    if (type === "ai") {
      await page
        .getByLabel("Instructions", { exact: true })
        .fill("Help with products");
      await page
        .getByLabel("Sample reply for preview", { exact: true })
        .fill("Sample AI answer");
    }
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
    const stored = (await backend.record("automations", stepFixtureId)).data;
    assert.equal(stored.steps.at(-1).type, type);
    assert.equal(
      stored.graph.edges.find((e) => e.source === "private-reply").target,
      stored.steps.at(-1).id,
    );
  }
  await page.reload();
  await expect(page.locator(".react-flow__node")).toHaveCount(8);
  await page
    .getByRole("button", { name: "Close node settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Auto-arrange nodes", exact: true })
    .click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await page
      .getByRole("button", { name: "Fit flow to screen", exact: true })
      .click();
    await page
      .locator(
        '.react-flow__node[data-id="private-reply"] .react-flow__handle[data-handleid="response"]',
      )
      .click();
    await expect(nextPicker).toBeVisible();
    const bounds = await nextPicker.boundingBox();
    const workspaceBounds = await page.locator(".flow-workspace").boundingBox();
    assert.ok(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= width &&
        bounds.y + bounds.height <= workspaceBounds.y + workspaceBounds.height,
    );
    await nextPicker
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await page.locator(".control-randomizer .node-type").click();
    await page
      .getByRole("button", { name: "Edit Randomizer", exact: true })
      .click();
    await expect(
      page.locator(".inspector-topbar.control-randomizer"),
    ).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "A traffic percentage", exact: true }),
    ).toHaveValue("40");
    const mobileInspector = await page.locator(".node-inspector").boundingBox();
    assert.ok(mobileInspector.x >= 0 && mobileInspector.width <= width);
    if (process.env.UI_ARTIFACT_DIR && width === 390)
      await page.screenshot({
        path: join(
          process.env.UI_ARTIFACT_DIR,
          "randomizer-reference-mobile.png",
        ),
      });
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.locator(".control-smart_delay .node-type").click();
    await page
      .getByRole("button", { name: "Edit Smart Delay", exact: true })
      .click();
    await expect(
      page.getByLabel("Select a date and time", { exact: true }),
    ).toHaveValue("2027-01-15T10:30");
    if (process.env.UI_ARTIFACT_DIR && width === 390)
      await page.screenshot({
        path: join(process.env.UI_ARTIFACT_DIR, "smart-delay-date-mobile.png"),
      });
    await page.getByRole("button", { name: "Duration", exact: true }).click();
    await expect(page.getByRole("button", { name: "Duration", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Duration", exact: true })).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(page.getByRole("button", { name: "Date", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("textbox", { name: "Wait for", exact: true }),
    ).toHaveValue("23");
    if (process.env.UI_ARTIFACT_DIR && width === 390)
      await page.screenshot({
        path: join(
          process.env.UI_ARTIFACT_DIR,
          "smart-delay-duration-mobile.png",
        ),
      });
    await page.getByRole("button", { name: "Date", exact: true }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
  // Simulate the complete action → condition → randomizer → delay → AI path.
  const controlFlowId = randomUUID();
  const controlFlow = {
    ...stepFixture,
    id: controlFlowId,
    steps: [
      {
        id: "set",
        name: "Set email",
        type: "actions",
        actions: [
          { type: "set_field", field: "email", value: "preview@example.com" },
        ],
      },
      {
        id: "check",
        name: "Check email",
        type: "condition",
        field: "email",
        operator: "equals",
        value: "preview@example.com",
      },
      {
        id: "split",
        name: "Split",
        type: "randomizer",
        branches: [
          { id: "a", name: "A", weight: 50 },
          { id: "b", name: "B", weight: 50 },
        ],
      },
      {
        id: "wait",
        name: "Wait",
        type: "smart_delay",
        duration: 30,
        unit: "days",
      },
      {
        id: "ai",
        name: "AI Step",
        type: "ai",
        prompt: "Help",
        previewReply: "AI sample for {{email}}",
      },
    ],
    messageNodes: [
      ...stepFixture.messageNodes,
      {
        id: "yes",
        name: "Success",
        blocks: [
          {
            id: "yes-text",
            type: "text",
            text: "Finished for {{email}}",
            buttons: [],
          },
        ],
        quickReplies: [],
      },
      {
        id: "no",
        name: "Other",
        blocks: [
          {
            id: "no-text",
            type: "text",
            text: "Unmatched branch",
            buttons: [],
          },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {},
      edges: [
        stepFixture.graph.edges[0],
        ...[
          ["private-reply", "response", "set"],
          ["set", "next", "check"],
          ["check", "yes", "split"],
          ["check", "no", "no"],
          ["split", "a", "wait"],
          ["split", "b", "wait"],
          ["wait", "next", "ai"],
          ["ai", "next", "yes"],
        ].map(([source, sourceHandle, target]) => ({
          id: `${source}:${sourceHandle}`,
          source,
          sourceHandle,
          target,
        })),
      ],
    },
  };
  await backend.seed("automations", [
    { id: controlFlowId, workspace: themeSource.workspace, data: controlFlow },
  ]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/automation/${controlFlowId}`);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const countsBeforeControls = await Promise.all(
    ["jobs", "contacts", "runs"].map(
      async (table) => (await backend.rows(table)).length,
    ),
  );
  await expect(
    previewPanel.getByText("Reply to start controls", { exact: true }),
  ).toBeVisible();
  await previewPanel
    .getByRole("textbox", { name: "Preview message", exact: true })
    .fill("Continue");
  await previewPanel
    .getByRole("textbox", { name: "Preview message", exact: true })
    .press("Enter");
  await expect(previewPanel.getByText("Waiting 30 days")).toBeVisible();
  await page.waitForTimeout(250);
  await expect(
    previewPanel.getByText("AI sample for preview@example.com", {
      exact: true,
    }),
  ).toHaveCount(0);
  await previewPanel.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(
    previewPanel.getByText("AI sample for preview@example.com", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("Finished for preview@example.com", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText("Unmatched branch", { exact: true }),
  ).toHaveCount(0);
  assert.deepEqual(
    await Promise.all(
      ["jobs", "contacts", "runs"].map(
        async (table) => (await backend.rows(table)).length,
      ),
    ),
    countsBeforeControls,
  );
  await page.keyboard.press("Escape");
}
