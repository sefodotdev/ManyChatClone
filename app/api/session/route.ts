import { authProvider, clerkConfigured } from "@/lib/auth-config";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { checkOrigin } from "@/lib/auth";
import { backend, backendError } from "@/lib/backend";
import { appUrl } from "@/lib/security";
import { clientKey } from "@/lib/passwords";
export async function POST(req: Request) {
  if (authProvider() === "clerk")
    return Response.json(
      { error: "Sign in with an email code or Facebook." },
      { status: 410 },
    );
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json(
      { error: "Enter a valid workspace name and password." },
      { status: 400 },
    );
  try {
    const result = await backend("session.login", "action", {
      ...body,
      client: clientKey(req),
    });
    const res = NextResponse.json({ ok: true, workspace: result.workspace });
    res.cookies.set("mc_session", result.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https:"),
      maxAge: 604800,
      path: "/",
    });
    return res;
  } catch (e) {
    return backendError(e);
  }
}
export async function DELETE(req: Request) {
  if (authProvider() === "clerk") {
    if (!checkOrigin(req))
      return Response.json(
        { error: "Invalid request origin." },
        { status: 403 },
      );
    if (!clerkConfigured())
      return Response.json(
        { error: "Sign-in is unavailable." },
        { status: 503 },
      );
    const { auth, clerkClient } = await import("@clerk/nextjs/server");
    const { userId, sessionId } = await auth({ acceptsToken: "session_token" });
    if (!userId || !sessionId)
      return Response.json({ error: "Sign in to continue." }, { status: 401 });
    await (await clerkClient()).sessions.revokeSession(sessionId);
    const response = NextResponse.json({ ok: true });
    const clerkCookieNames = (await cookies())
      .getAll()
      .map(({ name }) => name)
      .filter((name) => /^__(?:session|client_uat)(?:_|$)/.test(name));
    for (const name of new Set([
      ...clerkCookieNames,
      "mc_session",
      "mc_oauth",
      "mc_account_oauth",
      "mc_pages",
      "__session",
      "__client_uat",
    ]))
      response.cookies.delete(name);
    return response;
  }
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  try {
    await backend("session.logout", "action");
  } catch (e) {
    return backendError(e);
  }
  const res = NextResponse.json({ ok: true });
  for (const name of ["mc_session", "mc_oauth", "mc_account_oauth", "mc_pages"])
    res.cookies.delete(name);
  return res;
}
