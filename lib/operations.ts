import { db, audit } from "./db";
import type { Activity } from "./types";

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
export function deliveryRow(r: Record<string, unknown>): Activity {
  const j = JSON.parse(String(r.data));
  return {
    id: String(r.id),
    automationId: j.automationId,
    automationName: j.automationName,
    platform: j.platform,
    username: j.username,
    comment: j.comment,
    action: j.action,
    status: String(r.status),
    error: String(r.error),
    text: j.text,
    revisionId: j.revisionId,
    attempts: Number(r.attempts),
    createdAt: String(r.created),
    channelId: j.channelId,
    accountId: j.accountId,
    nodeId: j.nodeId,
    dueAt:
      r.status === "pending"
        ? new Date(Number(r.due)).toISOString()
        : undefined,
  };
}
export function deliveryDetail(workspace: string, id: string) {
  const r = db
    .prepare("SELECT * FROM jobs WHERE workspace=? AND id=?")
    .get(workspace, id);
  if (!r) throw new OperationError("Delivery not found.", 404);
  return {
    delivery: deliveryRow(r),
    attempts: db
      .prepare(
        "SELECT attempt,started,finished,outcome,error,provider_id AS providerId FROM delivery_attempts WHERE workspace=? AND job_id=? ORDER BY attempt",
      )
      .all(workspace, id),
    reviews: db
      .prepare(
        "SELECT actor,reason,note,outcome,created FROM delivery_reviews WHERE workspace=? AND job_id=? ORDER BY id",
      )
      .all(workspace, id),
  };
}
export function operationHistory(workspace: string, q: URLSearchParams) {
  const f = operationQuery(q),
    values: (string | number)[] = [workspace],
    where = ["workspace=?"];
  if (f.search) {
    // instr treats '%' and '_' literally, unlike LIKE. Bind all user input.
    where.push(
      f.logs
        ? "instr(lower(action || ' ' || resource),lower(?))>0"
        : "instr(lower(coalesce(json_extract(data,'$.automationName'),'') || ' ' || coalesce(json_extract(data,'$.username'),'') || ' ' || coalesce(json_extract(data,'$.comment'),'') || ' ' || error),lower(?))>0",
    );
    values.push(f.search);
  }
  if (f.from) {
    where.push("created>=?");
    values.push(f.from);
  }
  if (f.to) {
    where.push("created<?");
    values.push(f.to);
  }
  if (f.logs && f.action) {
    where.push("action=?");
    values.push(f.action);
  }
  if (!f.logs) {
    if (f.status !== "all") {
      where.push("status=?");
      values.push(f.status);
    }
    if (f.platform !== "all") {
      where.push("json_extract(data,'$.platform')=?");
      values.push(f.platform);
    }
    if (f.automation) {
      where.push("json_extract(data,'$.automationId')=?");
      values.push(f.automation);
    }
  }
  const table = f.logs ? "audit" : "jobs",
    clause = where.join(" AND ");
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${clause}`)
      .get(...values) as { n: number }
  ).n;
  const pages = Math.max(1, Math.ceil(total / 50)),
    page = Math.min(f.page, pages);
  const rows = db
    .prepare(
      `SELECT * FROM ${table} WHERE ${clause} ORDER BY created DESC,${f.logs ? "id" : "rowid"} DESC LIMIT 50 OFFSET ?`,
    )
    .all(...values, (page - 1) * 50);
  const heartbeat = db
    .prepare("SELECT updated FROM runtime_state WHERE id='delivery-worker'")
    .get() as { updated: string } | undefined;
  return {
    logs: f.logs ? rows : [],
    activity: f.logs ? [] : rows.map(deliveryRow),
    page,
    pages,
    total,
    queue: db
      .prepare(
        "SELECT status,COUNT(*) AS count,MIN(created) AS oldest,MIN(due) AS nextDue FROM jobs WHERE workspace=? GROUP BY status",
      )
      .all(workspace),
    worker: {
      lastSeen: heartbeat?.updated || null,
      healthy:
        !!heartbeat && Date.now() - Date.parse(heartbeat.updated) < 120000,
    },
    fetchedAt: new Date().toISOString(),
  };
}
export function cancelPending(workspace: string, ids: unknown, actor: string) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => typeof id !== "string" || !id || id.length > 500)
  )
    throw new OperationError("Select 1–100 pending deliveries.");
  const unique = [...new Set(ids)] as string[];
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const id of unique) {
      const result = db
        .prepare(
          "UPDATE jobs SET status='cancelled',error='Pending delivery cancelled by an operator.' WHERE workspace=? AND id=? AND status='pending'",
        )
        .run(workspace, id);
      if (!result.changes)
        throw new OperationError(
          "A selected delivery is unavailable or no longer pending. Refresh before cancelling.",
          409,
        );
      audit(workspace, "delivery.cancel", `${id} (${actor})`);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return { cancelled: unique.length };
}
export function resolveDelivery(
  workspace: string,
  id: string,
  outcome: unknown,
  note: unknown,
  actor: string,
) {
  if (
    !["sent", "cancelled"].includes(String(outcome)) ||
    typeof note !== "string" ||
    !note.trim() ||
    note.length > 500
  )
    throw new OperationError(
      "Choose a verified outcome and provide evidence (1–500 characters). Exclude credentials.",
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT error FROM jobs WHERE workspace=? AND id=? AND status='review'",
      )
      .get(workspace, id) as { error: string } | undefined;
    if (!row)
      throw new OperationError(
        "Review item not found or already resolved.",
        409,
      );
    db.prepare(
      "INSERT INTO delivery_reviews(workspace,job_id,actor,reason,note,outcome,created) VALUES(?,?,?,?,?,?,?)",
    ).run(
      workspace,
      id,
      actor,
      row.error,
      note.trim(),
      String(outcome),
      new Date().toISOString(),
    );
    db.prepare(
      "UPDATE jobs SET status=? WHERE workspace=? AND id=? AND status='review'",
    ).run(String(outcome), workspace, id);
    audit(workspace, `delivery.review.${outcome}`, id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return { ok: true };
}
