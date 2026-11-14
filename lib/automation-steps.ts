import { z } from "zod";
import type { Automation } from "./types";
import { messageVariables, type VariableValues } from "./message-variables";
import { durationFor, localDateTime, numericDuration } from "./step-scheduling";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/u);
const field = z.enum([
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "last_text_input",
  "locale",
]);
const readableField = z.enum(messageVariables.map((v) => v.key));
const base = { id, name: z.string().trim().min(1).max(80) };
export const automationStepSchema = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("actions"),
    actions: z
      .array(
        z.discriminatedUnion("type", [
          z.object({
            type: z.literal("set_field"),
            field,
            value: z.string().max(1000),
          }),
          z.object({
            type: z.enum(["add_tag", "remove_tag"]),
            tagId: z.string().max(100),
          }),
        ]),
      )
      .max(20),
  }),
  z.object({
    ...base,
    type: z.literal("condition"),
    field: readableField,
    operator: z.enum([
      "equals",
      "not_equals",
      "contains",
      "is_set",
      "is_not_set",
    ]),
    value: z.string().max(1000),
  }),
  z.object({
    ...base,
    type: z.literal("randomizer"),
    randomEveryTime: z.boolean().optional(),
    branches: z
      .array(
        z.object({
          id,
          name: z.string().trim().min(1).max(40),
          weight: z.number().int().min(1).max(100),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/u)
            .optional(),
        }),
      )
      .min(2)
      .max(10),
  }),
  z.object({
    ...base,
    type: z.literal("smart_delay"),
    mode: z.enum(["duration", "date"]).optional(),
    dateTime: z.string().max(30).optional(),
    durationExpression: z.string().max(200).optional(),
    duration: z.number().finite().min(1).max(31536000),
    unit: z.enum(["seconds", "minutes", "hours", "days"]),
    sendHours: z
      .object({
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u),
      })
      .optional(),
  }),
  z.object({
    ...base,
    type: z.literal("start_automation"),
    automationId: z.union([z.literal(""), z.string().uuid()]),
  }),
  z.object({
    ...base,
    type: z.literal("ai"),
    prompt: z.string().max(4000),
    previewReply: z.string().max(1000),
  }),
]);
export type AutomationStep = z.infer<typeof automationStepSchema>;
export type StepType = AutomationStep["type"];
export const stepChoices = [
  { type: "ai", label: "AI Step" },
  { type: "actions", label: "Actions" },
  { type: "condition", label: "Condition" },
  { type: "randomizer", label: "Randomizer" },
  { type: "smart_delay", label: "Smart Delay" },
  { type: "start_automation", label: "Start Automation" },
] as const;
export function newStep(type: StepType): AutomationStep {
  const base = {
    id: `step-${crypto.randomUUID()}`,
    name: stepChoices.find((s) => s.type === type)!.label,
  };
  switch (type) {
    case "actions":
      return { ...base, type, actions: [] };
    case "condition":
      return {
        ...base,
        type,
        field: "last_text_input",
        operator: "contains",
        value: "",
      };
    case "randomizer":
      return {
        ...base,
        type,
        randomEveryTime: false,
        branches: ["A", "B"].map((name) => ({
          id: `branch-${crypto.randomUUID()}`,
          name,
          weight: 50,
          color: branchColors[name === "A" ? 0 : 1],
        })),
      };
    case "smart_delay":
      return {
        ...base,
        type,
        mode: "duration",
        duration: 1,
        durationExpression: "",
        unit: "minutes",
      };
    case "start_automation":
      return { ...base, type, automationId: "" };
    case "ai":
      return { ...base, type, prompt: "", previewReply: "" };
  }
}
export function delayMilliseconds(
  step: Extract<AutomationStep, { type: "smart_delay" }>,
) {
  return (
    step.duration *
    { seconds: 1000, minutes: 60000, hours: 3600000, days: 86400000 }[step.unit]
  );
}
export const branchColors = [
  "#8854d9",
  "#b65108",
  "#16856d",
  "#347cce",
  "#cd4b85",
  "#807224",
  "#4b6c99",
  "#9b5155",
  "#337e83",
  "#765b9b",
];
export function branchColor(
  branch: { id: string; color?: string },
  index: number,
) {
  return branch.color || branchColors[index % branchColors.length];
}
export function stepOutputs(step: AutomationStep) {
  if (step.type === "condition")
    return [
      { id: "yes", title: "Yes" },
      { id: "no", title: "No" },
    ];
  if (step.type === "randomizer")
    return step.branches.map((b) => ({
      id: b.id,
      title: `${b.name} · ${b.weight}%`,
    }));
  if (step.type === "start_automation") return [];
  return [{ id: "next", title: "Next Step" }];
}
export function conditionMatches(
  step: Extract<AutomationStep, { type: "condition" }>,
  values: VariableValues,
) {
  const actual = (values[step.field] || "").trim().toLocaleLowerCase();
  const expected = step.value.trim().toLocaleLowerCase();
  switch (step.operator) {
    case "equals":
      return actual === expected;
    case "not_equals":
      return actual !== expected;
    case "contains":
      return actual.includes(expected);
    case "is_set":
      return !!actual;
    case "is_not_set":
      return !actual;
  }
}
export function chooseBranch(
  step: Extract<AutomationStep, { type: "randomizer" }>,
  random: number,
) {
  const total = step.branches.reduce((sum, b) => sum + b.weight, 0);
  let point = Math.min(1 - Number.EPSILON, Math.max(0, random)) * total;
  return step.branches.find((b) => (point -= b.weight) < 0)!.id;
}
export function stepSummary(step: AutomationStep) {
  switch (step.type) {
    case "actions":
      return step.actions.length
        ? step.actions
            .map((a) =>
              a.type === "set_field"
                ? `Set ${messageVariables.find((v) => v.key === a.field)?.label}`
                : a.type === "add_tag"
                  ? "Add tag"
                  : "Remove tag",
            )
            .join(" · ")
        : "Choose actions to perform";
    case "condition":
      return `${messageVariables.find((v) => v.key === step.field)?.label} ${step.operator.replaceAll("_", " ")}${step.operator.includes("set") ? "" : ` ${step.value}`}`;
    case "randomizer":
      return step.branches.map((b) => `${b.name}: ${b.weight}%`).join(" · ");
    case "smart_delay":
      if (
        step.durationExpression !== undefined &&
        !step.durationExpression.trim() &&
        step.mode !== "date"
      )
        return "Click to configure delay";
      return step.mode === "date"
        ? step.dateTime
          ? `Wait until ${step.dateTime.replace("T", " at ")}`
          : "Click to configure delay"
        : `Wait ${step.durationExpression || step.duration} ${step.unit}${step.sendHours ? ` · ${step.sendHours.start}–${step.sendHours.end}` : ""}`;
    case "start_automation":
      return step.automationId
        ? "Continue in another automation"
        : "Choose an automation";
    case "ai":
      return step.prompt || "Add instructions for the AI reply";
  }
}
export function stepsIssue(a: Partial<Automation>) {
  for (const step of a.steps || []) {
    if (
      step.type === "actions" &&
      (!step.actions.length ||
        step.actions.some(
          (action) => action.type !== "set_field" && !action.tagId,
        ))
    )
      return `Choose actions in ${step.name}.`;
    if (
      step.type === "condition" &&
      !step.operator.includes("set") &&
      !step.value.trim()
    )
      return `Enter a comparison value in ${step.name}.`;
    if (
      step.type === "randomizer" &&
      (new Set(step.branches.map((b) => b.id)).size !== step.branches.length ||
        step.branches.reduce((sum, b) => sum + b.weight, 0) !== 100)
    )
      return `Use unique branches with percentages totaling 100 in ${step.name}.`;
    if (step.type === "smart_delay") {
      try {
        if (step.mode === "date") localDateTime(step.dateTime || "", "UTC");
        else if (step.durationExpression?.includes("{{"))
          numericDuration(
            step.durationExpression,
            Object.fromEntries(messageVariables.map((v) => [v.key, "1"])),
            true,
          );
        else
          durationFor(
            step,
            Object.fromEntries(messageVariables.map((v) => [v.key, "1"])),
          );
        if (step.sendHours?.start === step.sendHours?.end && step.sendHours)
          return `Choose different sending hours in ${step.name}.`;
      } catch (e) {
        return `${step.name}: ${(e as Error).message}`;
      }
    }
    if (
      step.type === "start_automation" &&
      (!step.automationId || step.automationId === a.id)
    )
      return `Choose another automation in ${step.name}.`;
    if (step.type === "ai" && !step.prompt.trim())
      return `Add AI instructions in ${step.name}.`;
    for (const output of stepOutputs(step))
      if (
        !a.graph?.edges.some(
          (e) => e.source === step.id && e.sourceHandle === output.id,
        )
      )
        return `Connect ${output.title} in ${step.name}.`;
  }
  return null;
}
