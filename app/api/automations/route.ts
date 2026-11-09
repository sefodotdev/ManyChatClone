import { commentGraphIssue } from "@/lib/comment-graph";
import { randomUUID } from "node:crypto";
import {
  db,
  automations,
  channels,
  saveAutomation,
  liveAutomation,
  audit,
} from "@/lib/db";
import { guard, workspaceId } from "@/lib/auth";
import { automationSchema } from "@/lib/automation";
import { flowMetrics } from "@/lib/contacts";
import type { Automation } from "@/lib/types";
import { libraryAction, libraryQuery } from "@/lib/library";
import { OperationError } from "@/lib/operations";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId();
  const query = new URL(req.url).searchParams;
  const id = query.get("id");
  if (query.get("view") === "library") {
    try {
      return Response.json(libraryQuery(ws, query), {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch (e) {
      if (e instanceof OperationError)
        return Response.json({ error: e.message }, { status: e.status });
      throw e;
    }
  }
  if (id) {
    const a = automations(ws).find((a) => a.id === id);
    if (!a)
      return Response.json({ error: "Automation not found." }, { status: 404 });
    return Response.json({
      automation: a,
      metrics: flowMetrics(ws, id),
      revisions: db
        .prepare(
          "SELECT id,data,created FROM revisions WHERE workspace=? AND automation_id=? ORDER BY rowid DESC LIMIT 50",
        )
        .all(ws, id)
        .map((r) => ({ ...r, data: JSON.parse(r.data as string) })),
    });
  }
  return Response.json(automations(ws));
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId();
  let input;
  try {
    input = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = automationSchema.safeParse(input);
  if (!parsed.success)
    return Response.json(
      {
        error: parsed.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("\n"),
      },
      { status: 400 },
    );
  const a = parsed.data;
  // No awaits inside this transaction: validation and publication share one lock.
  db.exec("BEGIN IMMEDIATE");
  try {
    const all = automations(ws),
      old = all.find((x) => x.id === a.id);
    const reject = (error: string, status: number): Response => {
      db.exec("ROLLBACK");
      return Response.json({ error }, { status });
    };
    if (a.id && !old) return reject("Automation not found.", 404);
    const intent =
      input.intent ||
      (a.status === "active" && old?.status !== "active"
        ? "publish"
        : a.status === "paused"
          ? "pause"
          : "save");
    if (
      ![
        "save",
        "publish",
        "pause",
        "resume",
        "restore",
        "trigger",
        "revision",
      ].includes(intent)
    )
      return reject("Unknown automation action.", 400);
    if (old?.deletedAt && intent !== "restore")
      return reject("Restore this automation from Trash first.", 409);
    if (
      a.folderId &&
      !db
        .prepare("SELECT id FROM folders WHERE workspace=? AND id=?")
        .get(ws, a.folderId)
    )
      return reject("Folder no longer exists.", 409);
    const now = new Date().toISOString();
    let result: Automation = {
      ...a,
      id: a.id || randomUUID(),
      status: old?.status || "draft",
      createdAt: old?.createdAt || now,
      updatedAt: now,
      published: old?.published,
      publishedRevisionId: old?.publishedRevisionId,
      publishedAt: old?.publishedAt,
      deletedAt: old?.deletedAt,
    };
    if (old && !["publish", "trigger"].includes(intent))
      result.triggerEnabled = old.triggerEnabled;
    // A legacy direct API writer may not have a stored snapshot yet.
    if (old && old.status !== "draft" && !old.published)
      result.published = automationSchema.parse(old) as Automation;
    if (["pause", "resume", "restore", "trigger"].includes(intent)) {
      if (!old)
        return reject(
          "Save the draft before changing its operational state.",
          409,
        );
      result = { ...old, published: result.published, updatedAt: now };
    }
    if (intent === "resume" && !result.published)
      return reject(
        "This automation has never been published. Validate and publish its draft first.",
        409,
      );
    if (intent === "pause") result = { ...old!, ...result, status: "paused" };
    if (intent === "trigger") result.triggerEnabled = a.triggerEnabled;
    if (intent === "restore") {
      result.deletedAt = undefined;
      result.status = "paused";
    }
    if (intent === "revision") {
      const revision = db
        .prepare(
          "SELECT data FROM revisions WHERE id=? AND automation_id=? AND workspace=?",
        )
        .get(String(input.revisionId || ""), old?.id || "", ws) as
        { data: string } | undefined;
      if (!revision) return reject("Revision not found.", 404);
      result = {
        ...result,
        ...automationSchema.parse(JSON.parse(revision.data)),
        id: old!.id,
        status: old!.status,
        triggerEnabled: old!.triggerEnabled,
        updatedAt: now,
      };
    }
    if (intent === "publish" || intent === "resume") {
      const live = intent === "resume" ? liveAutomation(result) : result;
      const graphIssue = commentGraphIssue(live);
      if (graphIssue) return reject(graphIssue, 409);
      const c = channels(ws).find(
        (c) =>
          c.id === live.channelId &&
          c.platform === live.platform &&
          c.enabled !== false,
      );
      if (!c)
        return reject(
          "Connect an enabled account and select it before going live.",
          409,
        );
      if (c.health === "error")
        return reject(
          "Check or reconnect this channel before publishing: " +
            (c.healthMessage || "Connection needs attention."),
          409,
        );
      const conflict = all.find((x) => {
        const p = liveAutomation(x);
        return (
          x.id !== result.id &&
          !x.deletedAt &&
          x.status === "active" &&
          x.triggerEnabled !== false &&
          p.channelId === live.channelId &&
          (!p.postId || !live.postId || p.postId === live.postId)
        );
      });
      if (conflict && result.triggerEnabled !== false)
        return reject(
          `Pause “${conflict.name}” first. Its post selection overlaps this automation.`,
          409,
        );
      if (intent === "publish" || !result.published) {
        const revisionId = randomUUID();
        const snapshot = {
          ...automationSchema.parse(result),
          id: result.id,
          createdAt: result.createdAt,
          updatedAt: now,
          status: "active",
        } as Automation;
        db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(
          revisionId,
          ws,
          result.id,
          JSON.stringify(snapshot),
          now,
        );
        result = {
          ...result,
          published: snapshot,
          publishedRevisionId: revisionId,
          publishedAt: now,
        };
      }
      result.status = "active";
    }
    // Re-enabling a trigger cannot bypass the overlapping-publication guard.
    if (
      intent === "trigger" &&
      result.triggerEnabled &&
      result.status === "active"
    ) {
      const live = liveAutomation(result);
      if (
        all.some((x) => {
          const p = liveAutomation(x);
          return (
            x.id !== result.id &&
            !x.deletedAt &&
            x.status === "active" &&
            x.triggerEnabled !== false &&
            p.channelId === live.channelId &&
            (!p.postId || !live.postId || p.postId === live.postId)
          );
        })
      )
        return reject(
          "Another active trigger overlaps this publication. Pause it first.",
          409,
        );
    }
    saveAutomation(result, ws);
    if (intent === "pause" || (intent === "trigger" && !result.triggerEnabled))
      db.prepare(
        "UPDATE jobs SET status='cancelled',error='Automation paused or trigger disabled.' WHERE workspace=? AND json_extract(data,'$.automationId')=? AND status='pending'",
      ).run(ws, result.id);
    audit(ws, `automation.${intent}`, result.id);
    db.exec("COMMIT");
    return Response.json(result);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export async function PATCH(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  let input;
  try {
    input = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    return Response.json({ error: "Expected a JSON object." }, { status: 400 });
  try {
    return Response.json(libraryAction(await workspaceId(), input));
  } catch (e) {
    if (e instanceof OperationError)
      return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
export async function DELETE(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId(),
    q = new URL(req.url).searchParams;
  const id = q.get("id") || "",
    old = automations(ws).find((a) => a.id === id);
  if (!old)
    return Response.json({ error: "Automation not found." }, { status: 404 });
  if (q.get("permanent") === "true" && !old.deletedAt)
    return Response.json(
      { error: "Move this automation to Trash first." },
      { status: 409 },
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    if (q.get("permanent") === "true") {
      db.prepare("DELETE FROM automations WHERE id=? AND workspace=?").run(
        id,
        ws,
      );
      db.prepare(
        "DELETE FROM revisions WHERE automation_id=? AND workspace=?",
      ).run(id, ws);
    } else
      saveAutomation(
        {
          ...old,
          status: "paused",
          deletedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        ws,
      );
    db.prepare(
      "UPDATE jobs SET status='cancelled',error='Automation removed.' WHERE status='pending' AND json_extract(data,'$.automationId')=? AND workspace=?",
    ).run(id, ws);
    audit(
      ws,
      q.get("permanent") === "true" ? "automation.delete" : "automation.trash",
      id,
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return Response.json({ ok: true });
}
