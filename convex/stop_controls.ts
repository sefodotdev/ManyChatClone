import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, boundedRows, rowBytes } from "./store";
const args = {
  workspace: v.string(),
  flowId: v.optional(v.string()),
  channelId: v.optional(v.string()),
  error: v.string(),
};
type Stop = {
  workspace: string;
  flowId?: string;
  channelId?: string;
  error: string;
};
// Stop flags and a bounded first batch commit together. The creation-time index
// fence excludes work enqueued after a subsequent explicit resume/reconnect.
export async function cancelPending(s: Store, a: Stop, cutoff?: number) {
  const query = () =>
    a.flowId
      ? s.ctx.db.query("jobs").withIndex("by_flow_status", (q) => {
          const range = q
            .eq("workspace", a.workspace)
            .eq("automationId", a.flowId!)
            .eq("status", "pending");
          return cutoff === undefined
            ? range
            : range.lte("_creationTime", cutoff);
        })
      : s.ctx.db.query("jobs").withIndex("by_channel_status", (q) => {
          const range = q
            .eq("workspace", a.workspace)
            .eq("channelId", a.channelId!)
            .eq("status", "pending");
          return cutoff === undefined
            ? range
            : range.lte("_creationTime", cutoff);
        });
  if (cutoff === undefined) {
    const newest = a.flowId
      ? await s.ctx.db
          .query("jobs")
          .withIndex("by_flow", (q) =>
            q.eq("workspace", a.workspace).eq("automationId", a.flowId!),
          )
          .order("desc")
          .first()
      : await s.ctx.db
          .query("jobs")
          .withIndex("by_channel", (q) =>
            q.eq("workspace", a.workspace).eq("channelId", a.channelId!),
          )
          .order("desc")
          .first();
    const id = JSON.stringify([
      a.workspace,
      a.flowId ? "flow" : "channel",
      a.flowId || a.channelId,
    ]);
    const old = await s.get("stop_fences", id, a.workspace);
    const session = await s.ctx.db
      .query("message_sessions")
      .withIndex("by_workspace", (q) => q.eq("workspace", a.workspace))
      .order("desc")
      .first();
    const sources = await Promise.all(
      (["sequence_memberships", "trigger_schedules"] as const).map((table) =>
        s.ctx.db
          .query(table)
          .withIndex("by_workspace", (q) => q.eq("workspace", a.workspace))
          .order("desc")
          .first(),
      ),
    );
    const flow = a.channelId
      ? await s.ctx.db
          .query("automations")
          .withIndex("by_workspace", (q) => q.eq("workspace", a.workspace))
          .order("desc")
          .first()
      : null;
    cutoff = Math.max(
      newest?._creationTime || 0,
      session?._creationTime || 0,
      ...sources.map((row) => row?._creationTime || 0),
      flow?._creationTime || 0,
      old?.cutoff || 0,
      Date.now(),
    );
    await s.put("stop_fences", {
      id,
      workspace: a.workspace,
      cutoff,
      generation: (old?.generation || 0) + 1,
    });
  }
  const rows = await boundedRows(query());
  for (const row of rows)
    await s.patch(row, { status: "cancelled", error: a.error });
  if (
    rows.length === 64 ||
    rows.reduce((n, row) => n + rowBytes(row), 0) >= 1_000_000
  )
    await (s.ctx as MutationCtx).scheduler.runAfter(
      0,
      internal.stop_controls.cleanup,
      { ...a, cutoff },
    );
}
export const cleanup = internalMutation({
  args: { ...args, cutoff: v.number() },
  handler: (ctx, a) => cancelPending(new Store(ctx), a, a.cutoff),
});

export async function stoppedBefore(
  s: Store,
  row: {
    workspace: string;
    automationId: string;
    channelId: string;
    _creationTime: number;
  },
) {
  const flow = await s.get(
    "stop_fences",
    JSON.stringify([row.workspace, "flow", row.automationId]),
    row.workspace,
  );
  const channel = await s.get(
    "stop_fences",
    JSON.stringify([row.workspace, "channel", row.channelId]),
    row.workspace,
  );
  if (channel?.cutoff) {
    const automation = await s.get(
      "automations",
      row.automationId,
      row.workspace,
    );
    if ((automation?.data.channelStopEpoch || 0) < channel.cutoff) return true;
  }
  // An unknown historical creation time (0) is not evidence of a stop. Only
  // an applicable persisted fence can reject work on creation-time grounds.
  return (
    !!(flow || channel) &&
    row._creationTime <= Math.max(flow?.cutoff || 0, channel?.cutoff || 0)
  );
}

// Scheduled sources capture the stop generation, rather than wall time. This
// also distinguishes new work authorized in the same millisecond as a stop.
export async function stopEpoch(
  s: Store,
  workspace: string,
  automationId: string,
  channelId: string,
) {
  const flow = await s.get(
    "stop_fences",
    JSON.stringify([workspace, "flow", automationId]),
    workspace,
  );
  const channel = await s.get(
    "stop_fences",
    JSON.stringify([workspace, "channel", channelId]),
    workspace,
  );
  return JSON.stringify([
    flow?.generation ?? flow?.cutoff ?? 0,
    channel?.generation ?? channel?.cutoff ?? 0,
  ]);
}

export async function stoppedSince(
  s: Store,
  row: {
    workspace: string;
    automationId: string;
    channelId: string;
    _creationTime: number;
  },
  epoch?: string,
) {
  return epoch === undefined
    ? stoppedBefore(s, row)
    : (await stoppedBefore(s, { ...row, _creationTime: Infinity })) ||
        epoch !==
          (await stopEpoch(s, row.workspace, row.automationId, row.channelId));
}

export async function pauseChannelFlows(
  s: Store,
  a: {
    workspace: string;
    channelId: string;
    cutoff: number;
    cursor: string | null;
  },
) {
  const page = await s.ctx.db
    .query("automations")
    .withIndex("by_workspace", (q) =>
      q.eq("workspace", a.workspace).lte("_creationTime", a.cutoff),
    )
    .paginate({
      cursor: a.cursor,
      numItems: 64,
      maximumBytesRead: 1_000_000,
      maximumRowsRead: 64,
    });
  for (const flow of page.page)
    if (
      (flow.data.channelId === a.channelId ||
        flow.data.published?.channelId === a.channelId) &&
      (flow.data.channelStopEpoch || 0) < a.cutoff
    )
      await s.patch(flow, {
        data: {
          ...flow.data,
          status: "paused",
          updatedAt: new Date().toISOString(),
        },
      });
  if (!page.isDone)
    await (s.ctx as MutationCtx).scheduler.runAfter(
      0,
      internal.stop_controls.pauseChannel,
      { ...a, cursor: page.continueCursor },
    );
}
export const pauseChannel = internalMutation({
  args: {
    workspace: v.string(),
    channelId: v.string(),
    cutoff: v.number(),
    cursor: v.union(v.string(), v.null()),
  },
  handler: (ctx, a) => pauseChannelFlows(new Store(ctx), a),
});
