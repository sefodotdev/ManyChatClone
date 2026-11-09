import { commentGraphIssue } from "../lib/comment-graph";
import { automationSchema } from "../lib/automation";
import type { Automation, Channel } from "../lib/types";
import { Store, fail, uuid, now } from "./store";
export function liveAutomation(a: Automation): Automation {
  return {
    ...(a.published || a),
    id: a.id,
    status: a.status,
    triggerEnabled: a.triggerEnabled,
    deletedAt: a.deletedAt,
    publishedRevisionId: a.publishedRevisionId,
  };
}
export async function cancelFlow(
  s: Store,
  ws: string,
  id: string,
  error: string,
) {
  for (const row of await s.indexed("jobs", "by_flow", {
    workspace: ws,
    automationId: id,
  }))
    if (row.status === "pending")
      await s.patch(row, { status: "cancelled", error });
}
export async function save(s: Store, ws: string, input: any) {
  const parsed = automationSchema.safeParse(input);
  if (!parsed.success)
    fail(
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("\n"),
    );
  const a = parsed.data;
  // No awaits inside this transaction: validation and publication share one lock.

  try {
    const all = (await s.all("automations", ws)).map(
        (r) => r.data as Automation,
      ),
      old = all.find((x) => x.id === a.id);
    const reject = (error: string, status: number): never =>
      fail(error, status);
    if (a.id && !old) return reject("Automation not found.", 404);
    const intent =
      input.intent ||
      (a.status === "active" && old?.status !== "active"
        ? "publish"
        : a.status === "paused"
          ? "pause"
          : "save");
    if (
      ![
        "save",
        "publish",
        "pause",
        "resume",
        "restore",
        "trigger",
        "revision",
      ].includes(intent)
    )
      return reject("Unknown automation action.", 400);
    if (old?.deletedAt && intent !== "restore")
      return reject("Restore this automation from Trash first.", 409);
    if (a.folderId && !(await s.get("folders", a.folderId, ws)))
      return reject("Folder no longer exists.", 409);
    const now = new Date().toISOString();
    let result: Automation = {
      ...a,
      id: a.id || uuid(),
      status: old?.status || "draft",
      createdAt: old?.createdAt || now,
      updatedAt: now,
      published: old?.published,
      publishedRevisionId: old?.publishedRevisionId,
      publishedAt: old?.publishedAt,
      deletedAt: old?.deletedAt,
    };
    if (old && !["publish", "trigger"].includes(intent))
      result.triggerEnabled = old.triggerEnabled;
    // A legacy direct API writer may not have a stored snapshot yet.
    if (old && old.status !== "draft" && !old.published)
      result.published = automationSchema.parse(old) as Automation;
    if (["pause", "resume", "restore", "trigger"].includes(intent)) {
      if (!old)
        return reject(
          "Save the draft before changing its operational state.",
          409,
        );
      result = { ...old, published: result.published, updatedAt: now };
    }
    if (intent === "resume" && !result.published)
      return reject(
        "This automation has never been published. Validate and publish its draft first.",
        409,
      );
    if (intent === "pause") result = { ...old!, ...result, status: "paused" };
    if (intent === "trigger") result.triggerEnabled = a.triggerEnabled;
    if (intent === "restore") {
      result.deletedAt = undefined;
      result.status = "paused";
    }
    if (intent === "revision") {
      const candidate = await s.get(
        "revisions",
        String(input.revisionId || ""),
        ws,
      );
      const revision = candidate?.automation_id === old?.id ? candidate : null;
      if (!revision) return reject("Revision not found.", 404);
      result = {
        ...result,
        ...automationSchema.parse(revision.data),
        id: old!.id,
        status: old!.status,
        triggerEnabled: old!.triggerEnabled,
        updatedAt: now,
      };
    }
    if (intent === "publish" || intent === "resume") {
      const live = intent === "resume" ? liveAutomation(result) : result;
      const graphIssue = commentGraphIssue(live);
      if (graphIssue) return reject(graphIssue, 409);
      const c = (await s.all("channels", ws))
        .map((r) => r.data as Channel)
        .find(
          (c) =>
            c.id === live.channelId &&
            c.platform === live.platform &&
            c.enabled !== false,
        );
      if (!c)
        return reject(
          "Connect an enabled account and select it before going live.",
          409,
        );
      if (c.health === "error")
        return reject(
          "Check or reconnect this channel before publishing: " +
            (c.healthMessage || "Connection needs attention."),
          409,
        );
      const conflict = all.find((x) => {
        const p = liveAutomation(x);
        return (
          x.id !== result.id &&
          !x.deletedAt &&
          x.status === "active" &&
          x.triggerEnabled !== false &&
          p.channelId === live.channelId &&
          (!p.postId || !live.postId || p.postId === live.postId)
        );
      });
      if (conflict && result.triggerEnabled !== false)
        return reject(
          `Pause “${conflict.name}” first. Its post selection overlaps this automation.`,
          409,
        );
      if (intent === "publish" || !result.published) {
        const revisionId = uuid();
        const snapshot = {
          ...automationSchema.parse(result),
          id: result.id,
          createdAt: result.createdAt,
          updatedAt: now,
          status: "active",
        } as Automation;
        await s.insert("revisions", {
          id: revisionId,
          workspace: ws,
          automation_id: result.id,
          data: snapshot,
          created: now,
        });
        result = {
          ...result,
          published: snapshot,
          publishedRevisionId: revisionId,
          publishedAt: now,
        };
      }
      result.status = "active";
    }
    // Re-enabling a trigger cannot bypass the overlapping-publication guard.
    if (
      intent === "trigger" &&
      result.triggerEnabled &&
      result.status === "active"
    ) {
      const live = liveAutomation(result);
      if (
        all.some((x) => {
          const p = liveAutomation(x);
          return (
            x.id !== result.id &&
            !x.deletedAt &&
            x.status === "active" &&
            x.triggerEnabled !== false &&
            p.channelId === live.channelId &&
            (!p.postId || !live.postId || p.postId === live.postId)
          );
        })
      )
        return reject(
          "Another active trigger overlaps this publication. Pause it first.",
          409,
        );
    }
    await s.put("automations", { id: result.id, workspace: ws, data: result });
    if (intent === "pause" || (intent === "trigger" && !result.triggerEnabled))
      await cancelFlow(
        s,
        ws,
        result.id,
        "Automation paused or trigger disabled.",
      );
    await s.audit(ws, `automation.${intent}`, result.id);
    return result;
  } catch (error) {
    throw error;
  }
}
