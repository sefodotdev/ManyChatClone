import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { currentWorkspace, clerkIdentity } from "@/lib/auth";
import { appUrl, equal } from "@/lib/security";
import { workspaceScope } from "@/lib/workspace-scope";
import { backend, backendError } from "@/lib/backend";
export async function GET(req: Request) {
  const url = new URL(req.url),
    jar = await cookies(),
    state = url.searchParams.get("state") || "",
    expected = jar.get("mc_oauth")?.value || "";
  const accountLevel = jar.get("mc_account_oauth")?.value === "1";
  const platform = jar.get("mc_oauth_platform")?.value;
  const finish = (error: string) => {
    const r = NextResponse.redirect(
      `${appUrl()}${accountLevel ? "/account/new" : "/settings/channels"}?${accountLevel && (platform === "instagram" || platform === "facebook") ? `platform=${platform}&` : ""}error=${encodeURIComponent(error)}`,
    );
    r.cookies.delete("mc_oauth");
    r.cookies.delete("mc_account_oauth");
    r.cookies.delete("mc_oauth_platform");
    return r;
  };
  const workspace = accountLevel ? null : await currentWorkspace();
  if (!(accountLevel ? await clerkIdentity() : workspace))
    return finish("Sign in and reconnect your account.");
  if (!state || !expected || !equal(state, expected))
    return finish("Connection expired or invalid. Please try again.");
  try {
    if (accountLevel) {
      const result = await backend("account.oauth.exchange", "action", {
        state,
        code: url.searchParams.get("code") || "",
        cancelled: url.searchParams.has("error"),
      });
      if (result.reconnected || result.connected) {
        const res = NextResponse.redirect(new URL("/", appUrl()));
        res.cookies.delete("mc_oauth");
        res.cookies.delete("mc_account_oauth");
        res.cookies.delete("mc_oauth_platform");
        return res;
      }
      const target = new URL("/account/new", appUrl());
      target.searchParams.set("platform", result.platform);
      target.searchParams.set("authorized", "1");
      if (result.chooseAccount) target.searchParams.set("method", "facebook");
      if (result.reconnectId)
        target.searchParams.set("reconnect", result.reconnectId);
      // Only fixed, token-free warnings produced by discovery enter the redirect.
      if (result.warnings?.length)
        target.searchParams.set("notice", result.warnings.join(" "));
      const res = NextResponse.redirect(target);
      res.cookies.delete("mc_oauth");
      res.cookies.delete("mc_account_oauth");
      res.cookies.delete("mc_oauth_platform");
      return res;
    }
    const { key } = await workspaceScope.run(workspace!.id, () =>
      backend("oauth.exchange", "action", {
        state,
        code: url.searchParams.get("code") || "",
        cancelled: url.searchParams.has("error"),
      }),
    );
    const res = NextResponse.redirect(`${appUrl()}/settings/channels?choose=1`);
    res.cookies.delete("mc_oauth");
    res.cookies.delete("mc_oauth_platform");
    res.cookies.set("mc_pages", key, {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https:"),
      maxAge: 600,
      path: "/",
    });
    return res;
  } catch (e) {
    const { error } = await backendError(e).json();
    return finish(error);
  }
}
