import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { guard, workspaceId } from "@/lib/auth";
import { setupMissing, appUrl } from "@/lib/security";
import { callbackUrl } from "@/lib/meta";
import { db } from "@/lib/db";
export async function GET(req: Request) {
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
      new URL(`/settings/channels/connect/${platform}`, canonical),
    );
  }
  const denied = await guard(req);
  if (denied) return denied;
  if (setupMissing().length)
    return NextResponse.redirect(`${appUrl()}/settings/channels?setup=1`);
  const ws = await workspaceId();
  const state = randomBytes(32).toString("hex");
  db.prepare("DELETE FROM pending WHERE expires<?").run(Date.now());
  db.prepare(
    "INSERT INTO pending(id,data,expires,workspace) VALUES(?,?,?,?)",
  ).run(
    `state:${state}`,
    JSON.stringify({ platform }),
    Date.now() + 600000,
    ws,
  );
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
          scope:
            platform === "instagram"
              ? "pages_show_list,pages_read_engagement,pages_manage_metadata,instagram_basic,instagram_manage_comments,instagram_manage_messages"
              : "pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_metadata,pages_manage_engagement,pages_messaging",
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
  return res;
}
