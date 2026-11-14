import type { AutomationStep } from "./automation-steps";
import type { VariableValues } from "./message-variables";

export type DelayStep = Extract<AutomationStep, { type: "smart_delay" }>;
export const maximumDelay = 365 * 86400000;
export function numericDuration(
  expression: string,
  values: VariableValues = {},
  syntaxOnly = false,
) {
  const expanded = expression.replace(
    /\{\{\s*([a-z_]+)\s*\}\}/gu,
    (_, key: keyof VariableValues) => {
      const value = values[key]?.trim();
      if (!value || !/^-?\d+(?:\.\d+)?$/u.test(value))
        throw new Error("The duration field must contain a number.");
      return `(${value})`;
    },
  );
  const tokens = expanded.match(/\d+(?:\.\d+)?|[()+*/-]/gu) || [];
  if (!tokens.length || tokens.join("") !== expanded.replace(/\s/gu, ""))
    throw new Error("Enter a number or a numeric contact-field formula.");
  let cursor = 0;
  function atom(): number {
    const token = tokens[cursor++];
    if (token === "+") return atom();
    if (token === "-") return -atom();
    if (token === "(") {
      const result = sum();
      if (tokens[cursor++] !== ")")
        throw new Error("Close the formula's parentheses.");
      return result;
    }
    if (!token || !/^\d/u.test(token))
      throw new Error("Enter a valid numeric formula.");
    return Number(token);
  }
  function product(): number {
    let result = atom();
    while (["*", "/"].includes(tokens[cursor])) {
      const op = tokens[cursor++],
        value = atom();
      result = op === "*" ? result * value : result / value;
    }
    return result;
  }
  function sum(): number {
    let result = product();
    while (["+", "-"].includes(tokens[cursor])) {
      const op = tokens[cursor++],
        value = product();
      result = op === "+" ? result + value : result - value;
    }
    return result;
  }
  const result = sum();
  if (
    cursor !== tokens.length ||
    (!syntaxOnly && (!Number.isFinite(result) || result <= 0))
  )
    throw new Error("The duration formula must return a positive number.");
  return result;
}
export function durationFor(step: DelayStep, values: VariableValues = {}) {
  if (step.durationExpression !== undefined && !step.durationExpression.trim())
    throw new Error("Enter a duration.");
  const duration = step.durationExpression?.trim()
    ? numericDuration(step.durationExpression, values)
    : step.duration;
  const ms =
    duration *
    { seconds: 1000, minutes: 60000, hours: 3600000, days: 86400000 }[
      step.unit
    ];
  if (ms < 1000 || ms > maximumDelay)
    throw new Error("Choose a delay from one second to 365 days.");
  return Math.ceil(ms);
}
export function validTimezone(zone?: string): string | undefined {
  if (!zone) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return;
  }
}
function wallTime(timestamp: number, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(timestamp);
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function localDateTime(
  value: string,
  timezone: string,
  notBefore?: number,
) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value))
    throw new Error("Select a date and time.");
  const wall = Date.parse(`${value}:00Z`);
  if (
    !Number.isFinite(wall) ||
    new Date(wall).toISOString().slice(0, 16) !== value
  )
    throw new Error("Select a valid date and time.");
  const candidates = new Set<number>();
  for (const delta of [-86400000, 0, 86400000]) {
    const sample = wall + delta;
    const offset = Date.parse(`${wallTime(sample, timezone)}:00Z`) - sample;
    const candidate = wall - offset;
    if (wallTime(candidate, timezone) === value) candidates.add(candidate);
  }
  if (!candidates.size)
    throw new Error(
      "This local time does not exist because the clocks change. Choose another time.",
    );
  const future = [...candidates].filter(
    (value) => notBefore === undefined || value >= notBefore,
  );
  return future.length ? Math.min(...future) : Math.min(...candidates);
}
export function withinSendHours(
  due: number,
  hours: NonNullable<DelayStep["sendHours"]>,
  timezone: string,
) {
  if (hours.start === hours.end)
    throw new Error("Choose different opening and closing times.");
  const local = wallTime(due, timezone),
    time = local.slice(11);
  const overnight = hours.start > hours.end;
  if (
    overnight
      ? time >= hours.start || time < hours.end
      : time >= hours.start && time < hours.end
  )
    return due;
  let date = local.slice(0, 10);
  if (!overnight && time >= hours.end)
    date = new Date(Date.parse(`${date}T00:00Z`) + 86400000)
      .toISOString()
      .slice(0, 10);
  const opening = Date.parse(`${date}T${hours.start}:00Z`);
  // If the opening falls into a DST gap, use the first real local minute in
  // the window. Never dispatch before the requested local opening time.
  for (let minute = 0; minute < 180; minute++) {
    const value = new Date(opening + minute * 60000).toISOString().slice(0, 16);
    try {
      const result = localDateTime(value, timezone, due);
      const current = value.slice(11);
      if (
        (overnight
          ? current >= hours.start || current < hours.end
          : current >= hours.start && current < hours.end) &&
        result >= due
      )
        return result;
    } catch {
      /* Try the next minute in the daylight-saving gap. */
    }
  }
  throw new Error("No valid local time falls inside these sending hours.");
}
export function scheduledDelay(
  step: DelayStep,
  now: number,
  values: VariableValues = {},
  accountTimezone = "UTC",
) {
  const timezone =
    validTimezone(values.timezone) || validTimezone(accountTimezone) || "UTC";
  let due =
    step.mode === "date"
      ? localDateTime(step.dateTime || "", timezone)
      : now + durationFor(step, values);
  if (step.mode === "date" && due <= now) return null;
  if (step.sendHours) due = withinSendHours(due, step.sendHours, timezone);
  if (due > now + 5 * 365 * 86400000)
    throw new Error("Choose a date within the next five years.");
  return due;
}
