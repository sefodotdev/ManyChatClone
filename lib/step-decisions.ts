import type { AutomationStep } from "./automation-steps";
import { chooseBranch, conditionMatches } from "./automation-steps";
import {
  nameVariables,
  renderVariables,
  type VariableValues,
} from "./message-variables";
// Pure decisions shared by simulation and runtime. Persistence, providers,
// timers and tag existence checks remain effects owned by their caller.
export function decideStep(
  step: AutomationStep,
  input: VariableValues,
  options: {
    random: number;
    previousChoice?: string;
    firstNameFallback?: string;
  },
) {
  const values = { ...input };
  let handle = "next";
  if (step.type === "condition")
    handle = conditionMatches(step, values) ? "yes" : "no";
  if (step.type === "randomizer")
    handle =
      options.previousChoice &&
      step.branches.some((b) => b.id === options.previousChoice)
        ? options.previousChoice
        : chooseBranch(step, options.random);
  if (step.type === "actions")
    for (const action of step.actions)
      if (action.type === "set_field") {
        values[action.field] = renderVariables(
          action.value,
          values,
          options.firstNameFallback,
        );
        if (action.field === "full_name")
          Object.assign(values, nameVariables(values.full_name));
      }
  return { handle, values };
}
