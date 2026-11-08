import { randomUUID } from "node:crypto";
import { guard, workspaceId } from "@/lib/auth";
import { db, audit } from "@/lib/db";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return Response.json(
    db
      .prepare(
        "SELECT t.id,t.name,(SELECT COUNT(*) FROM contact_tags ct WHERE ct.workspace=t.workspace AND ct.tag_id=t.id) AS usage FROM tags t WHERE workspace=? ORDER BY name",
      )
      .all(await workspaceId()),
  );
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

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 60)
    return Response.json(
      { error: "Use a tag name between 1 and 60 characters." },
      { status: 400 },
    );
  const tag = { id: randomUUID(), name };
  const saved = db
    .prepare("INSERT OR IGNORE INTO tags VALUES(?,?,?)")
    .run(tag.id, ws, name);
  if (!saved.changes)
    return Response.json(
      { error: "A tag with this name already exists." },
      { status: 409 },
    );
  audit(ws, "tag.create", tag.id);
  return Response.json(tag);
}
export async function DELETE(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId(),
    id = new URL(req.url).searchParams.get("id") || "";
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM contact_tags WHERE workspace=? AND tag_id=?").run(
      ws,
      id,
    );
    db.prepare("DELETE FROM tags WHERE workspace=? AND id=?").run(ws, id);
    audit(ws, "tag.delete", id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return Response.json({ ok: true });
}
