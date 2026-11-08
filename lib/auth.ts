import { authProvider, clerkConfigured } from "./auth-config";
import { activeIdentityWorkspace } from "./identity";
import { cookies } from "next/headers";
import { createHmac } from "node:crypto";
import { cache } from "react";
import { db } from "./db";
import { appUrl } from "./security";
export const loginRequired = () =>
  authProvider() === "clerk" ||
  !!process.env.OWNER_PASSWORD ||
  process.env.NODE_ENV === "production" ||
  process.env.ALLOW_SIGNUP === "true";
export type Workspace = { id: string; slug: string; name: string };
export const clerkIdentity = cache(async () => {
  if (authProvider() !== "clerk" || !clerkConfigured()) return null;
  const { auth } = await import("@clerk/nextjs/server");
  const session = await auth({ acceptsToken: "session_token" });
  return session.userId;
});
export const currentWorkspace = cache(async (): Promise<Workspace | null> => {
  if (authProvider() === "clerk") {
    const userId = await clerkIdentity();
    return userId ? activeIdentityWorkspace(userId) : null;
  }
  if (!loginRequired())
    return { id: "owner", slug: "owner", name: "My workspace" };
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
    return null;
  const token = (await cookies()).get("mc_session")?.value;
  if (!token) return null;
  const id = createHmac("sha256", process.env.SESSION_SECRET)
    .update(token)
    .digest("hex");
  const row = db
    .prepare(
      "SELECT w.id,w.slug,w.name FROM sessions s JOIN workspaces w ON w.id=s.workspace WHERE s.id=? AND s.expires>? AND NOT EXISTS (SELECT 1 FROM workspace_memberships m WHERE m.workspace=w.id)",
    )
    .get(id, Date.now()) as Workspace | undefined;
  return row || null;
});
export async function authorized() {
  return !!(await currentWorkspace());
}
export async function workspaceId() {
  const w = await currentWorkspace();
  if (!w) throw new Error("Authentication required.");
  return w.id;
}
export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return (
    !origin ||
    origin === new URL(appUrl()).origin ||
    (process.env.NODE_ENV !== "production" &&
      origin === new URL(request.url).origin)
  );
}
export async function guard(req: Request, mutate = false) {
  if (!(await authorized()))
    return Response.json(
      { error: "Sign in to your workspace to continue." },
      { status: 401 },
    );
  if (mutate && !checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  return null;
}
