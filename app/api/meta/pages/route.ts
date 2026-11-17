import { cookies } from "next/headers";
import { authorizeRequest } from "@/lib/auth";
import { workspaceScope } from "@/lib/workspace-scope";
import { backend, backendError } from "@/lib/backend";
export async function GET(req: Request) {
  const authorization = await authorizeRequest(req);
  if (authorization.denied) return authorization.denied;
  try {
    return Response.json(
      await workspaceScope.run(authorization.workspace.id, async () =>
        backend("oauth.pages", "action", {
          key: (await cookies()).get("mc_pages")?.value || "",
        }),
      ),
    );
  } catch (e) {
    return backendError(e);
  }
}
export async function POST(req: Request) {
  const authorization = await authorizeRequest(req, true);
  if (authorization.denied) return authorization.denied;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  try {
    const result = await workspaceScope.run(
      authorization.workspace.id,
      async () =>
        backend("oauth.select", "action", {
          key: (await cookies()).get("mc_pages")?.value || "",
          pageId: body.pageId,
        }),
    );
    (await cookies()).delete("mc_pages");
    return Response.json(result);
  } catch (e) {
    return backendError(e);
  }
}
