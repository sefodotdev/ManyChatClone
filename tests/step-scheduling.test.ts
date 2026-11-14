import test from "node:test";
import assert from "node:assert/strict";
import {
  durationFor,
  localDateTime,
  numericDuration,
  scheduledDelay,
  withinSendHours,
  type DelayStep,
} from "../lib/step-scheduling";
import {
  automationStepSchema,
  branchColor,
  newStep,
} from "../lib/automation-steps";
const delay: DelayStep = {
  id: "wait",
  name: "Smart Delay",
  type: "smart_delay",
  duration: 23,
  unit: "hours",
};
test("duration formulas support numeric contact values without executing code and enforce the 365-day maximum", () => {
  assert.equal(
    numericDuration("{{last_text_input}} * 2 + (6 / 3)", {
      last_text_input: "5",
    }),
    12,
  );
  assert.equal(
    durationFor(
      {
        ...delay,
        durationExpression: "{{last_text_input}} - 1",
        unit: "minutes",
      },
      { last_text_input: "3" },
    ),
    120000,
  );
  assert.equal(
    durationFor({ ...delay, duration: 365, unit: "days" }),
    365 * 86400000,
  );
  for (const expression of [
    "1/0",
    "-1",
    "Math.random()",
    "(() => 5)()",
    "{{missing}}",
    "1 +",
    "",
  ])
    assert.throws(() => numericDuration(expression), /number|formula/);
  assert.throws(
    () => durationFor({ ...delay, durationExpression: "" }),
    /Enter a duration/,
  );
  assert.throws(
    () => durationFor({ ...delay, duration: 366, unit: "days" }),
    /365 days/,
  );
});
test("specific dates use contact timezone, then account timezone, and stop when already passed", () => {
  const now = Date.parse("2026-11-13T00:00Z"),
    step = { ...delay, mode: "date" as const, dateTime: "2026-11-15T10:30" };
  assert.equal(
    new Date(scheduledDelay(step, now, {}, "Asia/Tokyo")!).toISOString(),
    "2026-11-15T01:30:00.000Z",
  );
  assert.equal(
    new Date(
      scheduledDelay(
        step,
        now,
        { timezone: "America/New_York" },
        "Asia/Tokyo",
      )!,
    ).toISOString(),
    "2026-11-15T15:30:00.000Z",
  );
  assert.equal(scheduledDelay(step, Date.parse("2026-12-01T00:00Z")), null);
  assert.throws(() => localDateTime("2026-02-30T12:00", "UTC"), /valid date/);
  assert.throws(
    () => localDateTime("2027-03-14T02:30", "America/New_York"),
    /clocks change/,
  );
});
test("allowed sending hours handle overnight windows and daylight-saving changes", () => {
  const hours = { start: "09:00", end: "17:00" };
  assert.equal(
    new Date(
      withinSendHours(
        Date.parse("2026-11-13T22:00Z"),
        hours,
        "America/New_York",
      ),
    ).toISOString(),
    "2026-11-14T14:00:00.000Z",
  );
  const overnight = { start: "22:00", end: "06:00" };
  assert.equal(
    withinSendHours(Date.parse("2026-11-13T23:00Z"), overnight, "UTC"),
    Date.parse("2026-11-13T23:00Z"),
  );
  assert.equal(
    withinSendHours(Date.parse("2026-11-13T12:00Z"), overnight, "UTC"),
    Date.parse("2026-11-13T22:00Z"),
  );
  assert.equal(
    new Date(
      withinSendHours(
        Date.parse("2027-03-14T06:00Z"),
        { start: "02:30", end: "05:00" },
        "America/New_York",
      ),
    ).toISOString(),
    "2027-03-14T07:00:00.000Z",
  );
  assert.equal(
    new Date(
      withinSendHours(
        Date.parse("2026-11-01T06:15Z"),
        { start: "01:30", end: "02:00" },
        "America/New_York",
      ),
    ).toISOString(),
    "2026-11-01T06:30:00.000Z",
  );
});
test("new branch identities retain reference colors and old step definitions still parse", () => {
  const step = newStep("randomizer");
  if (step.type !== "randomizer") throw new Error();
  assert.equal(step.randomEveryTime, false);
  assert.equal(branchColor(step.branches[0], 0), "#8854d9");
  assert.equal(branchColor(step.branches[1], 0), "#b65108");
  assert.ok(automationStepSchema.safeParse(delay).success);
  assert.equal(
    automationStepSchema.safeParse({
      ...step,
      branches: step.branches.map((b) => ({ ...b, color: "url(evil)" })),
    }).success,
    false,
  );
});
