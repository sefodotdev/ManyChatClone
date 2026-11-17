import { internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import {
  Store,
  activeWorkspace,
  requireWorkspace,
  publicWorkspace,
  user,
  trusted,
  fail,
  clean,
  now,
  uuid,
} from "./store";
import { workspaces, workspaceAction, rateLimit, link } from "./identity";
import { read } from "./reads";
import type {
  QueryResults,
  QueryName,
  MutationName,
  MutationResults,
} from "../lib/backend-contracts";
import { isQueryName, isMutationName } from "../lib/backend-contracts";
import { write } from "./writes";

export const credentialValidator = v.optional(
  v.object({ gateway: v.string(), session: v.string() }),
);
const args = {
  workspace: v.optional(v.string()),
  name: v.string(),
  q: v.optional(v.record(v.string(), v.string())),
  credential: credentialValidator,
};
export const get = internalQuery({
  args,
  handler: async (ctx, a): Promise<QueryResults[QueryName]> => {
    if (a.name === "activeWorkspace") return activeWorkspace(ctx, a.credential);
    if (a.name === "identity") {
      const id = await user(ctx);
      return {
        items: clean(await workspaces(new Store(ctx), id)),
        active: await activeWorkspace(ctx),
      };
    }
    const ws = await requireWorkspace(ctx, a.credential, a.workspace);
    if (!isQueryName(a.name)) fail("Unknown query.", 404);
    return clean(await read(new Store(ctx), ws.id, a.name, a.q || {}));
  },
});
export const update = internalMutation({
  args: { ...args, method: v.string(), body: v.record(v.string(), v.any()) },
  handler: async (ctx, a): Promise<MutationResults[MutationName]> => {
    const s = new Store(ctx);
    if (!isMutationName(a.name)) fail("Unknown mutation.", 404);
    if (a.name === "workspaces")
      return clean(await workspaceAction(s, await user(ctx), a.body));
    const ws = await requireWorkspace(ctx, a.credential, a.workspace),
      identity = await ctx.auth.getUserIdentity();
    return clean(
      await write(
        s,
        ws.id,
        a.name,
        a.method,
        a.body,
        a.q || {},
        identity?.subject || "Workspace operator (legacy access)",
      ),
    );
  },
});

// These reads are internal: credential ciphertext and password hashes never cross
// a public query boundary. Actions authorize before and after external I/O.
export const integrationRead = internalQuery({
  args: {
    workspace: v.optional(v.string()),
    kind: v.string(),
    id: v.optional(v.string()),
    credential: credentialValidator,
  },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      ws = await requireWorkspace(ctx, a.credential, a.workspace);
    if (a.kind === "channel") {
      const row = await s.get("channels", a.id || "", ws.id);
      if (!row) fail("Account not found.", 404);
      return { ...row, workspace: ws.id };
    }
    if (a.kind === "pages") {
      const r = await s.get("pending", `pages:${a.id}`, ws.id);
      if (!r || r.expires <= Date.now())
        fail("Connection expired. Start again.", 410);
      return { ...r, workspace: ws.id };
    }
    fail("Invalid integration read.");
  },
});
export const integrationUpdate = internalMutation({
  args: {
    workspace: v.optional(v.string()),
    kind: v.string(),
    body: v.any(),
    credential: credentialValidator,
  },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      ws = await requireWorkspace(ctx, a.credential, a.workspace),
      b = a.body;
    if (b.workspace && b.workspace !== ws.id)
      fail("Workspace changed during the operation. Start again.", 409);
    if (a.kind === "state") {
      const state = uuid() + uuid();
      await s.insert("pending", {
        id: `state:${state}`,
        workspace: ws.id,
        data: JSON.stringify({ platform: b.platform }),
        expires: Date.now() + 600000,
      });
      return { state };
    }
    if (a.kind === "consumeState") {
      const r = await s.get("pending", `state:${b.state}`, ws.id);
      if (!r || r.expires <= Date.now())
        fail("Connection expired. Please try again.", 410);
      await s.remove(r);
      return { workspace: ws.id, ...JSON.parse(r.data) };
    }
    if (a.kind === "savePages") {
      const key = uuid() + uuid();
      await s.insert("pending", {
        id: `pages:${key}`,
        workspace: ws.id,
        data: b.data,
        expires: Date.now() + 600000,
      });
      return { key };
    }
    if (a.kind === "reservePages") {
      const p = await s.get("pending", `pages:${b.key}`, ws.id);
      if (!p || p.expires <= Date.now())
        fail("Connection expired. Start again.", 410);
      const workspace = await s.get("workspaces", ws.id);
      if (
        (workspace?.channel_id && workspace.channel_id !== b.channelId) ||
        (await s.all("channels", ws.id)).some((c) => c.id !== b.channelId)
      )
        fail(
          "Each workspace manages one channel. Connect another channel from your account.",
          409,
        );
      const old = await s.get("channels", b.channelId);
      if (old && old.workspace !== ws.id)
        fail(
          "This account is already connected to another workspace. Disconnect it there first.",
          409,
        );
      // A one-time reservation prevents simultaneous page submissions from reusing
      // an OAuth selection. Failed external subscription requires a new connection.
      await s.remove(p);
      return {
        previous: old?.data || null,
        subscribedFields: [
          ...new Set(
            (
              await s.indexed("channels", "by_page", { pageId: b.pageId })
            ).flatMap((row) => row.data.subscription?.fields || []),
          ),
        ],
      };
    }
    if (a.kind === "saveChannel") {
      const c = b.channel,
        old = await s.get("channels", c.id);
      if (old && old.workspace !== ws.id)
        fail("This account is already connected to another workspace.", 409);
      const workspace = await s.get("workspaces", ws.id);
      if (
        (workspace?.channel_id && workspace.channel_id !== c.id) ||
        (await s.all("channels", ws.id)).some((row) => row.id !== c.id)
      )
        fail(
          "Each workspace manages one channel. Connect another channel from your account.",
          409,
        );
      await s.patch(workspace!, { channel_id: c.id });
      // Preserve a disable made while subscription was being confirmed.
      const data = { ...c, ...(old ? { enabled: old.data.enabled } : {}) };
      await s.put("channels", {
        id: c.id,
        workspace: ws.id,
        pageId: c.pageId,
        data,
        token: b.token,
      });
      await s.audit(
        ws.id,
        old ? "channel.reauthorize" : "channel.connect",
        c.id,
      );
      return data;
    }
    if (a.kind === "check") {
      const r = await s.get("channels", b.id, ws.id);
      if (!r || r.data.connectedAt !== b.connectedAt)
        fail(
          "Connection changed during the check. Check the refreshed connection again.",
          409,
        );
      const data = {
        ...r.data,
        health: b.health,
        healthMessage: b.healthMessage,
        // A successful identity read cannot repair a revoked messaging grant.
        reauthorizationRequired:
          b.reauthorizationRequired || r.data.reauthorizationRequired || false,
        checkedAt: now(),
      };
      await s.patch(r, { data });
      await s.audit(ws.id, "channel.check", b.id);
      return data;
    }
    fail("Invalid integration mutation.");
  },
});

export const legacyRead = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, a): Promise<any> => {
    const s = new Store(ctx),
      rows = await s.indexed("workspaces", "by_slug", { slug: a.slug });
    const w = rows[0];
    return w
      ? {
          ...w,
          claimed: (await s.all("workspace_memberships", w.id)).length > 0,
        }
      : null;
  },
});
export const limit = internalMutation({
  args: { id: v.string(), max: v.number(), window: v.number() },
  handler: async (ctx, a) => rateLimit(new Store(ctx), a.id, a.max, a.window),
});
export const legacyFinish = internalMutation({
  args: { credential: credentialValidator, body: v.any() },
  handler: async (ctx, a): Promise<any> => {
    trusted(a.credential);
    if (process.env.AUTH_PROVIDER !== "legacy")
      fail("Legacy login is disabled.", 410);
    const s = new Store(ctx),
      b = a.body;
    if (b.logout) {
      await s.remove(await s.get("sessions", a.credential!.session));
      return { ok: true };
    }
    let w;
    if (b.register) {
      if (process.env.ALLOW_SIGNUP !== "true")
        fail("New workspace registration is currently closed.", 403);
      if ((await s.indexed("workspaces", "by_slug", { slug: b.slug })).length)
        fail("That workspace name is already taken.", 409);
      w = {
        id: uuid(),
        slug: b.slug,
        name: b.slug,
        salt: b.salt,
        password_hash: b.hash,
        created: now(),
      };
      await s.insert("workspaces", w);
    } else {
      w = await s.get("workspaces", b.workspace);
      if (!w || (await s.all("workspace_memberships", w.id)).length)
        fail("Incorrect workspace name or password.", 401);
    }
    await s.insert("sessions", {
      id: b.session,
      workspace: w.id,
      expires: Date.now() + 604800000,
    });
    return publicWorkspace(w);
  },
});
export const claimFinish = internalMutation({
  args: { workspace: v.string(), salt: v.string(), hash: v.string() },
  handler: async (ctx, a) => {
    const id = await user(ctx),
      s = new Store(ctx),
      w = await s.get("workspaces", a.workspace);
    if (!w || w.salt !== a.salt || w.password_hash !== a.hash)
      fail("Workspace credentials changed. Try again.", 409);
    await link(s, id, w.id);
    await s.audit(w.id, "workspace.link_identity", w.id);
    return publicWorkspace(w);
  },
});
