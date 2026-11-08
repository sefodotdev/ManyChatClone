import { clerkIdentity, checkOrigin } from "@/lib/auth";
import {
  identityWorkspaces,
  activeIdentityWorkspace,
  createIdentityWorkspace,
  claimIdentityWorkspace,
  switchIdentityWorkspace,
  WorkspaceAccessError,
} from "@/lib/identity";
import { rateLimit } from "@/lib/accounts";
export async function GET() {
  const userId = await clerkIdentity();
  if (!userId)
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  return Response.json({
    items: identityWorkspaces(userId),
    active: activeIdentityWorkspace(userId),
  });
}
export async function POST(req: Request) {
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const userId = await clerkIdentity();
  if (!userId)
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json(
      { error: "Provide a workspace action." },
      { status: 400 },
    );
  try {
    if (body.action === "create" && typeof body.name === "string") {
      if (rateLimit(`workspace-create:${userId}`, 10, 3600000))
        return Response.json(
          { error: "Too many new workspaces. Try again later." },
          { status: 429 },
        );
      return Response.json(createIdentityWorkspace(userId, body.name));
    }
    if (body.action === "switch" && typeof body.id === "string")
      return Response.json(switchIdentityWorkspace(userId, body.id));
    if (
      body.action === "claim" &&
      typeof body.slug === "string" &&
      typeof body.password === "string"
    ) {
      if (rateLimit(`workspace-claim:${userId}`, 10, 900000))
        return Response.json(
          { error: "Too many attempts. Try again in 15 minutes." },
          { status: 429 },
        );
      return Response.json(
        await claimIdentityWorkspace(userId, body.slug, body.password),
      );
    }
    return Response.json(
      { error: "Invalid workspace action." },
      { status: 400 },
    );
  } catch (error) {
    if (error instanceof WorkspaceAccessError)
      return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
