import { messageNodeSchema, contentIssue } from "./message-content";
import { automationStepSchema } from "./automation-steps";
import {
  nameVariables,
  renderVariables,
  unknownVariables,
  type VariableValues,
} from "./message-variables";
import { commentGraphSchema } from "./comment-graph";
import { z } from "zod";
import type { Automation, Platform } from "./types";
import { entryTriggerSchema, entryTriggers, triggerContains } from "./triggers";
export const automationSchema = z
  .object({
    id: z.string().uuid().optional(),
    graph: commentGraphSchema.optional(),
    messageNodes: z.array(messageNodeSchema).max(50).optional(),
    steps: z.array(automationStepSchema).max(50).optional(),
    name: z.string().trim().min(1).max(100),
    platform: z.enum(["instagram", "facebook"]),
    channelId: z.string().max(100).default(""),
    postId: z
      .string()
      .regex(/^\d*(?:_\d+)?$/, "Use a valid Meta post ID.")
      .max(100)
      .default(""),
    trigger: z.enum(["any", "keywords"]),
    keywords: z.array(z.string().trim().min(1).max(60)).max(30),
    excludedKeywords: z
      .array(z.string().trim().min(1).max(60))
      .max(30)
      .default([]),
    firstLevelOnly: z.boolean().default(true),
    triggerEnabled: z.boolean().default(true),
    commentTriggerConfigured: z.boolean().optional(),
    entryTriggers: z.array(entryTriggerSchema).max(20).optional(),
    replyVariants: z
      .array(z.string().trim().min(1).max(1000))
      .max(10)
      .default([]),
    firstNameFallback: z.string().trim().max(60).default("there"),
    folderId: z.string().max(100).default(""),
    publicReply: z.string().trim().max(1000),
    dm: z.string().trim().max(900),
    link: z.union([
      z.literal(""),
      z
        .url()
        .max(1000)
        .refine((v) => /^https?:\/\//i.test(v), "Use an http or https link."),
    ]),
    status: z.enum(["draft", "active", "paused"]),
  })
  .refine(
    (a) =>
      a.dm.length > 0 ||
      a.messageNodes?.some(
        (node) => node.id === "private-reply" && node.blocks.length === 0,
      ),
    {
      message: "Add a private reply message.",
      path: ["dm"],
    },
  )
  .refine((a) => a.dm.length + (a.link ? a.link.length + 2 : 0) <= 1000, {
    message:
      "Keep the complete DM, including its link, under 1,000 characters.",
    path: ["dm"],
  })
  .refine(
    (a) =>
      !entryTriggers(a as Partial<Automation>).some(
        (t) => t.enabled && t.type.endsWith("-comment"),
      ) ||
      a.trigger !== "keywords" ||
      a.keywords.length > 0,
    {
      message: "Add at least one keyword.",
      path: ["keywords"],
    },
  )
  .superRefine((a, ctx) => {
    const ids = [
      ...(a.messageNodes || []).map((n) => n.id),
      ...(a.steps || []).map((n) => n.id),
    ];
    if (
      new Set(ids).size !== ids.length ||
      (a.steps || []).some((n) =>
        ["comment-trigger", "public-response", "private-reply"].includes(n.id),
      )
    )
      ctx.addIssue({
        code: "custom",
        path: ["steps"],
        message: "Use unique step IDs.",
      });
    const messages = [a.dm, a.publicReply, ...a.replyVariants];
    if (messages.some((text) => unknownVariables(text).length))
      ctx.addIssue({
        code: "custom",
        path: ["dm"],
        message: "Use a supported contact variable from the variable picker.",
      });
    // Saved drafts may be empty while editing, even when an older revision is live.
    // Publication and delivery still use contentIssue's strict default.
    const issue = contentIssue(a, { allowEmpty: true });
    if (issue)
      ctx.addIssue({ code: "custom", path: ["messageNodes"], message: issue });
    const expanded =
      renderMessage(a.dm, undefined, a.firstNameFallback) +
      (a.link ? `\n\n${a.link}` : "");
    if (expanded.length > 1000)
      ctx.addIssue({
        code: "custom",
        path: ["dm"],
        message:
          "The complete private reply exceeds 1,000 characters after variable fallback expansion.",
      });
    if (
      [a.publicReply, ...a.replyVariants].some(
        (text) =>
          renderMessage(text, undefined, a.firstNameFallback).length > 1000,
      )
    )
      ctx.addIssue({
        code: "custom",
        path: ["replyVariants"],
        message:
          "A public response exceeds 1,000 characters after variable expansion.",
      });
  });
export type CommentEvent = {
  isLive?: boolean;
  id: string;
  accountId: string;
  platform: Platform;
  postId: string;
  text: string;
  username: string;
  authorId: string;
  parentId?: string;
  firstName?: string;
  fullName?: string;
  variables?: VariableValues;
  timestamp: number;
};
export function containsKeyword(text: string, keyword: string) {
  return triggerContains(text, keyword);
}
export function matchReason(a: Automation, event: CommentEvent): string | null {
  if (a.deletedAt || a.status !== "active") return "Automation is not live.";
  if (
    !entryTriggers(a).some(
      (t) =>
        t.enabled &&
        t.type ===
          (event.isLive ? "instagram-live" : `${event.platform}-comment`),
    )
  )
    return "No matching comment trigger is configured.";
  if (a.triggerEnabled === false) return "Comment trigger is disabled.";
  if (a.platform !== event.platform) return "Comment is on another platform.";
  if (a.postId && a.postId !== event.postId)
    return "Comment is on another publication.";
  if (a.firstLevelOnly !== false && event.parentId)
    return "Replies to comments are excluded.";
  const excluded = a.excludedKeywords?.find((k) =>
    containsKeyword(event.text, k),
  );
  if (excluded) return `Excluded keyword matched: ${excluded}.`;
  if (
    a.trigger !== "any" &&
    !a.keywords.some((k) => containsKeyword(event.text, k))
  )
    return "No included word or phrase matched.";
  return null;
}
export function matches(a: Automation, event: CommentEvent) {
  return matchReason(a, event) === null;
}
export function renderMessage(
  text: string,
  firstName: string | undefined,
  fallback = "there",
  values: VariableValues = {},
) {
  return renderVariables(
    text,
    { ...values, first_name: firstName?.trim() || values.first_name },
    fallback,
  );
}
export function extractComments(payload: unknown): CommentEvent[] {
  if (!payload || typeof payload !== "object") return [];
  const p = payload as {
    object?: string;
    entry?: {
      id: string;
      time?: number;
      changes?: { field: string; value: Record<string, unknown> }[];
    }[];
  };
  if (!Array.isArray(p.entry)) return [];
  const events: CommentEvent[] = [];
  for (const entry of p.entry)
    for (const change of entry.changes || []) {
      const v = change.value;
      if (!v || typeof v !== "object") continue;
      const from = v.from as
        { id?: string; username?: string; name?: string } | undefined;
      if (
        p.object === "instagram" &&
        ["comments", "live_comments"].includes(change.field) &&
        typeof (v.id || v.comment_id) === "string" &&
        typeof v.text === "string"
      ) {
        const media = v.media as { id?: string } | undefined;

        events.push({
          id: String(v.id || v.comment_id),
          ...(change.field === "live_comments" ? { isLive: true } : {}),
          parentId: typeof v.parent_id === "string" ? v.parent_id : undefined,
          accountId: entry.id,
          platform: "instagram",
          postId: media?.id || "",
          text: v.text,
          username: from?.username || "Instagram user",
          authorId: from?.id || "",
          timestamp: entry.time
            ? entry.time > 1000000000000
              ? entry.time
              : entry.time * 1000
            : Date.now(),
        });
      }
      if (
        p.object === "page" &&
        change.field === "feed" &&
        v.item === "comment" &&
        v.verb === "add" &&
        typeof v.comment_id === "string" &&
        typeof v.message === "string"
      ) {
        events.push({
          id: v.comment_id,
          parentId:
            typeof v.parent_id === "string" && v.parent_id !== v.post_id
              ? v.parent_id
              : undefined,
          accountId: entry.id,
          platform: "facebook",
          postId: String(v.post_id || ""),
          text: v.message,
          username: from?.name || "Facebook user",
          fullName: from?.name,
          firstName: nameVariables(from?.name).first_name,
          authorId: from?.id || "",
          timestamp:
            typeof v.created_time === "number"
              ? v.created_time * 1000
              : (entry.time || Date.now() / 1000) * 1000,
        });
      }
    }
  return events;
}
