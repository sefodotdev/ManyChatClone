import { z } from "zod";
import type { Automation, Platform } from "./types";
export const automationSchema = z
  .object({
    id: z.string().uuid().optional(),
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
    publicReply: z.string().trim().max(1000),
    dm: z.string().trim().min(1).max(900),
    link: z.union([
      z.literal(""),
      z
        .url()
        .max(1000)
        .refine((v) => /^https?:\/\//i.test(v), "Use an http or https link."),
    ]),
    status: z.enum(["draft", "active", "paused"]),
  })
  .refine((a) => a.dm.length + (a.link ? a.link.length + 2 : 0) <= 1000, {
    message:
      "Keep the complete DM, including its link, under 1,000 characters.",
    path: ["dm"],
  })
  .refine((a) => a.trigger !== "keywords" || a.keywords.length > 0, {
    message: "Add at least one keyword.",
    path: ["keywords"],
  });
export type CommentEvent = {
  id: string;
  accountId: string;
  platform: Platform;
  postId: string;
  text: string;
  username: string;
  authorId: string;
  timestamp: number;
};
export function matches(a: Automation, event: CommentEvent) {
  if (
    a.status !== "active" ||
    a.platform !== event.platform ||
    (a.postId && a.postId !== event.postId)
  )
    return false;
  if (a.trigger === "any") return true;
  // Case insensitive whole word/phrase matching, including non-Latin text.
  const text = event.text.normalize("NFKC").toLocaleLowerCase();
  return a.keywords.some((k) => {
    const needle = k
      .normalize("NFKC")
      .toLocaleLowerCase()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      `(?<![\\p{L}\\p{N}_])${needle}(?![\\p{L}\\p{N}_])`,
      "u",
    ).test(text);
  });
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
        change.field === "comments" &&
        typeof v.id === "string" &&
        typeof v.text === "string"
      ) {
        const media = v.media as { id?: string } | undefined;
        if (v.parent_id) continue; // Only top-level comments.
        events.push({
          id: v.id,
          accountId: entry.id,
          platform: "instagram",
          postId: media?.id || "",
          text: v.text,
          username: from?.username || "Instagram user",
          authorId: from?.id || "",
          timestamp: entry.time ? entry.time * 1000 : Date.now(),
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
        if (v.parent_id && v.parent_id !== v.post_id) continue;
        events.push({
          id: v.comment_id,
          accountId: entry.id,
          platform: "facebook",
          postId: String(v.post_id || ""),
          text: v.message,
          username: from?.name || "Facebook user",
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
