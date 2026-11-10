import { NextResponse } from "next/server";
import { guard, clerkIdentity } from "@/lib/auth";
import { setupMissing, appUrl } from "@/lib/security";
import { callbackUrl } from "@/lib/meta";
import { backend, backendError } from "@/lib/backend";
export async function GET(req: Request) {
  const accountLevel = new URL(req.url).searchParams.get("account") === "1";
  const reconnectId =
    new URL(req.url).searchParams.get("reconnect") || undefined;
  const platform =
    new URL(req.url).searchParams.get("platform") === "facebook"
      ? "facebook"
      : "instagram";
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
  const denied = accountLevel
    ? !(await clerkIdentity())
      ? Response.json(
          { error: "Sign in to your account to continue." },
          { status: 401 },
        )
      : null
    : await guard(req);
  if (denied) return denied;
  if (setupMissing().length)
    return NextResponse.redirect(
      `${appUrl()}${accountLevel ? "/account/new" : "/settings/channels"}?setup=1`,
    );
  let state: string;
  try {
    const result = await backend(
      accountLevel ? "account.oauth.start" : "oauth.start",
      "action",
      { platform, ...(accountLevel && reconnectId ? { reconnectId } : {}) },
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
    response_type: "code",
    ...(process.env.META_LOGIN_CONFIG_ID
      ? { config_id: process.env.META_LOGIN_CONFIG_ID }
      : {
          scope: accountLevel
            ? "business_management,pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_metadata,pages_manage_engagement,pages_messaging,instagram_basic,instagram_manage_comments,instagram_manage_messages"
            : platform === "instagram"
              ? "business_management,pages_show_list,pages_read_engagement,pages_manage_metadata,instagram_basic,instagram_manage_comments,instagram_manage_messages"
              : "business_management,pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_metadata,pages_manage_engagement,pages_messaging",
          auth_type: "rerequest",
        }),
  }).toString();
  const res = NextResponse.redirect(url);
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
