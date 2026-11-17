import { authProvider, clerkConfigured } from "./auth-config";
import { requestWorkspace } from "./operation-server";
import { cookies } from "next/headers";
import { cache } from "react";
import { appUrl } from "./security";
import { backendError } from "./backend";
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
  return requestWorkspace();
});
export async function authorized() {
  return !!(await currentWorkspace());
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
export async function authorizeRequest(
  req: Request,
  mutate = false,
): Promise<
  { workspace: Workspace; denied: null } | { workspace: null; denied: Response }
> {
  let workspace: Workspace | null;
  try {
    workspace = await currentWorkspace();
  } catch (error) {
    return { workspace: null, denied: backendError(error) };
  }
  if (!workspace)
    return {
      workspace: null,
      denied: Response.json(
        { error: "Sign in to your workspace to continue." },
        { status: 401 },
      ),
    };
  const expectedWorkspace = req.headers.get("X-Workspace-Id");
  if (expectedWorkspace && expectedWorkspace !== workspace.id)
    return {
      workspace: null,
      denied: Response.json(
        {
          error:
            "Your active workspace changed in another tab. Reload to continue.",
        },
        { status: 409 },
      ),
    };
  if (mutate && !checkOrigin(req))
    return {
      workspace: null,
      denied: Response.json(
        { error: "Invalid request origin." },
        { status: 403 },
      ),
    };
  return { workspace, denied: null };
}
export async function guard(req: Request, mutate = false) {
  return (await authorizeRequest(req, mutate)).denied;
}
