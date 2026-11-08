import { guard, workspaceId } from "@/lib/auth";
import { db, activity } from "@/lib/db";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId(),
    q = new URL(req.url).searchParams;
  const page = Number(q.get("page") || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    return Response.json({ error: "Invalid page." }, { status: 400 });
  const logs = db
    .prepare(
      "SELECT action,resource,created FROM audit WHERE workspace=? ORDER BY id DESC LIMIT 50 OFFSET ?",
    )
    .all(ws, (page - 1) * 50);
  const queue = db
    .prepare(
      "SELECT status,COUNT(*) AS count,MIN(created) AS oldest FROM jobs WHERE workspace=? GROUP BY status",
    )
    .all(ws);
  const heartbeat = db
    .prepare("SELECT updated FROM runtime_state WHERE id='delivery-worker'")
    .get() as { updated: string } | undefined;
  return Response.json({
    logs,
    queue,
    activity: activity(ws),
    page,
    worker: {
      lastSeen: heartbeat?.updated || null,
      healthy: heartbeat
        ? Date.now() - Date.parse(heartbeat.updated) < 120000
        : false,
    },
  });
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId();
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: "Expected a JSON object." }, { status: 400 });

  // Resolve an uncertain result by recording evidence, never enqueue it again.
  if (
    !["sent", "cancelled"].includes(body.outcome) ||
    typeof body.note !== "string" ||
    !body.note.trim() ||
    body.note.length > 500
  )
    return Response.json(
      {
        error:
          "Choose the verified outcome and provide a review note (1–500 characters). Do not include credentials.",
      },
      { status: 400 },
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db
      .prepare(
        "UPDATE jobs SET status=?,error=? WHERE workspace=? AND id=? AND status='review'",
      )
      .run(
        body.outcome,
        `Reviewed: ${body.note.trim()}`,
        ws,
        String(body.id || ""),
      );
    if (!result.changes) {
      db.exec("ROLLBACK");
      return Response.json(
        { error: "Review item not found or already resolved." },
        { status: 409 },
      );
    }
    db.prepare(
      "INSERT INTO audit(workspace,action,resource,created) VALUES(?,?,?,?)",
    ).run(
      ws,
      `delivery.review.${body.outcome}`,
      body.id,
      new Date().toISOString(),
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return Response.json({ ok: true });
}
