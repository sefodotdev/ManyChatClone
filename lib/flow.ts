import { messageNodes, nodeSummary } from "./message-content";
import { type CommentGraph, commentGraphIssue } from "./comment-graph";
import type { Automation } from "./types";
import { matchReason, renderMessage, type CommentEvent } from "./automation";
import { stepSummary } from "./automation-steps";
// Both builders and the worker use this projection of the SAME saved definition.
// The editor and delivery share the same saved message and connection definitions.
export function commentFlow(a: Partial<Automation>) {
  const nodes = [
    {
      id: "comment-trigger",
      kind: "trigger" as "trigger" | "reply" | "dm" | "step",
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
      label: messageNodes(a)[0].name,
      summary: nodeSummary(messageNodes(a)[0]) || "Add a message",
      step: 2,
      x: 510,
      y: a.publicReply ? 360 : 220,
    },
  ];
  for (const [index, message] of messageNodes(a)
    .filter((n) => n.id !== "private-reply")
    .entries()) {
    nodes.push({
      id: message.id,
      kind: "dm",
      label: message.name,
      summary: nodeSummary(message),
      step: index + 3,
      x: 940 + Math.floor(index / 4) * 430,
      y: 40 + (index % 4) * 320,
    });
  }
  for (const [index, step] of (a.steps || []).entries()) {
    nodes.push({
      id: step.id,
      kind: "step",
      label: step.name,
      summary: stepSummary(step),
      step: 100 + index,
      x: 940 + Math.floor((messageNodes(a).length - 1 + index) / 4) * 430,
      y: 40 + ((messageNodes(a).length - 1 + index) % 4) * 320,
    });
  }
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
      .filter((n) => n.id === "public-response" || n.id === "private-reply")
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
        (n.id === "public-response" || n.id === "private-reply") &&
        !(event.isLive && n.id === "public-response") &&
        (!a.graph ||
          a.graph.edges.some(
            (e) => e.source === "comment-trigger" && e.target === n.id,
          )),
    )
    .map((n) => ({
      action: n.kind as "reply" | "dm",
      nodeId: n.id,
      text: renderMessage(
        n.kind === "reply" ? reply : `${a.dm}${a.link ? `\n\n${a.link}` : ""}`,
        event.firstName,
        a.firstNameFallback,
        event.variables,
      ),
    }));
  return { reason: null, messages };
}
