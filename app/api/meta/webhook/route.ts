import { validSignature, equal } from "@/lib/security";
import { backend } from "@/lib/backend";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams,
    token = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (
    q.get("hub.mode") === "subscribe" &&
    token &&
    equal(q.get("hub.verify_token") || "", token)
  )
    return new Response(q.get("hub.challenge") || "", { status: 200 });
  return new Response("Verification failed", { status: 403 });
}
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 1000000)
    return new Response("Payload too large", { status: 413 });
  if (!validSignature(raw, req.headers.get("x-hub-signature-256")))
    return new Response("Invalid signature", { status: 401 });
  try {
    await backend("webhook", "action", {
      raw,
      signature: req.headers.get("x-hub-signature-256") || "",
    });
    return Response.json({ received: true });
  } catch {
    return new Response("Could not persist webhook", { status: 500 });
  }
}
