import { z } from "zod";
import type { Automation } from "./types";
export const commentNodeIds = [
  "comment-trigger",
  "public-response",
  "private-reply",
] as const;
export type CommentNodeId = (typeof commentNodeIds)[number];
export const commentGraphSchema = z
  .object({
    version: z.literal(1),
    positions: z.partialRecord(
      z.enum(commentNodeIds),
      z.object({
        x: z.number().finite().min(-5000).max(5000),
        y: z.number().finite().min(-5000).max(5000),
      }),
    ),
    edges: z
      .array(
        z.object({
          id: z.string().min(1).max(100),
          source: z.literal("comment-trigger"),
          target: z.enum(["public-response", "private-reply"]),
        }),
      )
      .max(2),
  })
  .superRefine((graph, ctx) => {
    if (
      new Set(graph.edges.map((e) => e.target)).size !== graph.edges.length ||
      new Set(graph.edges.map((e) => e.id)).size !== graph.edges.length
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Each response can have only one connection from the comment trigger.",
      });
  });
export type CommentGraph = z.infer<typeof commentGraphSchema>;
export function commentGraphIssue(a: Partial<Automation>): string | null {
  if (!a.graph) return null; // Legacy rules have the original implicit connections.
  const targets = new Set(a.graph.edges.map((e) => e.target));
  if (!targets.has("private-reply"))
    return "Connect the comment trigger to the private reply before publishing.";
  if (a.publicReply && !targets.has("public-response"))
    return "Connect the public response to the comment trigger, or remove that response.";
  if (!a.publicReply && targets.has("public-response"))
    return "Remove the connection to the missing public response.";
  return null;
}
