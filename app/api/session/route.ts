import { authProvider, clerkConfigured } from "@/lib/auth-config";
import { NextResponse } from "next/server";
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { guard, checkOrigin } from "@/lib/auth";
import { appUrl, equal } from "@/lib/security";
import {
  signupEnabled,
  normalizeWorkspace,
  validWorkspace,
  createWorkspace,
  verifyPassword,
  rateLimit,
  clientKey,
} from "@/lib/accounts";
export async function POST(req: Request) {
  if (authProvider() === "clerk")
    return Response.json(
      { error: "Sign in with an email code or Facebook." },
      { status: 410 },
    );
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    return Response.json(
      { error: "Workspace access is not configured." },
      { status: 503 },
    );
  const body = await req.json().catch(() => null),
    slug = normalizeWorkspace(body?.workspace || "owner");
  if (
    !body ||
    typeof body.password !== "string" ||
    body.password.length > 200 ||
    slug.length > 40
  )
    return Response.json(
      { error: "Enter a valid workspace name and password." },
      { status: 400 },
    );
  const ip = clientKey(req),
    register = body.mode === "register";
  let workspace: string;
  if (register) {
    if (!signupEnabled())
      return Response.json(
        { error: "New workspace registration is currently closed." },
        { status: 403 },
      );
    if (
      rateLimit(`signup:${ip}`, 10, 3600000) ||
      rateLimit("signup:global", 100, 3600000)
    )
      return Response.json(
        { error: "Too many signups. Please try again later." },
        { status: 429 },
      );
    if (!validWorkspace(slug))
      return Response.json(
        {
          error:
            "Use 3–40 lowercase letters, numbers, or hyphens for your workspace name. “owner” is reserved.",
        },
        { status: 400 },
      );
    if (body.password.length < 12)
      return Response.json(
        { error: "Choose a password of at least 12 characters." },
        { status: 400 },
      );
    if (db.prepare("SELECT id FROM workspaces WHERE slug=?").get(slug))
      return Response.json(
        { error: "That workspace name is already taken." },
        { status: 409 },
      );
    try {
      workspace = (await createWorkspace(slug, body.password)).id;
    } catch {
      return Response.json(
        { error: "That workspace name is already taken." },
        { status: 409 },
      );
    }
  } else {
    if (rateLimit(`login:${ip}:${slug}`, 10, 900000))
      return Response.json(
        { error: "Too many attempts. Please try again in 15 minutes." },
        { status: 429 },
      );
    const row = db
      .prepare("SELECT id,salt,password_hash FROM workspaces WHERE slug=?")
      .get(slug) as
      { id: string; salt: string; password_hash: string } | undefined;
    let valid = false;
    if (row?.id === "owner")
      valid =
        !!process.env.OWNER_PASSWORD &&
        process.env.OWNER_PASSWORD.length >= 12 &&
        equal(body.password, process.env.OWNER_PASSWORD);
    else {
      const ok = await verifyPassword(
        body.password,
        row?.salt || "missing-workspace",
        row?.password_hash || "0".repeat(128),
      );
      valid = !!row && ok;
    }
    if (
      row &&
      db
        .prepare("SELECT user_id FROM workspace_memberships WHERE workspace=?")
        .get(row.id)
    )
      valid = false;
    if (!valid || !row)
      return Response.json(
        { error: "Incorrect workspace name or password." },
        { status: 401 },
      );
    workspace = row.id;
    db.prepare("DELETE FROM limits WHERE id=?").run(`login:${ip}:${slug}`);
  }
  const token = randomBytes(32).toString("hex"),
    id = createHmac("sha256", secret).update(token).digest("hex");
  db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
  db.prepare("INSERT INTO sessions(id,expires,workspace) VALUES(?,?,?)").run(
    id,
    Date.now() + 604800000,
    workspace,
  );
  const res = NextResponse.json({ ok: true, workspace: slug });
  res.cookies.set("mc_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().startsWith("https:"),
    maxAge: 604800,
    path: "/",
  });
  return res;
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
      "mc_pages",
      "__session",
      "__client_uat",
    ]))
      response.cookies.delete(name);
    return response;
  }
  const denied = await guard(req, true);
  if (denied) return denied;
  const token = (await cookies()).get("mc_session")?.value;
  if (token && process.env.SESSION_SECRET)
    db.prepare("DELETE FROM sessions WHERE id=?").run(
      createHmac("sha256", process.env.SESSION_SECRET)
        .update(token)
        .digest("hex"),
    );
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("mc_session");
  res.cookies.delete("mc_oauth");
  res.cookies.delete("mc_pages");
  return res;
}
