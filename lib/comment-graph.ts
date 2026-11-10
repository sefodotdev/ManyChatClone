import { z } from "zod";
import type { Automation } from "./types";
import { contentIssue, messageNodes, nodeButtons } from "./message-content";
export const commentNodeIds = [
  "comment-trigger",
  "public-response",
  "private-reply",
] as const;
export type CommentNodeId = string;
const nodeId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/u);
export const commentGraphSchema = z
  .object({
    version: z.literal(1),
    positions: z.record(
      nodeId,
      z.object({
        x: z.number().finite().min(-5000).max(10000),
        y: z.number().finite().min(-5000).max(10000),
      }),
    ),
    edges: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          source: nodeId,
          target: nodeId,
          sourceHandle: nodeId.optional(),
        }),
      )
      .max(300),
  })
  .superRefine((graph, ctx) => {
    for (const e of graph.edges) {
      if (
        (e.source === "comment-trigger" &&
          (!["public-response", "private-reply"].includes(e.target) ||
            e.sourceHandle)) ||
        (e.source !== "comment-trigger" &&
          (["comment-trigger", "public-response", "private-reply"].includes(
            e.target,
          ) ||
            !e.sourceHandle)) ||
        e.source === "public-response" ||
        e.source === e.target
      )
        ctx.addIssue({
          code: "custom",
          message: "Connect a valid output to a message.",
        });
    }
    const outputs = graph.edges.map((e) =>
      e.source === "comment-trigger"
        ? `${e.source}:${e.target}`
        : `${e.source}:${e.sourceHandle}`,
    );
    if (
      new Set(outputs).size !== outputs.length ||
      new Set(graph.edges.map((e) => e.id)).size !== graph.edges.length
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Each output can connect to one message only. Use unique connection IDs.",
      });
  });
export type CommentGraph = z.infer<typeof commentGraphSchema>;
export function commentGraphIssue(a: Partial<Automation>): string | null {
  const content = contentIssue(a);
  if (content) return content;
  if (!a.graph)
    return a.messageNodes &&
      (a.messageNodes.length > 1 ||
        a.messageNodes.some((n) =>
          nodeButtons(n).some((b) => b.action === "node"),
        ))
      ? "Connect every message before publishing."
      : null;
  const edges = a.graph.edges,
    nodes = messageNodes(a);
  const targets = new Set(
    edges.filter((e) => e.source === "comment-trigger").map((e) => e.target),
  );
  if (!targets.has("private-reply"))
    return "Connect the comment trigger to the private reply before publishing.";
  if (a.publicReply && !targets.has("public-response"))
    return "Connect the public response to the comment trigger, or remove that response.";
  if (!a.publicReply && targets.has("public-response"))
    return "Remove the connection to the missing public response.";
  for (const edge of edges) {
    if (edge.source === "comment-trigger") {
      if (
        !["public-response", "private-reply"].includes(edge.target) ||
        edge.sourceHandle
      )
        return "The comment trigger connects only to the initial responses.";
      continue;
    }
    const source = nodes.find((n) => n.id === edge.source);
    if (
      !source ||
      !nodes.some((n) => n.id === edge.target) ||
      edge.target === "private-reply"
    )
      return "Remove connections to missing or initial messages.";
    const handle = edge.sourceHandle;
    const button =
      source &&
      nodeButtons(source).find((b) => b.id === handle && b.action === "node");
    const canNext =
      source.id !== "private-reply" &&
      !nodeButtons(source).some((b) => b.action === "node");
    if (
      !button &&
      !(handle === "next" && canNext) &&
      !(
        handle === "response" &&
        source.id === "private-reply" &&
        !nodeButtons(source).some((b) => b.action === "node")
      )
    )
      return "Connect a message from a valid button or next-step output.";
  }
  for (const node of nodes)
    for (const button of nodeButtons(node).filter((b) => b.action === "node")) {
      if (
        !edges.some((e) => e.source === node.id && e.sourceHandle === button.id)
      )
        return `Choose a next message for “${button.title}” in ${node.name}.`;
    }
  const visited = new Set<string>(),
    active = new Set<string>();
  function walk(id: string): boolean {
    if (active.has(id)) return false;
    if (visited.has(id)) return true;
    visited.add(id);
    active.add(id);
    for (const edge of edges.filter((e) => e.source === id))
      if (!walk(edge.target)) return false;
    active.delete(id);
    return true;
  }
  if (!walk("comment-trigger"))
    return "Remove the cycle from your message connections.";
  if (nodes.some((n) => !visited.has(n.id)))
    return "Connect every message to the flow or remove unused messages.";
  return null;
}
