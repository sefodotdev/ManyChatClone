import test from "node:test";
import assert from "node:assert/strict";
import {
  automationStepSchema,
  chooseBranch,
  conditionMatches,
  newStep,
  stepsIssue,
} from "../lib/automation-steps";
import { addStep, removeMessage } from "../lib/message-editing";
import { commentFlow } from "../lib/flow";
import { generateStepReply } from "../lib/ai-step";
import { commentDraft } from "../lib/templates";
import { automationSchema } from "../lib/automation";

test("new steps preserve the source branch and dropped position through saving and deletion", () => {
  const added = addStep(
    commentDraft,
    "condition",
    "private-reply",
    "response",
    { x: 1200, y: 300 },
  )!;
  const a = { ...commentDraft, ...added.patch };
  const parsed = automationSchema.parse(a);
  assert.equal(parsed.steps?.[0].id, added.id);
  assert.deepEqual(parsed.graph?.positions[added.id], { x: 1200, y: 300 });
  assert.equal(
    parsed.graph?.edges.find((e) => e.source === "private-reply")?.target,
    added.id,
  );
  assert.equal(commentFlow(a).nodes.find((n) => n.id === added.id)?.step, 100);
  const removed = removeMessage(a, added.id);
  assert.equal(removed.steps?.length, 0);
  assert.ok(!removed.graph?.edges.some((e) => e.target === added.id));
  assert.equal(removed.graph?.positions[added.id], undefined);
});
test("conditions and weighted branches use stable saved output identities", () => {
  const step = {
    ...newStep("condition"),
    type: "condition" as const,
    field: "last_text_input" as const,
    operator: "contains" as const,
    value: "HELP",
  };
  assert.equal(
    conditionMatches(step, { last_text_input: "Please help me" }),
    true,
  );
  assert.equal(conditionMatches({ ...step, operator: "is_set" }, {}), false);
  const random = newStep("randomizer");
  if (random.type !== "randomizer") throw new Error();
  random.branches[0].weight = 20;
  random.branches[1].weight = 80;
  assert.equal(chooseBranch(random, 0), random.branches[0].id);
  assert.equal(chooseBranch(random, 0.2), random.branches[1].id);
  assert.equal(chooseBranch(random, 1), random.branches[1].id);
  assert.match(
    stepsIssue({
      steps: [
        {
          ...random,
          branches: random.branches.map((b) => ({ ...b, weight: 30 })),
        },
      ],
    })!,
    /totaling 100/,
  );
  assert.equal(
    automationStepSchema.safeParse({ ...step, field: "owner_id" }).success,
    false,
  );
  assert.equal(
    automationStepSchema.safeParse({
      ...newStep("actions"),
      actions: [
        {
          type: "set_field",
          field: "subscription_status",
          value: "subscribed",
        },
      ],
    }).success,
    false,
  );
});
test("AI requests keep credentials server-side and reject unusable provider output", async () => {
  await assert.rejects(generateStepReply("Help", "Hi", {}), /OPENAI_API_KEY/);
  let requests = 0;
  const fetcher: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer fixture",
    );
    assert.equal(JSON.parse(String(init?.body)).store, false);
    return Response.json({
      choices: [
        { message: { content: "Useful reply" }, finish_reason: "stop" },
      ],
    });
  };
  assert.equal(
    await generateStepReply("Help", "Hi", {
      key: "fixture",
      model: "configured-model",
      fetcher,
    }),
    "Useful reply",
  );
  assert.equal(requests, 1);
  await assert.rejects(
    generateStepReply("Help", "Hi", {
      key: "fixture",
      model: "configured-model",
      fetcher: async () =>
        Response.json({
          choices: [
            { message: { content: "partial" }, finish_reason: "length" },
          ],
        }),
    }),
    /incomplete/,
  );
});
