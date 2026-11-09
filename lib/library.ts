import { db, audit, automations, saveAutomation } from "./db";
import { randomUUID } from "node:crypto";
import type { Automation } from "./types";
import { OperationError } from "./operations";
export type LibraryResult = {
  rows: Automation[];
  metrics: Record<
    string,
    { accepted: number; runs: number; uniqueContacts: number }
  >;
  total: number;
  page: number;
  pages: number;
};
export function libraryQuery(
  workspace: string,
  q: URLSearchParams,
): LibraryResult {
  const pageInput = Number(q.get("page") || 1),
    search = (q.get("search") || "").trim(),
    status = q.get("status") || "all",
    platform = q.get("platform") || "all",
    trigger = q.get("trigger") || "all",
    sort = q.get("sort") || "updated",
    direction = q.get("direction") || (sort === "name" ? "asc" : "desc");
  if (
    !Number.isSafeInteger(pageInput) ||
    pageInput < 1 ||
    pageInput > 100000 ||
    search.length > 200 ||
    !["all", "active", "draft", "paused"].includes(status) ||
    !["all", "instagram", "facebook"].includes(platform) ||
    !["all", "enabled", "disabled"].includes(trigger) ||
    !["name", "updated", "sent", "runs"].includes(sort) ||
    !["asc", "desc"].includes(direction)
  )
    throw new OperationError("Invalid library filters.");
  const where = [
      "a.workspace=?",
      q.get("trash") === "1"
        ? "json_extract(a.data,'$.deletedAt') IS NOT NULL"
        : "json_extract(a.data,'$.deletedAt') IS NULL",
    ],
    args: (string | number)[] = [workspace];
  if (q.get("folder")) {
    where.push("json_extract(a.data,'$.folderId')=?");
    args.push(q.get("folder")!);
  }
  if (search) {
    where.push("instr(lower(json_extract(a.data,'$.name')),lower(?))>0");
    args.push(search);
  }
  if (status !== "all") {
    where.push("json_extract(a.data,'$.status')=?");
    args.push(status);
  }
  if (platform !== "all") {
    where.push("json_extract(a.data,'$.platform')=?");
    args.push(platform);
  }
  if (trigger !== "all") {
    where.push("coalesce(json_extract(a.data,'$.triggerEnabled'),1)=?");
    args.push(trigger === "enabled" ? 1 : 0);
  }
  const clause = where.join(" AND ");
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM automations a WHERE ${clause}`)
      .get(...args) as { n: number }
  ).n;
  const pages = Math.max(1, Math.ceil(total / 20)),
    page = Math.min(pageInput, pages);
  const order = {
    name: "json_extract(a.data,'$.name') COLLATE NOCASE",
    updated: "json_extract(a.data,'$.updatedAt')",
    sent: "accepted",
    runs: "runs",
  }[sort]!;
  const rows = db
    .prepare(
      `SELECT a.data,coalesce(j.accepted,0) AS accepted,coalesce(r.runs,0) AS runs,coalesce(r.people,0) AS people FROM automations a
    LEFT JOIN (SELECT json_extract(data,'$.automationId') AS flow,COUNT(*) AS accepted FROM jobs WHERE workspace=? AND status='sent' AND json_extract(data,'$.action')='dm' GROUP BY flow) j ON j.flow=a.id
    LEFT JOIN (SELECT automation_id,COUNT(*) AS runs,COUNT(DISTINCT contact_id) AS people FROM runs WHERE workspace=? GROUP BY automation_id) r ON r.automation_id=a.id
    WHERE ${clause} ORDER BY ${order} ${direction === "asc" ? "ASC" : "DESC"},a.id ASC LIMIT 20 OFFSET ?`,
    )
    .all(workspace, workspace, ...args, (page - 1) * 20) as {
    data: string;
    accepted: number;
    runs: number;
    people: number;
  }[];
  const metrics: LibraryResult["metrics"] = {};
  const flows = rows.map((r) => {
    const a = JSON.parse(r.data) as Automation;
    metrics[a.id] = {
      accepted: r.accepted,
      runs: r.runs,
      uniqueContacts: r.people,
    };
    return a;
  });
  return { rows: flows, metrics, total, page, pages };
}
// Metadata operations read the latest draft under the same lock. They never
// overwrite content with a stale library row and never publish.
export function libraryAction(
  workspace: string,
  body: { id?: unknown; action?: unknown; name?: unknown; folderId?: unknown },
) {
  if (
    typeof body.id !== "string" ||
    !["rename", "move", "duplicate"].includes(String(body.action))
  )
    throw new OperationError(
      "Choose an automation and a valid library action.",
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const old = automations(workspace).find((a) => a.id === body.id);
    if (!old) throw new OperationError("Automation not found.", 404);
    if (old.deletedAt)
      throw new OperationError(
        "Restore the automation before editing it.",
        409,
      );
    const now = new Date().toISOString();
    let result = { ...old, updatedAt: now };
    if (body.action === "rename") {
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.trim().length > 100
      )
        throw new OperationError("Use a name of 1–100 characters.");
      result.name = body.name.trim();
    } else if (body.action === "move") {
      if (
        typeof body.folderId !== "string" ||
        (body.folderId &&
          !db
            .prepare("SELECT id FROM folders WHERE workspace=? AND id=?")
            .get(workspace, body.folderId))
      )
        throw new OperationError("Choose a folder in this workspace.");
      result.folderId = body.folderId;
    } else {
      result = {
        ...old,
        id: randomUUID(),
        name: `${old.name.slice(0, 90)} (copy)`,
        status: "draft",
        published: undefined,
        publishedAt: undefined,
        publishedRevisionId: undefined,
        createdAt: now,
        updatedAt: now,
      };
    }
    saveAutomation(result, workspace);
    audit(workspace, `automation.${body.action}`, result.id);
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
