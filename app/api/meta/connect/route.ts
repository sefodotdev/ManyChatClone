import { NextResponse } from "next/server";
import { authorizeRequest, clerkIdentity } from "@/lib/auth";
import { setupMissing, appUrl } from "@/lib/security";
import { callbackUrl } from "@/lib/meta";
import { workspaceScope } from "@/lib/workspace-scope";
import { backend, backendError } from "@/lib/backend";
import { metaLoginParameters } from "@/lib/meta-connection";
export async function GET(req: Request) {
  const accountLevel = new URL(req.url).searchParams.get("account") === "1";
  const reconnectId =
    new URL(req.url).searchParams.get("reconnect") || undefined;
  const platform =
    new URL(req.url).searchParams.get("platform") === "facebook"
      ? "facebook"
      : "instagram";
  const requestedMethod = new URL(req.url).searchParams.get("method");
  const method =
    accountLevel && platform === "instagram" && requestedMethod !== "facebook"
      ? "instagram_unified"
      : "facebook";
  const canonical = new URL(appUrl());
  const requestHost = req.headers.get("host") || new URL(req.url).host;
  if (canonical.protocol === "https:" && requestHost !== canonical.host) {
    // Begin authorization on the callback host so the Clerk session and OAuth
    // state cookies stay on one origin. Redirect to the protected product page
    // first; a new browser origin may need to establish its sign-in session.
    return NextResponse.redirect(
      new URL(
        accountLevel
          ? `/account/new?platform=${platform}${reconnectId ? `&reconnect=${encodeURIComponent(reconnectId)}` : ""}`
          : `/settings/channels/connect/${platform}`,
        canonical,
      ),
    );
  }
  const authorization = accountLevel ? null : await authorizeRequest(req);
  const denied = accountLevel
    ? !(await clerkIdentity())
      ? Response.json(
          { error: "Sign in to your account to continue." },
          { status: 401 },
        )
      : null
    : authorization?.denied;
  if (denied) return denied;
  // A labeled Instagram choice must never silently start Facebook/Page login.
  // This newer Meta app supports Unified Login, not the older direct IG API.
  if (
    accountLevel &&
    platform === "instagram" &&
    (requestedMethod === "instagram" ||
      (method === "instagram_unified" &&
        !process.env.META_INSTAGRAM_LOGIN_CONFIG_ID))
  ) {
    const target = new URL("/account/new", appUrl());
    target.searchParams.set("platform", platform);
    if (reconnectId) target.searchParams.set("reconnect", reconnectId);
    target.searchParams.set(
      "error",
      requestedMethod === "instagram"
        ? "Direct Instagram login is unavailable for this app. Use Connect Via Meta or Meta Business Suite."
        : "Meta connection is not configured yet. Use Meta Business Suite to connect through a Facebook Page.",
    );
    return NextResponse.redirect(target);
  }
  if (setupMissing().length)
    return NextResponse.redirect(
      `${appUrl()}${accountLevel ? "/account/new" : "/settings/channels"}?setup=1`,
    );
  let state: string;
  try {
    const result = await workspaceScope.run(
      authorization?.workspace?.id || "",
      () =>
        backend(
          accountLevel ? "account.oauth.start" : "oauth.start",
          "action",
          {
            platform,
            method,
            ...(accountLevel && reconnectId ? { reconnectId } : {}),
          },
        ),
    );
    if (result.error)
      return Response.json({ error: result.error }, { status: result.status });
    state = result.state;
  } catch (e) {
    return backendError(e);
  }
  const url = new URL(
    `https://www.facebook.com/${process.env.META_API_VERSION}/dialog/oauth`,
  );
  url.search = new URLSearchParams({
    client_id: process.env.META_APP_ID!,
    redirect_uri: callbackUrl(),
    state,
    ...metaLoginParameters(
      platform,
      accountLevel,
      method === "instagram_unified"
        ? process.env.META_INSTAGRAM_LOGIN_CONFIG_ID
        : process.env.META_LOGIN_CONFIG_ID,
      method,
    ),
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("mc_oauth_platform", platform, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().startsWith("https:"),
    maxAge: 600,
    path: "/",
  });
  res.cookies.set("mc_oauth", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().startsWith("https:"),
    maxAge: 600,
    path: "/",
  });
  if (accountLevel)
    res.cookies.set("mc_account_oauth", "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https:"),
      maxAge: 600,
      path: "/",
    });
  else res.cookies.delete("mc_account_oauth");
  return res;
}
