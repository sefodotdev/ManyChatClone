import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, uuid } from "./store";
import { messagingEvent } from "./validators";
import { ingestInteraction } from "./conversation";
const LEASE = 60000;
export const receive = internalMutation({
  args: { events: v.array(messagingEvent) },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      channels = new Set<string>();
    for (const event of a.events) {
      const channelId = `${event.platform}:${event.accountId}`;
      const channel = await s.get("channels", channelId);
      if (
        !channel ||
        channel.data.enabled === false ||
        Date.now() - event.timestamp > 7 * 86400000 ||
        event.timestamp > Date.now() + 300000
      )
        continue;
      const id = `message:${channelId}:${event.id}`;
      if ((await s.get("inbox", id)) || (await s.get("events", id))) continue;
      await s.insert("inbox", {
        id,
        workspace: channel.workspace,
        channelId,
        event,
        status: "pending",
        received: Date.now(),
      });
      channels.add(channelId);
    }
    for (const channelId of channels)
      await ctx.scheduler.runAfter(0, internal.ingress_enrichment.drain, {
        channelId,
      });
  },
});
export const claim = internalMutation({
  args: { channelId: v.string() },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      lane = await s.get("ingress_lanes", a.channelId);
    if (lane && lane.expires > Date.now()) return null;
    const row = await ctx.db
      .query("inbox")
      .withIndex("by_channel_status", (q) =>
        q.eq("channelId", a.channelId).eq("status", "pending"),
      )
      .first();
    if (!row) return null;
    const token = uuid();
    await s.put("ingress_lanes", {
      id: a.channelId,
      token,
      expires: Date.now() + LEASE,
    });
    await ctx.scheduler.runAfter(LEASE, internal.ingress.recover, {
      ...a,
      token,
    });
    return { id: row.id, event: row.event, token };
  },
});
export const complete = internalMutation({
  args: {
    channelId: v.string(),
    id: v.string(),
    token: v.string(),
    event: messagingEvent,
  },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      lane = await s.get("ingress_lanes", a.channelId),
      row = await s.get("inbox", a.id);
    if (
      !lane ||
      lane.token !== a.token ||
      !row ||
      row.status !== "pending" ||
      row.channelId !== a.channelId
    )
      return;
    // Processing, enqueue, dedup marker and receipt completion are atomic.
    const channel = await s.get("channels", row.channelId, row.workspace);
    if (channel) await ingestInteraction(s, ctx, a.event);
    await s.patch(row, { status: "processed", event: a.event });
    await s.remove(lane);
    await ctx.scheduler.runAfter(0, internal.ingress_enrichment.drain, {
      channelId: a.channelId,
    });
  },
});
export const recover = internalMutation({
  args: { channelId: v.string(), token: v.string() },
  handler: async (ctx, a) => {
    const s = new Store(ctx),
      lane = await s.get("ingress_lanes", a.channelId);
    if (!lane || lane.token !== a.token || lane.expires > Date.now()) return;
    await s.remove(lane);
    await ctx.scheduler.runAfter(0, internal.ingress_enrichment.drain, {
      channelId: a.channelId,
    });
  },
});
