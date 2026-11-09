export class OperationError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const statuses = [
  "pending",
  "processing",
  "sent",
  "failed",
  "review",
  "cancelled",
];
export function operationQuery(q: URLSearchParams) {
  const page = Number(q.get("page") || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    throw new OperationError("Invalid page.");
  const search = (q.get("search") || "").trim();
  if (search.length > 200)
    throw new OperationError("Search must be at most 200 characters.");
  const status = q.get("status") || "all",
    platform = q.get("platform") || "all";
  if (status !== "all" && !statuses.includes(status))
    throw new OperationError("Invalid outcome.");
  if (!["all", "instagram", "facebook"].includes(platform))
    throw new OperationError("Invalid channel.");
  const dates = [q.get("from"), q.get("to")].map((s) => {
    if (!s) return null;
    if (
      !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s) ||
      !Number.isFinite(Date.parse(s))
    )
      throw new OperationError(
        "Use an ISO timestamp with a timezone for date filters.",
      );
    return new Date(s).toISOString();
  });
  if (dates[0] && dates[1] && dates[0] >= dates[1])
    throw new OperationError("The end must follow the start.");
  return {
    page,
    search,
    status,
    platform,
    from: dates[0],
    to: dates[1],
    automation: q.get("automation") || "",
    action: q.get("action") || "",
    logs: q.get("view") === "logs",
  };
}
