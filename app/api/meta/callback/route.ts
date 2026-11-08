import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { authorized, workspaceId } from "@/lib/auth";
import { appUrl, encrypt, equal } from "@/lib/security";
import { exchangeCode, discoverPages } from "@/lib/meta";
import { db } from "@/lib/db";
export async function GET(req: Request) {
  const url = new URL(req.url),
    jar = await cookies(),
    state = url.searchParams.get("state") || "",
    expected = jar.get("mc_oauth")?.value || "";
  const finish = (error: string) => {
    const r = NextResponse.redirect(
      `${appUrl()}/settings/channels?error=${encodeURIComponent(error)}`,
    );
    r.cookies.delete("mc_oauth");
    return r;
  };
  if (!(await authorized()))
    return finish("Sign in and reconnect your account.");
  const ws = await workspaceId();
  if (!state || !expected || !equal(state, expected))
    return finish("Connection expired or invalid. Please try again.");
  const pending = db
    .prepare(
      "DELETE FROM pending WHERE id=? AND expires>? AND workspace=? RETURNING data",
    )
    .get(`state:${state}`, Date.now(), ws) as { data: string } | undefined;
  if (!pending) return finish("Connection expired. Please try again.");
  if (url.searchParams.has("error"))
    return finish(
      "Connection cancelled. You can reconnect whenever you are ready.",
    );
  const code = url.searchParams.get("code");
  if (!code) return finish("Meta did not return an authorization code.");
  try {
    const platform = JSON.parse(pending.data).platform;
    const pages = await discoverPages(await exchangeCode(code));
    const eligible =
      platform === "instagram" ? pages.filter((p) => p.instagram?.id) : pages;
    if (!eligible.length)
      return finish(
        platform === "instagram"
          ? "No eligible Instagram accounts found. Link a professional Instagram account to a Facebook Page you manage."
          : "No Facebook Pages found. Grant access to at least one Page you manage.",
      );
    const key = randomBytes(32).toString("hex");
    db.prepare(
      "INSERT INTO pending(id,data,expires,workspace) VALUES(?,?,?,?)",
    ).run(
      `pages:${key}`,
      encrypt(JSON.stringify({ platform, pages: eligible })),
      Date.now() + 600000,
      ws,
    );
    const res = NextResponse.redirect(`${appUrl()}/settings/channels?choose=1`);
    res.cookies.delete("mc_oauth");
    res.cookies.set("mc_pages", key, {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https:"),
      maxAge: 600,
      path: "/",
    });
    return res;
  } catch (e) {
    return finish(
      e instanceof Error
        ? e.message
        : "Meta connection failed. Please try again.",
    );
  }
}
