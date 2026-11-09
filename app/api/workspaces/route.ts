import { clerkIdentity, checkOrigin } from "@/lib/auth";
import { backend, backendError } from "@/lib/backend";
export async function GET() {
  if (!(await clerkIdentity()))
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  try {
    return Response.json(await backend("identity"), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return backendError(e);
  }
}
export async function POST(req: Request) {
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  if (!(await clerkIdentity()))
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json(
      { error: "Provide a workspace action." },
      { status: 400 },
    );
  try {
    const result = await backend(
      body.action === "claim" ? "workspaces.claim" : "workspaces",
      body.action === "claim" ? "action" : "mutation",
      body,
    );
    return Response.json(result.error ? { error: result.error } : result, {
      status: result.status || 200,
    });
  } catch (e) {
    return backendError(e);
  }
}
