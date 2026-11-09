import { cookies } from "next/headers";
import { guard, workspaceId } from "@/lib/auth";
import { db, channels, saveChannel, audit } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/security";
import { graph } from "@/lib/meta";
import type { Candidate, Platform, Channel } from "@/lib/types";
async function pendingPages() {
  const key = (await cookies()).get("mc_pages")?.value;
  if (!key) return null;
  const row = db
    .prepare(
      "SELECT data FROM pending WHERE id=? AND expires>? AND workspace=?",
    )
    .get(`pages:${key}`, Date.now(), await workspaceId()) as
    { data: string } | undefined;
  return row
    ? {
        key,
        ...(JSON.parse(decrypt(row.data)) as {
          platform: Platform;
          pages: Candidate[];
        }),
      }
    : null;
}
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const data = await pendingPages();
  if (!data)
    return Response.json(
      { error: "Connection expired. Start again." },
      { status: 410 },
    );
  return Response.json({
    platform: data.platform,
    pages: data.pages.map((p) => ({
      id: p.id,
      name: p.name,
      instagram: p.instagram,
    })),
  });
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const data = await pendingPages();
  if (!data)
    return Response.json(
      { error: "Connection expired. Start again." },
      { status: 410 },
    );
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const p = data.pages.find((p) => p.id === body?.pageId);
  if (!p)
    return Response.json(
      { error: "Select an authorized Page." },
      { status: 400 },
    );
  const ws = await workspaceId();
  const accountId = data.platform === "instagram" ? p.instagram!.id : p.id;
  try {
    // Facebook Login subscribes the linked PAGE (not the Instagram ID).
    // Preserve subscriptions if both channels use this Page.
    const cid = `${data.platform}:${accountId}`;
    const existing = db
      .prepare("SELECT workspace FROM channels WHERE id=?")
      .get(cid) as { workspace: string } | undefined;
    if (existing && existing.workspace !== ws)
      return Response.json(
        {
          error:
            "This account is already connected to another workspace. Disconnect it there first.",
        },
        { status: 409 },
      );
    const platforms = new Set([
      data.platform,
      ...(
        db
          .prepare(
            "SELECT json_extract(data,'$.platform') AS platform FROM channels WHERE json_extract(data,'$.pageId')=?",
          )
          .all(p.id) as { platform: Platform }[]
      ).map((c) => c.platform),
    ]);
    const fields = [
      ...(platforms.has("facebook") ? ["feed"] : []),
      ...(platforms.has("instagram") ? ["comments"] : []),
    ];
    const subscription = await graph(
      `${p.id}/subscribed_apps`,
      p.token,
      "POST",
      {
        subscribed_fields: fields,
      },
    );
    if (subscription.success !== true)
      throw new Error(
        "Meta did not confirm the webhook subscription. Retry authorization; existing saved connections are retained.",
      );
    const previous = channels(ws).find((c) => c.id === cid);
    const c: Channel = {
      id: `${data.platform}:${accountId}`,
      platform: data.platform,
      accountId,
      pageId: p.id,
      name: p.name,
      username:
        data.platform === "instagram"
          ? p.instagram?.username || p.name
          : p.name,
      enabled: previous?.enabled,
      connectedAt: new Date().toISOString(),
      ...(subscription.success === true
        ? { subscription: { fields, checkedAt: new Date().toISOString() } }
        : {}),
    };
    const saved = saveChannel(c, encrypt(p.token), ws);
    if (!saved.changes)
      return Response.json(
        { error: "This account is already connected to another workspace." },
        { status: 409 },
      );
    db.prepare("DELETE FROM pending WHERE id=? AND workspace=?").run(
      `pages:${data.key}`,
      ws,
    );
    (await cookies()).delete("mc_pages");
    audit(ws, previous ? "channel.reauthorize" : "channel.connect", c.id);
    return Response.json(c);
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof Error ? e.message : "Could not subscribe this account.",
      },
      { status: 502 },
    );
  }
}
