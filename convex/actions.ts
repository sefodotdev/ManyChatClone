"use node";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { mediaResult } from "./validators";
import { v } from "convex/values";
import type { ActionResults } from "../lib/backend-contracts";
const credential = v.optional(
  v.object({ gateway: v.string(), session: v.string() }),
);
const scope = { workspace: v.string(), credential };
export const media = action({
  returns: mediaResult,
  args: { ...scope, id: v.string(), after: v.string() },
  handler: async (ctx, a): Promise<ActionResults["channels.media"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "channels.media",
      ...{ workspace, credential, body },
    });
  },
});
export const checkChannel = action({
  args: { ...scope, id: v.string() },
  handler: async (ctx, a): Promise<ActionResults["channels.check"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "channels.check",
      ...{ workspace, credential, body },
    });
  },
});
export const connectAccount = action({
  args: { assetId: v.string() },
  handler: async (ctx, a): Promise<ActionResults["account.connect"]> => {
    const body = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "account.connect",
      ...{ body },
    });
  },
});
export const startAccountOAuth = action({
  args: {
    platform: v.union(v.literal("facebook"), v.literal("instagram")),
    reconnectId: v.optional(v.string()),
    method: v.optional(v.string()),
  },
  handler: async (ctx, a): Promise<ActionResults["account.oauth.start"]> => {
    const body = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "account.oauth.start",
      ...{ body },
    });
  },
});
export const exchangeAccountOAuth = action({
  args: {
    state: v.string(),
    code: v.optional(v.string()),
    cancelled: v.optional(v.boolean()),
  },
  handler: async (ctx, a): Promise<ActionResults["account.oauth.exchange"]> => {
    const body = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "account.oauth.exchange",
      ...{ body },
    });
  },
});
export const startOAuth = action({
  args: {
    ...scope,
    platform: v.union(v.literal("facebook"), v.literal("instagram")),
  },
  handler: async (ctx, a): Promise<ActionResults["oauth.start"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "oauth.start",
      ...{ workspace, credential, body },
    });
  },
});
export const exchangeOAuth = action({
  args: {
    ...scope,
    state: v.string(),
    code: v.optional(v.string()),
    cancelled: v.optional(v.boolean()),
  },
  handler: async (ctx, a): Promise<ActionResults["oauth.exchange"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "oauth.exchange",
      ...{ workspace, credential, body },
    });
  },
});
export const oauthPages = action({
  args: { ...scope, key: v.string() },
  handler: async (ctx, a): Promise<ActionResults["oauth.pages"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "oauth.pages",
      ...{ workspace, credential, body },
    });
  },
});
export const selectOAuthPage = action({
  args: { ...scope, key: v.string(), pageId: v.string() },
  handler: async (ctx, a): Promise<ActionResults["oauth.select"]> => {
    const { workspace, credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "oauth.select",
      ...{ workspace, credential, body },
    });
  },
});
export const claimWorkspace = action({
  args: { slug: v.string(), password: v.string() },
  handler: async (ctx, a): Promise<ActionResults["workspaces.claim"]> => {
    const body = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "workspaces.claim",
      ...{ body },
    });
  },
});
export const login = action({
  args: {
    credential,
    workspace: v.string(),
    password: v.string(),
    mode: v.optional(v.string()),
    client: v.string(),
  },
  handler: async (ctx, a): Promise<ActionResults["session.login"]> => {
    const { credential, ...body } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "session.login",
      ...{ credential, body },
    });
  },
});
export const logout = action({
  args: { credential },
  handler: async (ctx, a): Promise<ActionResults["session.logout"]> => {
    const { credential } = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "session.logout",
      ...{ credential, body: {} },
    });
  },
});
export const webhook = action({
  args: { raw: v.string(), signature: v.union(v.string(), v.null()) },
  handler: async (ctx, a): Promise<ActionResults["webhook"]> => {
    const body = a;
    return ctx.runAction(internal.integrations.execute, {
      name: "webhook",
      ...{ body },
    });
  },
});
