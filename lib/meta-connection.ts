import type { Channel, Platform } from "./types";

// Increment when an OAuth/installation change requires existing accounts to reconnect.
// An identity read or a frontend release must never acknowledge this revision.
export const META_CONNECTION_REVISION = 1;
const commonPermissions = [
  "business_management",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
];
export type MetaConnectionMethod = "facebook" | "instagram_unified";
export function requiredMetaPermissions(
  platform: Platform,
  method?: MetaConnectionMethod,
): string[] {
  if (platform === "instagram" && method === "instagram_unified")
    return [
      "instagram_basic",
      "instagram_manage_comments",
      "instagram_manage_messages",
    ];
  return [
    ...commonPermissions,
    ...(platform === "facebook"
      ? [
          "pages_read_user_content",
          "pages_manage_engagement",
          "pages_messaging",
        ]
      : [
          "instagram_basic",
          "instagram_manage_comments",
          "instagram_manage_messages",
        ]),
  ];
}
export function metaLoginParameters(
  platform: Platform,
  _accountLevel: boolean,
  configId?: string,
  method?: MetaConnectionMethod,
): Record<string, string> {
  if (method === "instagram_unified") {
    if (!configId)
      throw new Error("Configure the Instagram Unified Login configuration.");
    return {
      response_type: "code",
      override_default_response_type: "true",
      config_id: configId,
      display: "popup",
      // Always offer Instagram even if the browser already has Facebook signed in.
      prompt: "login",
    };
  }
  // This app uses a user-token configuration. Meta supports explicit scopes
  // alongside config_id for that token type. Keep the application's required
  // grant even when an older saved configuration omits a permission.
  const scopes = requiredMetaPermissions(platform);
  return {
    response_type: "code",
    override_default_response_type: "true",
    scope: [...new Set(scopes)].join(","),
    auth_type: "rerequest",
    ...(configId ? { config_id: configId } : {}),
  };
}
export function requiredPageSubscriptions(
  platform: Platform,
  method?: MetaConnectionMethod,
): string[] {
  if (platform === "instagram" && method === "instagram_unified")
    return [
      "comments",
      "live_comments",
      "messages",
      "messaging_postbacks",
      "messaging_referral",
    ];
  return platform === "facebook"
    ? [
        "feed",
        "messages",
        "messaging_postbacks",
        "messaging_optins",
        "messaging_referrals",
      ]
    : ["feed"];
}
export type ReconnectNotice = {
  key: string;
  reason: "authorization" | "update" | "permissions" | "subscriptions";
};
export function reconnectNotice(channel: Channel): ReconnectNotice | null {
  const reason =
    channel.reauthorizationRequired ||
    (!!channel.connection?.expiresAt &&
      channel.connection.expiresAt <= Date.now())
      ? "authorization"
      : (channel.connection?.revision || 0) < META_CONNECTION_REVISION
        ? "update"
        : requiredMetaPermissions(
              channel.platform,
              channel.connection?.method,
            ).some((scope) => !channel.connection?.permissions.includes(scope))
          ? "permissions"
          : requiredPageSubscriptions(
                channel.platform,
                channel.connection?.method,
              ).some((field) => !channel.subscription?.fields.includes(field))
            ? "subscriptions"
            : null;
  return reason
    ? {
        reason,
        key: `${META_CONNECTION_REVISION}:${channel.id}:${channel.connectedAt}:${reason}`,
      }
    : null;
}
export function reconnectHref(
  channel: { id: string; platform: Platform },
  accountLevel: boolean,
) {
  return `/api/meta/connect?${accountLevel ? "account=1&" : ""}platform=${channel.platform}${accountLevel ? `&reconnect=${encodeURIComponent(channel.id)}` : ""}`;
}
