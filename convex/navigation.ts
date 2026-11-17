import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { Store, activeWorkspace, requireWorkspace, user, clean } from "./store";
import { workspaceAction, workspaces } from "./identity";
const credential = v.optional(
  v.object({ gateway: v.string(), session: v.string() }),
);
export const current = query({
  args: { credential, workspace: v.optional(v.string()) },
  handler: (ctx, a) =>
    a.workspace
      ? requireWorkspace(ctx, a.credential, a.workspace)
      : activeWorkspace(ctx, a.credential),
});
export const identity = query({
  args: {},
  handler: async (ctx) => ({
    items: clean(await workspaces(new Store(ctx), await user(ctx))),
    active: await activeWorkspace(ctx),
  }),
});
export const switchWorkspace = mutation({
  args: { id: v.string() },
  handler: async (ctx, a) =>
    workspaceAction(new Store(ctx), await user(ctx), {
      ...a,
      action: "switch",
    }),
});
export const createWorkspace = mutation({
  args: { name: v.string() },
  handler: async (ctx, a) =>
    workspaceAction(new Store(ctx), await user(ctx), {
      ...a,
      action: "create",
    }),
});
