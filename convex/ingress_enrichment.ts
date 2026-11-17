"use node";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { graph } from "../lib/meta";
import { decrypt } from "../lib/security";
import { nameVariables } from "../lib/message-variables";
import type { MessagingEvent } from "../lib/messaging-events";
export const drain = internalAction({
  args: { channelId: v.string() },
  handler: async (ctx, a) => {
    const claimed = await ctx.runMutation(internal.ingress.claim, a);
    if (!claimed) return;
    const event: MessagingEvent = claimed.event;
    async function enrich() {
      if (
        !/^\d+$/u.test(event.senderId) ||
        event.optinStatus ||
        event.opensWindow === false ||
        Date.now() - event.timestamp > 24 * 3600000 ||
        event.timestamp > Date.now() + 300000
      )
        return event;
      try {
        const context = await ctx.runQuery(internal.delivery.profileContext, {
          platform: event.platform,
          accountId: event.accountId,
          senderId: event.senderId,
          eventId: event.id,
        });
        if (!context) return event;
        const fields =
          event.platform === "instagram"
            ? "name,username"
            : "first_name,last_name" +
              (process.env.META_USER_LOCALE_ENABLED === "true"
                ? ",locale"
                : "");
        const profile = await graph<Record<string, unknown>>(
          `${event.senderId}?fields=${fields}`,
          decrypt(context.token),
        );
        const field = (key: string, max = 100) =>
          typeof profile[key] === "string"
            ? (profile[key] as string).slice(0, max).trim()
            : "";
        const fullName =
          field("name") ||
          [field("first_name"), field("last_name")].filter(Boolean).join(" ");
        event.variables = Object.fromEntries(
          Object.entries({
            ...nameVariables(fullName),
            ...(field("first_name") ? { first_name: field("first_name") } : {}),
            ...(field("last_name") ? { last_name: field("last_name") } : {}),
            ...(field("locale", 30) ? { locale: field("locale", 30) } : {}),
          }).filter(([, value]) => !!value),
        );
      } catch {
        /* Missing profile permissions do not prevent a conversation. */
      }
      return event;
    }
    await ctx.runMutation(internal.ingress.complete, {
      channelId: a.channelId,
      id: claimed.id,
      token: claimed.token,
      event: await enrich(),
    });
  },
});
