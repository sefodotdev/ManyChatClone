import { db, channels, automations, saveAutomation } from "@/lib/db";
import { guard, workspaceId } from "@/lib/auth";
import { decrypt } from "@/lib/security";
import { graph } from "@/lib/meta";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId();
  const id = new URL(req.url).searchParams.get("media");
  if (!id) return Response.json(channels(ws));
  const c = channels(ws).find((c) => c.id === id);
  if (!c)
    return Response.json({ error: "Account not found." }, { status: 404 });
  try {
    const r = db
      .prepare("SELECT token FROM channels WHERE id=? AND workspace=?")
      .get(c.id, ws) as {
      token: string;
    };
    const result = await graph(
      `${c.accountId}/${c.platform === "instagram" ? "media?fields=id,caption,media_url,thumbnail_url,permalink&limit=30" : "posts?fields=id,message,full_picture,permalink_url&limit=30"}`,
      decrypt(r.token),
    );
    return Response.json(result);
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Could not load posts." },
      { status: 502 },
    );
  }
}
export async function DELETE(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId();
  const id = new URL(req.url).searchParams.get("id");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const a of automations(ws).filter((a) => a.channelId === id))
      saveAutomation(
        {
          ...a,
          status: "paused",
          updatedAt: new Date().toISOString(),
        },
        ws,
      );
    db.prepare("DELETE FROM channels WHERE id=? AND workspace=?").run(
      id || "",
      ws,
    );
    db.prepare(
      "UPDATE jobs SET status='cancelled',error='Account disconnected.' WHERE status='pending' AND json_extract(data,'$.channelId')=? AND workspace=?",
    ).run(id || "", ws);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return Response.json({ ok: true });
}
