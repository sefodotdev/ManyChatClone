import { Store, fail, now, uuid, publicWorkspace } from "./store";

export async function workspaces(s: Store, userId: string) {
  const memberships = await s.indexed("workspace_memberships", "by_user", {
    user_id: userId,
  });
  const rows = await Promise.all(
    memberships.map((m) => s.get("workspaces", m.workspace)),
  );
  return Promise.all(
    rows
      .filter((r) => r !== null)
      .map(async (row) => {
        const channels = await s.all("channels", row.id);
        const c = channels.length === 1 ? channels[0].data : null;
        return {
          ...publicWorkspace(row),
          ...(c
            ? {
                channel: {
                  id: c.id,
                  name: c.name,
                  platform: c.platform,
                  pictureUrl: c.pictureUrl,
                },
              }
            : {}),
        };
      }),
  );
}
export async function rateLimit(
  s: Store,
  id: string,
  max: number,
  window: number,
) {
  const old = await s.get("limits", id);
  const row =
    old && old.reset > Date.now()
      ? { attempts: old.attempts + 1, reset: old.reset }
      : { attempts: 1, reset: Date.now() + window };
  await s.put("limits", { id, ...row });
  return row.attempts > max;
}
export async function link(s: Store, userId: string, workspace: string) {
  const owners = await s.all("workspace_memberships", workspace);
  if (owners.some((m) => m.user_id !== userId))
    fail("This workspace is already linked to another account.", 409);
  const old = await s.get("app_users", userId);
  await s.put("app_users", {
    id: userId,
    active_workspace: workspace,
    created: old?.created || now(),
  });
  if (!owners.length)
    await s.insert("workspace_memberships", {
      id: `${userId}:${workspace}`,
      user_id: userId,
      workspace,
      created: now(),
    });
  for (const row of await s.all("sessions", workspace)) await s.remove(row);
}
export async function workspaceAction(s: Store, userId: string, input: any) {
  if (input.action === "create") {
    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.trim().length > 100
    )
      fail("Use a workspace name between 1 and 100 characters.");
    // A rate-limit result is returned, not thrown, so the counter commits.
    if (await rateLimit(s, `workspace-create:${userId}`, 10, 3600000))
      return {
        error: "Too many new workspaces. Try again later.",
        status: 429,
      };
    const w = {
      id: uuid(),
      slug: `space-${uuid().replaceAll("-", "").slice(0, 20)}`,
      name: input.name.trim(),
      salt: "",
      password_hash: "",
      created: now(),
    };
    await s.insert("workspaces", w);
    await link(s, userId, w.id);
    await s.audit(w.id, "workspace.create", w.id);
    return publicWorkspace(w);
  }
  if (input.action === "switch" && typeof input.id === "string") {
    const rows = await workspaces(s, userId);
    const w = rows.find((w) => w.id === input.id);
    if (!w) fail("Workspace not found.", 404);
    const u = await s.get("app_users", userId);
    await s.patch(u!, { active_workspace: w.id });
    return w;
  }
  fail("Invalid workspace action.");
}
