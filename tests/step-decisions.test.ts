import { test } from "node:test";
import assert from "node:assert/strict";
import { decideStep } from "../lib/step-decisions";
import {
  currentDocument,
  displayedAutomation,
  publishedAutomation,
} from "../lib/automation-document";
import { automationSchema } from "../lib/automation";
import type { Automation } from "../lib/types";
test("pure action decisions use prior action values without mutating the original contact", () => {
  const input = { first_name: "Old" };
  const result = decideStep(
    {
      id: "actions",
      name: "Actions",
      type: "actions",
      actions: [
        { type: "set_field", field: "full_name", value: "Jules Smith" },
        {
          type: "set_field",
          field: "last_text_input",
          value: "Hello {{first_name}}",
        },
        { type: "add_tag", tagId: "tag" },
      ],
    },
    input,
    { random: 0 },
  );
  assert.deepEqual(input, { first_name: "Old" });
  assert.equal(result.values.last_text_input, "Hello Jules");
  assert.equal(result.values.last_name, "Smith");
  assert.equal(result.handle, "next");
});
test("current documents convert historical content and published selection preserves operational flags", () => {
  const legacy = {
    ...automationSchema.parse({
      name: "Legacy",
      platform: "instagram",
      trigger: "any",
      keywords: [],
      publicReply: "",
      dm: "Original",
      link: "https://example.test",
      status: "draft",
    }),
    id: "historical",
    createdAt: "old",
    updatedAt: "old",
  } as Automation;
  const canonical = currentDocument(legacy);
  assert.equal(canonical.documentVersion, 1);
  assert.equal(canonical.messageNodes[0].blocks[0].type, "text");
  assert.equal(canonical.graph.edges.length, 1);
  const edited = {
    ...canonical,
    dm: "Draft",
    status: "paused" as const,
    triggerEnabled: false,
    published: { ...canonical, status: "active" as const },
  };
  assert.equal(publishedAutomation(edited).dm, "Original");
  assert.equal(publishedAutomation(edited).status, "paused");
  assert.equal(displayedAutomation(edited, false).dm, "Draft");
});
