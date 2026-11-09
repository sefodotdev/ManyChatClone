// Persist timestamps in UTC. Every product display supplies the workspace zone.
export function formatDate(
  value: string | null | undefined,
  timezone: string,
  dateOnly = false,
) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not recorded";
  return new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    dateStyle: "medium",
    ...(dateOnly ? {} : { timeStyle: "short" as const }),
  }).format(new Date(value));
}
export function plural(count: number, word: string) {
  return `${count.toLocaleString("en")} ${count === 1 ? word : word.endsWith("y") ? `${word.slice(0, -1)}ies` : `${word}s`}`;
}
export function outcomeLabel(status: string) {
  return (
    (
      {
        sent: "Accepted by Meta",
        pending: "Pending",
        processing: "In progress",
        review: "Needs review",
        failed: "Failed",
        cancelled: "Cancelled",
        active: "Live",
        draft: "Draft",
        paused: "Paused",
      } as Record<string, string>
    )[status] || status
  );
}

// Find the first instant of a workspace calendar day, including 23/25-hour days.
export function dayBoundary(day: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Choose a valid date.");
  const target = Date.parse(`${day}T00:00:00Z`);
  if (
    !Number.isFinite(target) ||
    new Date(target).toISOString().slice(0, 10) !== day
  )
    throw new Error("Choose a valid date.");
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const key = (ms: number) => {
    const parts = fmt.formatToParts(ms),
      get = (type: string) => parts.find((p) => p.type === type)!.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  };
  let low = target - 2 * 86400000,
    high = target + 2 * 86400000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (key(mid) < day) low = mid + 1;
    else high = mid;
  }
  if (key(low) !== day)
    throw new Error(
      "This calendar date does not occur in the workspace timezone.",
    );
  return new Date(low).toISOString();
}
export function nextDay(day: string) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10);
}
