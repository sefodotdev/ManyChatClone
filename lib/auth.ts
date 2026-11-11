import { authProvider, clerkConfigured } from "./auth-config";
import { backend } from "./backend";
import { cookies } from "next/headers";
import { cache } from "react";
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
    if (!(await clerkIdentity())) return null;
  } else if (!(await cookies()).get("mc_session")?.value) return null;
  return backend("activeWorkspace");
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
  const workspace = await currentWorkspace();
  if (!workspace)
    return Response.json(
      { error: "Sign in to your workspace to continue." },
      { status: 401 },
    );
  const expectedWorkspace = req.headers.get("X-Workspace-Id");
  if (expectedWorkspace && expectedWorkspace !== workspace.id)
    return Response.json(
      {
        error:
          "Your active workspace changed in another tab. Reload to continue.",
      },
      { status: 409 },
    );
  if (mutate && !checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  return null;
}
