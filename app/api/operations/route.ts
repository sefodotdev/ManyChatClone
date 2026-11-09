import { guard, workspaceId, clerkIdentity } from "@/lib/auth";
import {
  cancelPending,
  deliveryDetail,
  operationHistory,
  OperationError,
  resolveDelivery,
} from "@/lib/operations";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const ws = await workspaceId(),
    q = new URL(req.url).searchParams;
  try {
    return Response.json(
      q.has("id") ? deliveryDetail(ws, q.get("id")!) : operationHistory(ws, q),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    if (e instanceof OperationError)
      return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: "Expected a JSON object." }, { status: 400 });
  const ws = await workspaceId(),
    actor = (await clerkIdentity()) || "Workspace operator (legacy access)";
  try {
    return Response.json(
      body.action === "cancel"
        ? cancelPending(ws, body.ids, actor)
        : resolveDelivery(
            ws,
            String(body.id || ""),
            body.outcome,
            body.note,
            actor,
          ),
    );
  } catch (e) {
    if (e instanceof OperationError)
      return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
