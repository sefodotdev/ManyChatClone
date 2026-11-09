import { cookies } from "next/headers";
import { guard } from "@/lib/auth";
import { backend, backendError } from "@/lib/backend";
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  try {
    return Response.json(
      await backend("oauth.pages", "action", {
        key: (await cookies()).get("mc_pages")?.value || "",
      }),
    );
  } catch (e) {
    return backendError(e);
  }
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  try {
    const result = await backend("oauth.select", "action", {
      key: (await cookies()).get("mc_pages")?.value || "",
      pageId: body.pageId,
    });
    (await cookies()).delete("mc_pages");
    return Response.json(result);
  } catch (e) {
    return backendError(e);
  }
}
