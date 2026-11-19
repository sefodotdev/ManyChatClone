import { reconnectNotice, type ReconnectNotice } from "./meta-connection";
import type { Channel, Platform } from "./types";

export function reconnectPresentation(
  platform: Platform,
  reason: ReconnectNotice["reason"],
) {
  const account = platform === "facebook" ? "Page" : "Instagram";
  switch (reason) {
    case "authorization":
      return {
        title:
          platform === "facebook"
            ? "Reconnect this Page"
            : "Reconnect Instagram",
        purpose: "to restore account access.",
      };
    case "update":
      return {
        title: `${account} connection update`,
        purpose: "to update this account's saved connection.",
      };
    case "permissions":
      return {
        title: `${account} permissions update`,
        purpose: "to refresh the permissions required for automations.",
      };
    case "subscriptions":
      return {
        title: `${account} event subscription update`,
        purpose: "to update event subscriptions for comments and messages.",
      };
  }
}

export function accountStatus(channel: Channel) {
  const notice =
    channel.reconnect !== undefined
      ? channel.reconnect
      : reconnectNotice(channel);
  const authorization = channel.connection
    ? "Authorization saved."
    : "Saved authorization details unavailable.";
  const check =
    channel.health === "healthy"
      ? "Latest connection check passed."
      : channel.health === "error"
        ? "Latest connection check failed."
        : "Connection has not been checked.";
  const detail = notice
    ? `${authorization} Reconnect this account ${reconnectPresentation(channel.platform, notice.reason).purpose}`
    : authorization;
  const label =
    channel.enabled === false
      ? "Disabled"
      : notice?.reason === "authorization"
        ? "Reconnect required"
        : channel.health === "error"
          ? "Needs attention"
          : channel.health === "healthy"
            ? "Check passed"
            : "Not checked";
  const tone =
    channel.enabled === false
      ? "paused"
      : notice?.reason === "authorization" || channel.health === "error"
        ? "failed"
        : "draft";
  return { label, tone, title: `${check} ${detail}`, detail };
}
