import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authorized } from "@/lib/auth";
import { appUrl, equal } from "@/lib/security";
import { backend } from "@/lib/backend";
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
  if (!state || !expected || !equal(state, expected))
    return finish("Connection expired or invalid. Please try again.");
  try {
    const { key } = await backend("oauth.exchange", "action", {
      state,
      code: url.searchParams.get("code") || "",
      cancelled: url.searchParams.has("error"),
    });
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
