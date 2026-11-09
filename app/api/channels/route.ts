import {
  db,
  channels,
  automations,
  saveAutomation,
  liveAutomation,
  audit,
} from "@/lib/db";
import { guard, workspaceId } from "@/lib/auth";
import { decrypt } from "@/lib/security";
import { graph } from "@/lib/meta";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId();
  const query = new URL(req.url).searchParams;
  const id = query.get("media");
  const cursor = query.get("after") || "";
  if (cursor.length > 2000)
    return Response.json(
      { error: "Invalid publication cursor." },
      { status: 400 },
    );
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
    const result = await graph<{
      data: unknown[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(
      `${c.accountId}/${c.platform === "instagram" ? "media?fields=id,caption,media_url,thumbnail_url,permalink,timestamp&limit=30" : "posts?fields=id,message,full_picture,permalink_url,created_time&limit=30"}${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
      decrypt(r.token),
    );
    return Response.json({
      data: result.data,
      after: result.paging?.next ? result.paging.cursors?.after || null : null,
    });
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
  if (!channels(ws).some((c) => c.id === id))
    return Response.json({ error: "Account not found." }, { status: 404 });
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const a of automations(ws).filter(
      (a) => liveAutomation(a).channelId === id || a.channelId === id,
    ))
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
    audit(ws, "channel.remove", id!);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return Response.json({ ok: true });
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

  const c = channels(ws).find((c) => c.id === body.id);
  if (!c)
    return Response.json({ error: "Account not found." }, { status: 404 });
  if (!["check", "enable", "disable"].includes(body.action))
    return Response.json({ error: "Unknown channel action." }, { status: 400 });
  if (body.action === "check") {
    const secret = db
      .prepare("SELECT token FROM channels WHERE workspace=? AND id=?")
      .get(ws, c.id) as { token: string };
    try {
      const identity = await graph<{ id: string }>(
        `${c.accountId}?fields=id`,
        decrypt(secret.token),
      );
      if (identity.id !== c.accountId)
        throw new Error(
          "Meta returned a different account identity. Reconnect this account.",
        );
      c.health = "healthy";
      c.healthMessage =
        "Meta accepted an identity read. This check does not verify messaging permission or recipient delivery.";
    } catch (error) {
      c.health = "error";
      c.healthMessage =
        error instanceof Error
          ? error.message
          : "Connection check failed. Reconnect this account.";
    }
    c.checkedAt = new Date().toISOString();
  } else c.enabled = body.action === "enable";
  db.exec("BEGIN IMMEDIATE");
  try {
    // A provider check awaits network I/O. Preserve any disable/reauthorization
    // that happened during that wait rather than writing a stale channel back.
    const fresh = channels(ws).find((channel) => channel.id === c.id);
    if (!fresh) {
      db.exec("ROLLBACK");
      return Response.json(
        { error: "Connection was removed during the check." },
        { status: 409 },
      );
    }
    if (body.action === "check" && fresh.connectedAt !== c.connectedAt) {
      db.exec("ROLLBACK");
      return Response.json(
        {
          error:
            "Connection changed during the check. Check the refreshed connection again.",
        },
        { status: 409 },
      );
    }
    const updated =
      body.action === "check"
        ? {
            ...fresh,
            health: c.health,
            healthMessage: c.healthMessage,
            checkedAt: c.checkedAt,
          }
        : { ...fresh, enabled: body.action === "enable" };
    db.prepare("UPDATE channels SET data=? WHERE workspace=? AND id=?").run(
      JSON.stringify(updated),
      ws,
      c.id,
    );
    if (body.action === "disable") {
      for (const a of automations(ws).filter(
        (a) => liveAutomation(a).channelId === c.id,
      ))
        saveAutomation(
          { ...a, status: "paused", updatedAt: new Date().toISOString() },
          ws,
        );
      db.prepare(
        "UPDATE jobs SET status='cancelled',error='Channel disabled.' WHERE workspace=? AND json_extract(data,'$.channelId')=? AND status='pending'",
      ).run(ws, c.id);
    }
    audit(ws, `channel.${body.action}`, c.id);
    db.exec("COMMIT");
    return Response.json(updated);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
