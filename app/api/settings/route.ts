import { guard, workspaceId } from "@/lib/auth";
import { workspaceSettings } from "@/lib/contacts";
import { db, audit } from "@/lib/db";
export async function GET(req: Request) {
  const denied = await guard(req);
  return denied || Response.json(workspaceSettings(await workspaceId()));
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

  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 100 ||
    typeof body.timezone !== "string" ||
    typeof body.collapsedNav !== "boolean"
  )
    return Response.json(
      {
        error:
          "Provide a workspace name, valid timezone and navigation preference.",
      },
      { status: 400 },
    );
  try {
    new Intl.DateTimeFormat("en", { timeZone: body.timezone }).format();
  } catch {
    return Response.json(
      { error: "Select a valid IANA timezone." },
      { status: 400 },
    );
  }
  const settings = {
    name: body.name.trim(),
    timezone: body.timezone,
    collapsedNav: body.collapsedNav,
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "INSERT INTO workspace_settings VALUES(?,?) ON CONFLICT(workspace) DO UPDATE SET data=excluded.data",
    ).run(ws, JSON.stringify(settings));
    db.prepare("UPDATE workspaces SET name=? WHERE id=?").run(
      settings.name,
      ws,
    );
    audit(ws, "workspace.settings", ws);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return Response.json(settings);
}
