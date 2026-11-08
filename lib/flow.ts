import { type CommentGraph, commentGraphIssue } from "./comment-graph";
import type { Automation } from "./types";
import { matchReason, renderMessage, type CommentEvent } from "./automation";
// Both builders and the worker use this projection of the SAME saved definition.
// Only executable comment-trigger and text-response nodes are represented.
export function commentFlow(a: Partial<Automation>) {
  const nodes = [
    {
      id: "comment-trigger",
      kind: "trigger" as const,
      label: "Comment trigger",
      summary:
        a.trigger === "any"
          ? "Any comment"
          : (a.keywords || []).join(", ") || "Add included keywords",
      step: 0,
      x: 80,
      y: 220,
    },
    ...(a.publicReply
      ? [
          {
            id: "public-response",
            kind: "reply" as const,
            label: "Public response",
            summary: a.replyVariants?.length
              ? `${a.replyVariants.length} random variant(s)`
              : a.publicReply,
            step: 1,
            x: 510,
            y: 50,
          },
        ]
      : []),
    {
      id: "private-reply",
      kind: "dm" as const,
      label: "Initial private reply",
      summary: a.dm || "Add a message",
      step: 2,
      x: 510,
      y: a.publicReply ? 360 : 220,
    },
  ];
  for (const node of nodes) {
    const position =
      a.graph?.positions[
        node.id as keyof NonNullable<Automation["graph"]>["positions"]
      ];
    if (position) {
      node.x = position.x;
      node.y = position.y;
    }
  }
  const edges: CommentGraph["edges"] =
    a.graph?.edges ||
    nodes
      .filter((n) => n.kind !== "trigger")
      .map((n) => ({
        id: `comment-trigger:${n.id}`,
        source: "comment-trigger",
        target: n.kind === "reply" ? "public-response" : "private-reply",
      }));
  return { version: 1, nodes, edges };
}
export function evaluateCommentFlow(
  a: Automation,
  event: CommentEvent,
  chooseVariant: (count: number) => number = () => 0,
) {
  const reason = matchReason(a, event) || commentGraphIssue(a);
  if (reason) return { reason, messages: [] };
  const variants = a.replyVariants?.length ? a.replyVariants : [a.publicReply];
  const reply = a.publicReply ? variants[chooseVariant(variants.length)] : "";
  const messages = commentFlow(a)
    .nodes.filter(
      (n) =>
        n.kind !== "trigger" &&
        (!a.graph || a.graph.edges.some((e) => e.target === n.id)),
    )
    .map((n) => ({
      action: n.kind as "reply" | "dm",
      nodeId: n.id,
      text: renderMessage(
        n.kind === "reply" ? reply : `${a.dm}${a.link ? `\n\n${a.link}` : ""}`,
        event.firstName,
        a.firstNameFallback,
      ),
    }));
  return { reason: null, messages };
}
