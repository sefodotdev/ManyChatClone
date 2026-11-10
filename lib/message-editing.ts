import type { Automation } from "./types";
import { commentFlow } from "./flow";
import { messageNodes, type MessageNode } from "./message-content";
export function connectMessage(
  a: Partial<Automation>,
  source: string,
  handle: string,
  target: string,
): Partial<Automation> {
  const flow = commentFlow(a);
  return {
    graph: {
      version: 1,
      positions:
        a.graph?.positions ||
        Object.fromEntries(flow.nodes.map((n) => [n.id, { x: n.x, y: n.y }])),
      edges: [
        ...flow.edges.filter(
          (e) => e.source !== source || e.sourceHandle !== handle,
        ),
        ...(target
          ? [
              {
                id: `${source}:${handle}`,
                source,
                sourceHandle: handle,
                target,
              },
            ]
          : []),
      ],
    },
  };
}
export function addMessage(
  a: Partial<Automation>,
  source?: string,
  handle?: string,
): { patch: Partial<Automation>; step: number } {
  const nodes = messageNodes(a),
    id = `message-${crypto.randomUUID()}`;
  const node: MessageNode = {
    id,
    name: `Send Message ${nodes.length + 1}`,
    blocks: [
      {
        id: `text-${crypto.randomUUID()}`,
        type: "text",
        text: "Write your message here.",
        buttons: [],
      },
    ],
    quickReplies: [],
  };
  const updated = { ...a, messageNodes: [...nodes, node] };
  return {
    patch: {
      messageNodes: updated.messageNodes,
      ...(source && handle ? connectMessage(updated, source, handle, id) : {}),
    },
    step: nodes.length + 2,
  };
}
export function removeMessage(
  a: Partial<Automation>,
  id: string,
): Partial<Automation> {
  const graph = commentFlow(a);
  return {
    messageNodes: messageNodes(a).filter((n) => n.id !== id),
    graph: {
      version: 1,
      positions: Object.fromEntries(
        Object.entries(a.graph?.positions || {}).filter(([key]) => key !== id),
      ),
      edges: graph.edges.filter((e) => e.source !== id && e.target !== id),
    },
  };
}
