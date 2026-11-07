import { randomUUID } from "node:crypto";
import { db, automations, channels, saveAutomation } from "@/lib/db";
import { guard, workspaceId } from "@/lib/auth";
import { automationSchema } from "@/lib/automation";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const denied = await guard(req);
  return denied || Response.json(automations(await workspaceId()));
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
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  const a = parsed.data,
    old = automations(ws).find((x) => x.id === a.id);
  if (a.id && !old)
    return Response.json({ error: "Automation not found." }, { status: 404 });
  if (a.status === "active") {
    const c = channels(ws).find(
      (c) => c.id === a.channelId && c.platform === a.platform,
    );
    if (!c)
      return Response.json(
        { error: "Connect an account and select it before going live." },
        { status: 409 },
      );
    const conflict = automations(ws).find(
      (x) =>
        x.id !== a.id &&
        x.status === "active" &&
        x.channelId === a.channelId &&
        (!x.postId || !a.postId || x.postId === a.postId),
    );
    if (conflict)
      return Response.json(
        {
          error: `Pause “${conflict.name}” first. Its post selection overlaps this automation.`,
        },
        { status: 409 },
      );
  }
  const now = new Date().toISOString();
  const result = {
    ...a,
    id: a.id || randomUUID(),
    createdAt: old?.createdAt || now,
    updatedAt: now,
  };
  saveAutomation(result, ws);
  return Response.json(result);
}
export async function DELETE(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const ws = await workspaceId();
  const id = new URL(req.url).searchParams.get("id");
  db.prepare("DELETE FROM automations WHERE id=? AND workspace=?").run(
    id || "",
    ws,
  );
  db.prepare(
    "UPDATE jobs SET status='cancelled',error='Automation deleted.' WHERE status='pending' AND json_extract(data,'$.automationId')=? AND workspace=?",
  ).run(id || "", ws);
  return Response.json({ ok: true });
}
