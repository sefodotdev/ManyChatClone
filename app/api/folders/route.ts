import { randomUUID } from "node:crypto";
import { guard, workspaceId } from "@/lib/auth";
import { db, automations, saveAutomation, audit } from "@/lib/db";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return Response.json(
    db
      .prepare("SELECT id,name FROM folders WHERE workspace=? ORDER BY name")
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
  if (!name || name.length > 100)
    return Response.json(
      { error: "Use a folder name between 1 and 100 characters." },
      { status: 400 },
    );
  if (
    body.id &&
    !db
      .prepare("SELECT id FROM folders WHERE workspace=? AND id=?")
      .get(ws, String(body.id))
  )
    return Response.json({ error: "Folder not found." }, { status: 404 });
  const folder = { id: body.id || randomUUID(), name };
  try {
    db.prepare(
      "INSERT INTO folders VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name WHERE folders.workspace=excluded.workspace",
    ).run(folder.id, ws, name);
  } catch {
    return Response.json(
      { error: "A folder with this name already exists." },
      { status: 409 },
    );
  }
  audit(ws, "folder.save", folder.id);
  return Response.json(folder);
}
export async function DELETE(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId(),
    id = new URL(req.url).searchParams.get("id") || "";
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const a of automations(ws).filter((a) => a.folderId === id))
      saveAutomation({ ...a, folderId: "" }, ws);
    db.prepare("DELETE FROM folders WHERE workspace=? AND id=?").run(ws, id);
    audit(ws, "folder.delete", id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return Response.json({ ok: true });
}
