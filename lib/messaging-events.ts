import type { Platform } from "./types";
export type MessagingEvent = {
  id: string;
  platform: Platform;
  accountId: string;
  senderId: string;
  timestamp: number;
  text: string;
  payload?: string;
  variables?: import("./message-variables").VariableValues;
  optinStatus?: "subscribed" | "unsubscribed";
  kind?: "message" | "ad" | "story" | "shop" | "referral" | "postback";
  ref?: string;
  adId?: string;
  storyId?: string;
  productId?: string;
  opensWindow?: boolean;
};
const object = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
const string = (value: unknown, max = 1000) =>
  typeof value === "string" ? value.slice(0, max) : "";
export function extractMessaging(payload: unknown): MessagingEvent[] {
  const p = object(payload);
  if (!["page", "instagram"].includes(p.object) || !Array.isArray(p.entry))
    return [];
  const events: MessagingEvent[] = [];
  for (const entry of p.entry.map(object)) {
    const incoming = [
      ...(Array.isArray(entry.messaging) ? entry.messaging : []),
      ...(Array.isArray(entry.changes)
        ? entry.changes
            .filter((c: any) =>
              [
                "messages",
                "messaging_postbacks",
                "messaging_referral",
                "messaging_referrals",
              ].includes(c?.field),
            )
            .map((c: any) => c.value)
        : []),
    ];
    for (const raw of incoming) {
      const m = object(raw),
        message = object(m.message),
        postback = object(m.postback),
        optin = object(m.optin),
        sender = string(object(m.sender).id, 100),
        recipient = string(object(m.recipient).id || entry.id, 100);
      const timestamp = Number(m.timestamp);
      if (
        !sender ||
        !recipient ||
        (entry.id && entry.id !== recipient) ||
        sender === recipient ||
        message.is_echo ||
        message.is_deleted ||
        !Number.isFinite(timestamp) ||
        timestamp <= 0
      )
        continue;
      const referral = object(
        m.referral || message.referral || postback.referral,
      );
      if (!m.message && !m.postback && !m.optin && !m.referral) continue;
      const source = string(referral.source, 500),
        ref = string(referral.ref, 150),
        adId = string(referral.ad_id, 100);
      const storyId = string(object(object(message.reply_to).story).id, 100);
      const attachments = Array.isArray(message.attachments)
        ? message.attachments
        : [];
      const product: Record<string, any> | undefined = attachments
        .map((a: any) => ({ type: a?.type, ...object(a?.payload) }))
        .find(
          (a: any) => a.type === "product" || a.product_id || a.product?.id,
        );
      const productId = string(
        product?.product_id || product?.product?.id || product?.id,
        100,
      );
      const shop =
        ["SHOP", "SHOPS", "FACEBOOK_SHOP"].includes(source) || !!product;
      const optinStatus =
        optin.type === "notification_messages" &&
        (optin.notification_messages_token ||
          ["STOP NOTIFICATIONS", "RESUME NOTIFICATIONS"].includes(
            optin.notification_messages_status,
          ))
          ? optin.notification_messages_status === "STOP NOTIFICATIONS"
            ? ("unsubscribed" as const)
            : ("subscribed" as const)
          : undefined;
      const kind =
        source === "ADS" || adId
          ? "ad"
          : storyId
            ? "story"
            : shop
              ? "shop"
              : ref
                ? "referral"
                : m.postback
                  ? "postback"
                  : "message";
      // Only a genuine message/postback or a provider OPEN_THREAD referral opens
      // the window. Browser redirects, echoes, read receipts and opt-ins do not.
      const opensWindow =
        !m.optin &&
        (!!m.message || !!m.postback || referral.type === "OPEN_THREAD");
      if (!opensWindow && !optinStatus) continue;
      const buttonPayload = string(
        object(message.quick_reply).payload ||
          postback.payload ||
          optin.payload,
        1000,
      );
      events.push({
        id:
          string(message.mid || postback.mid, 500) ||
          JSON.stringify([
            sender,
            timestamp,
            kind,
            ref,
            adId,
            buttonPayload,
            optinStatus,
          ]),
        platform: p.object === "page" ? "facebook" : "instagram",
        accountId: recipient,
        senderId: sender,
        timestamp,
        text: string(message.text || postback.title),
        kind,
        opensWindow,
        ...(buttonPayload ? { payload: buttonPayload } : {}),
        ...(ref ? { ref } : {}),
        ...(adId ? { adId } : {}),
        ...(storyId ? { storyId } : {}),
        ...(productId ? { productId } : {}),
        ...(optinStatus ? { optinStatus } : {}),
      });
    }
  }
  return events;
}
