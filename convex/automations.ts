import { sameJson } from "../lib/json-equality";
import {
  currentDocument,
  publishedAutomation as liveAutomation,
} from "../lib/automation-document";
export { publishedAutomation as liveAutomation } from "../lib/automation-document";
import { cancelPending } from "./stop_controls";
import { commentGraphIssue } from "../lib/comment-graph";
import { automationSchema } from "../lib/automation";
import { messageSendMode } from "../lib/message-content";
import type { Automation, Channel } from "../lib/types";
import { Store, fail, uuid } from "./store";
import { entryTriggers, triggersOverlap, triggerIssue } from "../lib/triggers";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
export async function cancelFlow(
  s: Store,
  ws: string,
  id: string,
  error: string,
) {
  await cancelPending(s, { workspace: ws, flowId: id, error });
}
export async function save(s: Store, ws: string, input: any) {
  input = await workspaceAutomationInput(s, ws, input);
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
    const row = a.id ? await s.get("automations", a.id, ws) : null;
    const old = row?.data as Automation | undefined;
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
    // Stop and draft commands never scan retained automation definitions.
    const all =
      ["publish", "resume"].includes(intent) ||
      (intent === "trigger" && a.triggerEnabled)
        ? (await s.all("automations", ws)).map((r) => r.data as Automation)
        : [];
    if (old && ["save", "publish", "revision"].includes(intent))
      assertDraftVersion(old, input.expectedVersion ?? input.draftVersion);
    if (old?.deletedAt && intent !== "restore")
      return reject("Restore this automation from Trash first.", 409);
    if (a.folderId && !(await s.get("folders", a.folderId, ws)))
      return reject("Folder no longer exists.", 409);
    const now = new Date().toISOString();
    let result: Automation = {
      ...a,
      ...(a.messageNodes
        ? {
            messageNodes: a.messageNodes.map((node) => ({
              ...node,
              sendMode: messageSendMode(node),
            })),
          }
        : {}),
      id: a.id || uuid(),
      status: old?.status || "draft",
      createdAt: old?.createdAt || now,
      updatedAt: now,
      channelStopEpoch: old?.channelStopEpoch,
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
      await workspaceAutomationInput(s, ws, result);
    }
    // The compatibility adapter accepts a historical text-only edit. Once a
    // document has nodes, changing those nodes is authoritative; legacy text
    // edits are converted only when the supplied node document was unchanged.
    if (
      old &&
      (a.dm !== old.dm || a.link !== old.link) &&
      sameJson(a.messageNodes, old.messageNodes)
    ) {
      result.messageNodes = result.messageNodes?.map((node) =>
        node.id === "private-reply" &&
        node.blocks.length === 1 &&
        node.blocks[0].type === "text"
          ? {
              ...node,
              blocks: [
                {
                  ...node.blocks[0],
                  text: `${a.dm}${a.link ? `\n\n${a.link}` : ""}`,
                },
              ],
            }
          : node,
      );
    }
    if (
      old &&
      a.publicReply !== old.publicReply &&
      sameJson(a.graph, old.graph) &&
      result.graph
    ) {
      const edges = result.graph.edges.filter(
        (edge) => result.publicReply || edge.target !== "public-response",
      );
      if (
        result.publicReply &&
        !edges.some((edge) => edge.target === "public-response")
      )
        edges.push({
          id: "comment-trigger:public-response",
          source: "comment-trigger",
          target: "public-response",
        });
      result.graph = { ...result.graph, edges };
    }
    if (
      old &&
      input.commentTriggerConfigured === false &&
      old.commentTriggerConfigured !== false &&
      sameJson(input.entryTriggers, old.entryTriggers)
    )
      result.entryTriggers = [];
    if (
      old?.commentTriggerConfigured === false &&
      input.commentTriggerConfigured === true &&
      sameJson(input.entryTriggers, old.entryTriggers)
    )
      result.entryTriggers = undefined;
    result = currentDocument(result);
    if (intent === "publish" || intent === "resume") {
      const live = intent === "resume" ? liveAutomation(result) : result;
      const entryIssue = triggerIssue(
        live,
        intent === "publish" ? Date.now() : undefined,
      );
      if (entryIssue) return reject(entryIssue, 409);
      for (const trigger of entryTriggers(live)) {
        if (
          ["tag-applied", "tag-removed"].includes(trigger.type) &&
          !(await s.get("tags", trigger.resourceId, ws))
        )
          return reject(
            "Choose an existing workspace tag for this trigger.",
            409,
          );
        if (
          ["sequence-subscribed", "sequence-unsubscribed"].includes(
            trigger.type,
          ) &&
          !(await s.get("sequences", trigger.resourceId, ws))
        )
          return reject(
            "Choose an existing workspace sequence for this trigger.",
            409,
          );
      }
      for (const step of live.steps || []) {
        if (
          step.type === "ai" &&
          (!process.env.OPENAI_API_KEY || !process.env.AI_STEP_MODEL)
        )
          return reject(
            "AI Step requires OPENAI_API_KEY and AI_STEP_MODEL on the backend before publishing.",
            409,
          );
        if (step.type === "actions")
          for (const action of step.actions) {
            if (
              action.type !== "set_field" &&
              !(await s.get("tags", action.tagId, ws))
            )
              return reject(
                "Choose an existing workspace tag for every action.",
                409,
              );
          }
        if (step.type === "start_automation") {
          const target = all.find((a) => a.id === step.automationId);
          if (
            !target ||
            target.deletedAt ||
            target.status !== "active" ||
            target.triggerEnabled === false ||
            liveAutomation(target).channelId !== live.channelId ||
            target.platform !== live.platform
          )
            return reject(
              "Start Automation requires another live automation on this workspace's account.",
              409,
            );
          const visited = new Set<string>();
          const reaches = (id: string): boolean => {
            if (id === live.id) return true;
            if (visited.has(id)) return false;
            visited.add(id);
            const target = all.find((a) => a.id === id);
            return (target ? liveAutomation(target).steps || [] : []).some(
              (s) => s.type === "start_automation" && reaches(s.automationId),
            );
          };
          if (reaches(target.id))
            return reject(
              "Remove the cycle between automations before publishing.",
              409,
            );
        }
      }
      for (const node of live.messageNodes || [])
        for (const block of node.blocks) {
          if (
            block.type === "messenger_list" &&
            process.env.META_MARKETING_MESSAGES_ENABLED !== "true"
          )
            return reject(
              "Messenger List requires Meta marketing-message approval. Enable META_MARKETING_MESSAGES_ENABLED on the backend after approval.",
              409,
            );
          if (block.type === "dynamic") {
            const endpoint = new URL(block.url);
            const allowed = (process.env.DYNAMIC_CONTENT_ALLOWED_ORIGINS || "")
              .split(",")
              .map((x) => x.trim());
            if (
              !allowed.includes(endpoint.origin) ||
              endpoint.username ||
              endpoint.password
            )
              return reject(
                "Enable the dynamic endpoint origin in DYNAMIC_CONTENT_ALLOWED_ORIGINS before publishing.",
                409,
              );
          }
        }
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
          "Reconnect or enable this workspace's account before going live.",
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
          triggersOverlap(p, live)
        );
      });
      if (conflict && result.triggerEnabled !== false)
        return reject(
          `Pause “${conflict.name}” first. Its post selection overlaps this automation.`,
          409,
        );
      const channelFence = await s.get(
        "stop_fences",
        JSON.stringify([ws, "channel", live.channelId]),
        ws,
      );
      result.channelStopEpoch = channelFence?.cutoff || 0;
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
            triggersOverlap(p, live)
          );
        })
      )
        return reject(
          "Another active trigger overlaps this publication. Pause it first.",
          409,
        );
    }
    result.draftVersion =
      (old?.draftVersion || 0) +
      (!old || ["save", "publish", "revision"].includes(intent) ? 1 : 0);
    await s.put("automations", { id: result.id, workspace: ws, data: result });
    if (
      ["publish", "resume"].includes(intent) &&
      entryTriggers(liveAutomation(result)).some(
        (t) => t.enabled && t.type === "date-time",
      )
    )
      await (s.ctx as MutationCtx).scheduler.runAfter(
        0,
        internal.triggers.dateSweep,
        {
          workspace: ws,
          automationId: result.id,
          revisionId: result.publishedRevisionId!,
          cursor: null,
        },
      );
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

export async function workspaceAutomationInput(
  s: Store,
  ws: string,
  input: any,
) {
  const workspace = await s.get("workspaces", ws);
  const channels = await s.all("channels", ws);
  if (channels.length > 1)
    fail(
      "This workspace must manage a single account. Open the account's own workspace.",
      409,
    );
  const channelId = workspace?.channel_id || channels[0]?.id;
  if (!channelId) {
    if (input?.channelId)
      fail("This account is not connected to the current workspace.", 409);
    return input;
  }
  const platform = channelId.split(":")[0];
  // Historical imported IDs may not include a platform prefix.
  const actualPlatform = channels[0]?.data.platform || platform;
  if (input?.channelId && input.channelId !== channelId)
    fail(
      "Automations use this workspace's account. Open another workspace to use a different account.",
      409,
    );
  if (input?.platform && input.platform !== actualPlatform)
    fail("This automation must use the workspace's channel.", 409);
  return { ...input, channelId, platform: actualPlatform };
}

export function assertDraftVersion(old: Automation, expected: unknown) {
  if (!Number.isSafeInteger(expected) || expected !== (old.draftVersion || 0))
    fail(
      "This draft changed in another tab. Your local edits are preserved. Reload the saved draft and reconcile before saving or publishing.",
      409,
    );
}
