import { cookies } from "next/headers";
import { createHmac } from "node:crypto";
import { cache } from "react";
import { db } from "./db";
import { appUrl } from "./security";
export const loginRequired = () =>
  !!process.env.OWNER_PASSWORD ||
  process.env.NODE_ENV === "production" ||
  process.env.ALLOW_SIGNUP === "true";
export type Workspace = { id: string; slug: string; name: string };
export const currentWorkspace = cache(async (): Promise<Workspace | null> => {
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
      "SELECT w.id,w.slug,w.name FROM sessions s JOIN workspaces w ON w.id=s.workspace WHERE s.id=? AND s.expires>?",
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
