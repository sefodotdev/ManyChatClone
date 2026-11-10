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
};
export function extractMessaging(payload: unknown): MessagingEvent[] {
  if (!payload || typeof payload !== "object") return [];
  const p = payload as {
    object?: string;
    entry?: {
      id?: string;
      messaging?: {
        sender?: { id?: string };
        recipient?: { id?: string };
        timestamp?: number | string;
        optin?: {
          type?: string;
          payload?: string;
          notification_messages_token?: string;
          notification_messages_status?: string;
        };
        message?: {
          mid?: string;
          text?: string;
          is_echo?: boolean;
          quick_reply?: { payload?: string };
        };
        postback?: { mid?: string; title?: string; payload?: string };
      }[];
    }[];
  };
  if (
    !["page", "instagram"].includes(p.object || "") ||
    !Array.isArray(p.entry)
  )
    return [];
  const events: MessagingEvent[] = [];
  for (const entry of p.entry)
    for (const m of entry.messaging || []) {
      const timestamp = Number(m.timestamp);
      if (
        !m.sender?.id ||
        m.message?.is_echo ||
        !Number.isFinite(timestamp) ||
        timestamp <= 0 ||
        (!m.message && !m.postback && !m.optin)
      )
        continue;
      const accountId = m.recipient?.id || entry.id;
      if (!accountId || m.sender.id === accountId) continue;
      events.push({
        id:
          m.message?.mid ||
          m.postback?.mid ||
          `${m.sender.id}:${m.timestamp}:${m.postback?.payload || m.optin?.notification_messages_status || "optin"}`,
        platform: p.object === "page" ? "facebook" : "instagram",
        accountId,
        senderId: m.sender.id,
        timestamp,
        text: m.message?.text || m.postback?.title || "",
        ...(m.optin?.type === "notification_messages" &&
        (m.optin.notification_messages_token ||
          ["STOP NOTIFICATIONS", "RESUME NOTIFICATIONS"].includes(
            m.optin.notification_messages_status || "",
          ))
          ? {
              optinStatus:
                m.optin.notification_messages_status === "STOP NOTIFICATIONS"
                  ? ("unsubscribed" as const)
                  : ("subscribed" as const),
            }
          : {}),
        ...(m.message?.quick_reply?.payload ||
        m.postback?.payload ||
        m.optin?.payload
          ? {
              payload:
                m.message?.quick_reply?.payload ||
                m.postback?.payload ||
                m.optin?.payload,
            }
          : {}),
      });
    }
  return events;
}
