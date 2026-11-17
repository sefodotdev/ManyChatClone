import { internalMutation, query } from "./_generated/server";
import type { WithoutSystemFields } from "convex/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import {
  Store,
  user,
  fail,
  now,
  uuid,
  clean,
  publicWorkspace,
  activeWorkspace,
} from "./store";
import { link, rateLimit } from "./identity";
import { reconnectNotice } from "../lib/meta-connection";

async function ownedWorkspace(s: Store, userId: string, id: string) {
  const member = await s.get("workspace_memberships", `${userId}:${id}`);
  if (!member || member.user_id !== userId || member.workspace !== id)
    fail("This channel belongs to another account.", 409);
  const workspace = await s.get("workspaces", id);
  if (!workspace) fail("Workspace not found.", 404);
  return workspace;
}

export const catalog = query({
  args: {},
  handler: async (
    ctx,
  ): Promise<import("../lib/account-types").AccountCatalog> => {
    const s = new Store(ctx),
      userId = await user(ctx);
    const memberships = await s.indexed("workspace_memberships", "by_user", {
      user_id: userId,
    });
    const items = new Map<string, any>(),
      boundWorkspaces = new Map<string, any>(),
      empty = [];
    for (const membership of memberships) {
      const workspace = await s.get("workspaces", membership.workspace);
      if (!workspace) continue;
      if (workspace.channel_id)
        boundWorkspaces.set(workspace.channel_id, workspace);
      const channels = await s.all("channels", workspace.id);
      if (!channels.length) empty.push(publicWorkspace(workspace));
      for (const row of channels) {
        const c = row.data;
        items.set(c.id, {
          id: c.id,
          platform: c.platform,
          accountId: c.accountId,
          name: c.name,
          username: c.username || "",
          pictureUrl: c.pictureUrl,
          workspace: publicWorkspace(workspace),
          connected: true,
          reconnect: reconnectNotice(c) || undefined,
        });
      }
    }
    for (const asset of await s.indexed("account_assets", "by_user", {
      user_id: userId,
    })) {
      const id = `${asset.platform}:${asset.account_id}`,
        existing = items.get(id);
      // A disconnected channel retains its workspace and saved history.
      const owned = boundWorkspaces.get(id);
      items.set(id, {
        id,
        assetId: asset.id,
        platform: asset.platform,
        accountId: asset.account_id,
        name: asset.data.name,
        username: asset.data.username,
        pictureUrl: asset.data.pictureUrl || existing?.pictureUrl,
        workspace:
          existing?.workspace || (owned ? publicWorkspace(owned) : undefined),
        connected: !!existing,
        reconnect: existing?.reconnect,
      });
    }
    return clean({
      items: [...items.values()],
      workspaces: empty,
      active: await activeWorkspace(ctx),
    });
  },
});

export const change = internalMutation({
  args: { kind: v.string(), body: v.any() },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      userId = await user(ctx),
      b = a.body;
    if (a.kind === "state") {
      const unified = b.method === "instagram_unified";
      if (
        unified &&
        (b.platform !== "instagram" ||
          !process.env.META_INSTAGRAM_LOGIN_CONFIG_ID)
      )
        fail(
          "Instagram Unified Login is not configured. Choose the Facebook connection option or contact the service operator.",
        );
      if (b.reconnectId) {
        if (typeof b.reconnectId !== "string" || b.reconnectId.length > 200)
          fail("Choose the workspace account to reconnect.");
        if (!b.reconnectId.startsWith(`${b.platform}:`))
          fail("Choose the matching platform for this workspace.");
        const channel = await s.get("channels", b.reconnectId);
        const bound = channel
          ? []
          : await s.indexed("workspaces", "by_channel", {
              channel_id: b.reconnectId,
            });
        const workspaceId = channel?.workspace || bound[0]?.id;
        if (!workspaceId) fail("Workspace account not found.", 404);
        await ownedWorkspace(s, userId, workspaceId);
      }
      if (await rateLimit(s, `account-oauth:${userId}`, 30, 3600000))
        return {
          error: "Too many connection attempts. Try again later.",
          status: 429,
        };
      const state = uuid() + uuid();
      await s.insert("account_pending", {
        id: `state:${state}`,
        user_id: userId,
        data: JSON.stringify({
          platform: b.platform === "instagram" ? "instagram" : "facebook",
          ...(unified
            ? {
                method: "instagram_unified",
                configId: process.env.META_INSTAGRAM_LOGIN_CONFIG_ID,
              }
            : {}),
          ...(b.reconnectId ? { reconnectId: b.reconnectId } : {}),
        }),
        expires: Date.now() + 600000,
      });
      return { state };
    }
    if (a.kind === "consumeState") {
      const state = await s.get("account_pending", `state:${b.state}`);
      if (!state || state.user_id !== userId || state.expires <= Date.now())
        fail("Connection expired. Reconnect from your account.", 410);
      await s.remove(state);
      return JSON.parse(state.data);
    }
    if (a.kind === "saveAssets") {
      for (const item of b.items) {
        await s.put("account_assets", {
          id: `${userId}:${item.platform}:${item.accountId}`,
          user_id: userId,
          platform: item.platform,
          account_id: item.accountId,
          pageId: item.pageId,
          data: {
            name: item.name,
            username: item.username,
            pictureUrl: item.pictureUrl,
            connection: item.connection,
          },
          token: item.token,
          updated: now(),
        });
      }
      return {
        count: b.items.length,
        assets: b.items.map((item: any) => ({
          channelId: `${item.platform}:${item.accountId}`,
          assetId: `${userId}:${item.platform}:${item.accountId}`,
        })),
      };
    }
    const asset = await s.get("account_assets", String(b.assetId || ""));
    if (!asset || asset.user_id !== userId)
      fail("Authorize this channel from your account first.", 404);
    const channelId = `${asset.platform}:${asset.account_id}`;
    if (a.kind === "reserve") {
      if (asset.attempt && (asset.attempt_expires ?? 0) > Date.now())
        fail("This channel is already being connected. Please wait.", 409);
      const existing = await s.get("channels", channelId);
      if (existing) await ownedWorkspace(s, userId, existing.workspace);
      const bound = await s.indexed("workspaces", "by_channel", {
        channel_id: channelId,
      });
      for (const workspace of bound)
        await ownedWorkspace(s, userId, workspace.id);
      const lock = await s.get("account_pending", `page-lock:${asset.pageId}`);
      if (lock && lock.expires > Date.now())
        fail(
          "Another channel for this Page is being connected. Please wait.",
          409,
        );
      const attempt = uuid();
      await s.put("account_pending", {
        id: `page-lock:${asset.pageId}`,
        user_id: userId,
        data: attempt,
        expires: Date.now() + 120000,
      });
      await s.patch(asset, { attempt, attempt_expires: Date.now() + 120000 });
      return {
        ...asset,
        subscribedFields: [
          ...new Set(
            (
              await s.indexed("channels", "by_page", { pageId: asset.pageId })
            ).flatMap((row) => row.data.subscription?.fields || []),
          ),
        ],
        attempt,
      };
    }
    if (!asset.attempt || asset.attempt !== b.attempt)
      fail("Connection changed. Please try again.", 409);
    const lock = await s.get("account_pending", `page-lock:${asset.pageId}`);
    if (a.kind === "release") {
      await s.patch(asset, { attempt_expires: 0 });
      if (lock?.user_id === userId && lock.data === b.attempt)
        await s.remove(lock);
      return { ok: true };
    }
    if (a.kind === "finish") {
      if (
        !lock ||
        lock.user_id !== userId ||
        lock.data !== b.attempt ||
        lock.expires <= Date.now()
      )
        fail("Connection changed. Please try again.", 409);
      if ((asset.attempt_expires ?? 0) <= Date.now())
        fail("Connection expired. Try again.", 410);
      const existing = await s.get("channels", channelId);
      const bound = await s.indexed("workspaces", "by_channel", {
        channel_id: channelId,
      });
      let workspace: WithoutSystemFields<Doc<"workspaces">> | null = existing
        ? await ownedWorkspace(s, userId, existing.workspace)
        : bound.length
          ? await ownedWorkspace(s, userId, bound[0].id)
          : null;
      if (workspace) {
        if (
          (workspace.channel_id && workspace.channel_id !== channelId) ||
          (await s.all("channels", workspace.id)).some(
            (c) => c.id !== channelId,
          )
        )
          fail(
            "Each workspace manages one channel. Connect this channel from your account.",
            409,
          );
        await s.patch((await s.get("workspaces", workspace.id))!, {
          channel_id: channelId,
        });
      } else {
        workspace = {
          id: uuid(),
          slug: `channel-${uuid().replaceAll("-", "")}`,
          name: asset.data.name.slice(0, 100),
          channel_id: channelId,
          salt: "",
          password_hash: "",
          created: now(),
        };
        await s.insert("workspaces", workspace);
        await s.insert("workspace_settings", {
          id: workspace.id,
          workspace: workspace.id,
          data: { name: workspace.name, timezone: "UTC", collapsedNav: false },
        });
        await s.audit(workspace.id, "workspace.create", workspace.id);
      }
      const channel = clean({
        id: channelId,
        platform: asset.platform,
        accountId: asset.account_id,
        pageId: asset.pageId,
        ...asset.data,
        connectedAt: now(),
        ...(existing ? { enabled: existing.data.enabled } : {}),
        subscription: { fields: b.fields, checkedAt: now() },
      });
      await s.put("channels", {
        id: channelId,
        workspace: workspace.id,
        pageId: asset.pageId,
        data: channel,
        token: asset.token,
      });
      await link(s, userId, workspace.id);
      await s.patch(asset, { attempt_expires: 0 });
      await s.remove(lock);
      await s.audit(
        workspace.id,
        existing ? "channel.reauthorize" : "channel.connect",
        channelId,
      );
      return { workspace: publicWorkspace(workspace), channel };
    }
    fail("Invalid account action.");
  },
});
