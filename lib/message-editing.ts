import type { Automation } from "./types";
import { commentFlow } from "./flow";
import { newStep, type StepType } from "./automation-steps";
import {
  messageNodes,
  type ContentBlock,
  type MessageNode,
} from "./message-content";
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
  position?: { x: number; y: number },
): { patch: Partial<Automation>; step: number } {
  const nodes = messageNodes(a),
    id = `message-${crypto.randomUUID()}`;
  const node: MessageNode = {
    id,
    name: `Send Message ${nodes.length + 1}`,
    sendMode: "within_window",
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
  const connection =
    source && handle ? connectMessage(updated, source, handle, id) : {};
  if (position) {
    const graph = connection.graph || commentFlow(updated);
    connection.graph = {
      version: 1,
      edges: graph.edges,
      positions: {
        ...(connection.graph?.positions ||
          a.graph?.positions ||
          Object.fromEntries(
            commentFlow(a).nodes.map((node) => [
              node.id,
              { x: node.x, y: node.y },
            ]),
          )),
        [id]: {
          x: Math.max(-5000, Math.min(10000, position.x)),
          y: Math.max(-5000, Math.min(10000, position.y)),
        },
      },
    };
  }
  return {
    patch: {
      messageNodes: updated.messageNodes,
      ...connection,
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
    steps: a.steps?.filter((n) => n.id !== id),
    graph: {
      version: 1,
      positions: Object.fromEntries(
        Object.entries(a.graph?.positions || {}).filter(([key]) => key !== id),
      ),
      edges: graph.edges.filter((e) => e.source !== id && e.target !== id),
    },
  };
}

export function addStep(
  a: Partial<Automation>,
  type: StepType,
  source?: string,
  handle?: string,
  position?: { x: number; y: number },
) {
  if ((a.steps?.length || 0) >= 50) return null;
  const node = newStep(type);
  const updated = { ...a, steps: [...(a.steps || []), node] };
  const graph =
    source && handle
      ? connectMessage(updated, source, handle, node.id).graph!
      : {
          version: 1 as const,
          edges: commentFlow(updated).edges,
          positions: Object.fromEntries(
            commentFlow(updated).nodes.map((n) => [n.id, { x: n.x, y: n.y }]),
          ),
        };
  if (position)
    graph.positions[node.id] = {
      x: Math.max(-5000, Math.min(10000, position.x)),
      y: Math.max(-5000, Math.min(10000, position.y)),
    };
  return {
    patch: { steps: updated.steps, graph } as Partial<Automation>,
    step: 100 + updated.steps.length - 1,
    id: node.id,
  };
}

export function duplicateMessage(
  a: Partial<Automation>,
  sourceId: string,
): { patch: Partial<Automation>; step: number; id: string } | null {
  const nodes = messageNodes(a);
  const source = nodes.find((node) => node.id === sourceId);
  if (!source || nodes.length >= 50) return null;
  const duplicate = structuredClone(source);
  const handles = new Map<string, string>();
  const copyButtons = (buttons: typeof source.quickReplies) =>
    buttons.map((button) => {
      const id = crypto.randomUUID();
      handles.set(button.id, id);
      return { ...button, id };
    });
  duplicate.id = `message-${crypto.randomUUID()}`;
  duplicate.sendMode = "within_window";
  duplicate.name = `${source.name.slice(0, 73)} (copy)`;
  duplicate.blocks = duplicate.blocks.map((block) => {
    const id = crypto.randomUUID();
    if (block.type === "text")
      return { ...block, id, buttons: copyButtons(block.buttons) };
    if (block.type === "card" || block.type === "gallery")
      return {
        ...block,
        id,
        cards: block.cards.map((card) => ({
          ...card,
          id: crypto.randomUUID(),
          buttons: copyButtons(card.buttons),
        })),
      };
    return { ...block, id };
  });
  duplicate.quickReplies = copyButtons(duplicate.quickReplies);
  const flow = commentFlow(a);
  const originalPosition = flow.nodes.find((node) => node.id === sourceId)!;
  const position = {
    x: Math.min(9700, originalPosition.x + 340),
    y: Math.min(9700, originalPosition.y + 80),
  };
  // Try nearby free positions for repeated copies without an unbounded search.
  for (let attempt = 0; attempt <= flow.nodes.length; attempt++) {
    if (
      !flow.nodes.some(
        (node) =>
          Math.abs(node.x - position.x) < 280 &&
          Math.abs(node.y - position.y) < 240,
      )
    )
      break;
    position.y = position.y > 9420 ? -4500 : position.y + 280;
  }
  const positions = Object.fromEntries(
    flow.nodes.map((node) => [node.id, { x: node.x, y: node.y }]),
  );
  const copiedEdges = flow.edges
    .filter((edge) => edge.source === sourceId)
    .map((edge) => {
      const sourceHandle =
        handles.get(edge.sourceHandle || "") ||
        (edge.sourceHandle === "response" ? "next" : edge.sourceHandle);
      return {
        id: `${duplicate.id}:${sourceHandle}`,
        source: duplicate.id,
        sourceHandle,
        target: edge.target,
      };
    });
  return {
    id: duplicate.id,
    step: nodes.length + 2,
    patch: {
      messageNodes: [...nodes, duplicate],
      graph: {
        version: 1,
        positions: { ...positions, [duplicate.id]: position },
        edges: [...flow.edges, ...copiedEdges],
      },
    },
  };
}

export function reorderMessageButtons<T extends { id: string }>(
  items: T[],
  id: string,
  target: number,
): T[] {
  const source = items.findIndex((item) => item.id === id);
  if (
    !Number.isInteger(target) ||
    source < 0 ||
    target < 0 ||
    target >= items.length ||
    source === target
  )
    return items;
  const next = [...items];
  const [button] = next.splice(source, 1);
  next.splice(target, 0, button);
  return next;
}

export function duplicateContentBlock(
  a: Partial<Automation>,
  nodeId: string,
  blockId: string,
): Partial<Automation> | null {
  const nodes = messageNodes(a);
  const node = nodes.find((item) => item.id === nodeId);
  const index = node?.blocks.findIndex((block) => block.id === blockId) ?? -1;
  if (
    !node ||
    (nodeId === "private-reply" && node?.sendMode !== "within_window") ||
    index < 0 ||
    node.blocks.length >= 20
  )
    return null;
  const handles = new Map<string, string>();
  const copyButtons = (items: MessageNode["quickReplies"]) =>
    items.map((button) => {
      const id = crypto.randomUUID();
      handles.set(button.id, id);
      return { ...button, id };
    });
  const original = node.blocks[index];
  if (original.type === "collection" || original.type === "messenger_list")
    return null;
  const copy: ContentBlock = {
    ...structuredClone(original),
    id: crypto.randomUUID(),
  };
  if (copy.type === "text") copy.buttons = copyButtons(copy.buttons);
  if (copy.type === "card" || copy.type === "gallery")
    copy.cards = copy.cards.map((card) => ({
      ...card,
      id: crypto.randomUUID(),
      buttons: copyButtons(card.buttons),
    }));
  const flow = commentFlow(a);
  return {
    messageNodes: nodes.map((item) =>
      item.id !== node.id
        ? item
        : {
            ...node,
            blocks: [
              ...node.blocks.slice(0, index + 1),
              copy,
              ...node.blocks.slice(index + 1),
            ],
          },
    ),
    graph: {
      version: 1,
      positions: a.graph?.positions || {},
      edges: [
        ...flow.edges,
        ...flow.edges
          .filter(
            (edge) =>
              edge.source === node.id && handles.has(edge.sourceHandle || ""),
          )
          .map((edge) => {
            const sourceHandle = handles.get(edge.sourceHandle!)!;
            return { ...edge, id: `${node.id}:${sourceHandle}`, sourceHandle };
          }),
      ],
    },
  };
}
