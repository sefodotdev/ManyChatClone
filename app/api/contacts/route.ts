import { csvDocument } from "@/lib/export";
import { guard, workspaceId } from "@/lib/auth";
import { contactById, contacts, workspaceSettings } from "@/lib/contacts";
import { formatDate } from "@/lib/format";
import { db, audit } from "@/lib/db";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId(),
    q = new URL(req.url).searchParams,
    id = q.get("id");
  if (id) {
    const row = db
      .prepare("SELECT id FROM contacts WHERE workspace=? AND id=?")
      .get(ws, id);
    if (!row)
      return Response.json({ error: "Contact not found." }, { status: 404 });
    return Response.json({
      contact: contactById(ws, id),
      runs: db
        .prepare(
          "SELECT r.id,r.automation_id AS automationId,r.revision_id AS revisionId,r.created FROM runs r WHERE workspace=? AND contact_id=? ORDER BY created DESC LIMIT 100",
        )
        .all(ws, id),
    });
  }
  if (q.get("format") === "csv") {
    const timezone = workspaceSettings(ws).timezone;
    const rows = db
      .prepare(
        `SELECT c.*,COALESCE((SELECT GROUP_CONCAT(t.name,', ') FROM contact_tags ct JOIN tags t ON t.id=ct.tag_id AND t.workspace=ct.workspace WHERE ct.workspace=c.workspace AND ct.contact_id=c.id),'') AS tags FROM contacts c WHERE c.workspace=? ORDER BY c.created,c.id LIMIT 10001`,
      )
      .all(ws) as Record<string, string>[];
    if (rows.length > 10000)
      return Response.json(
        {
          error:
            "Export is limited to 10,000 contacts per workspace in this release.",
        },
        { status: 409 },
      );
    const csv = csvDocument([
      [
        "ID",
        "Name",
        "Channel",
        "Account ID",
        "Person ID",
        "Subscription",
        "Tags",
        "First observed (UTC)",
        "Last observed (UTC)",
        `First observed (workspace: ${timezone})`,
        `Last observed (workspace: ${timezone})`,
      ],
      ...rows.map((r) => [
        r.id,
        r.name,
        r.platform,
        r.account_id,
        r.author_id,
        r.subscription,
        r.tags,
        r.created,
        r.updated,
        formatDate(r.created, timezone),
        formatDate(r.updated, timezone),
      ]),
    ]);
    audit(ws, "contacts.export", String(rows.length));
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="contacts.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  const page = Number(q.get("page") || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    return Response.json({ error: "Invalid page." }, { status: 400 });
  return Response.json(
    contacts(
      ws,
      (q.get("search") || "").slice(0, 100),
      page,
      q.get("tag") || "",
    ),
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

  if (typeof body.id !== "string" || typeof body.tagId !== "string")
    return Response.json(
      { error: "Provide contact and tag IDs." },
      { status: 400 },
    );
  if (
    !db
      .prepare("SELECT id FROM contacts WHERE workspace=? AND id=?")
      .get(ws, String(body.id || ""))
  )
    return Response.json({ error: "Contact not found." }, { status: 404 });
  if (
    !db
      .prepare("SELECT id FROM tags WHERE workspace=? AND id=?")
      .get(ws, String(body.tagId || ""))
  )
    return Response.json({ error: "Tag not found." }, { status: 404 });
  if (typeof body.remove !== "boolean")
    return Response.json(
      { error: "Specify whether to remove the tag." },
      { status: 400 },
    );
  if (body.remove)
    db.prepare(
      "DELETE FROM contact_tags WHERE workspace=? AND contact_id=? AND tag_id=?",
    ).run(ws, body.id, body.tagId);
  else
    db.prepare("INSERT OR IGNORE INTO contact_tags VALUES(?,?,?)").run(
      ws,
      body.id,
      body.tagId,
    );
  audit(ws, body.remove ? "contact.untag" : "contact.tag", body.id);
  return Response.json({ ok: true });
}
