import type { Automation } from "./types";
import {
  messageNodes,
  messageSendMode,
  messageNodeSchema,
} from "./message-content";
import { entryTriggers, entryTriggerSchema } from "./triggers";
import { commentFlow } from "./flow";
export type CurrentAutomation = Automation & {
  documentVersion: 1;
  messageNodes: NonNullable<Automation["messageNodes"]>;
  entryTriggers: NonNullable<Automation["entryTriggers"]>;
  steps: NonNullable<Automation["steps"]>;
  graph: NonNullable<Automation["graph"]>;
};
// Historical text-only/implicit-graph input is converted at this boundary.
// Current runtime decisions consume explicit nodes, triggers and edges.
export function currentDocument(a: Automation): CurrentAutomation {
  if (
    a.documentVersion === 1 &&
    a.messageNodes &&
    a.entryTriggers &&
    a.steps &&
    a.graph
  )
    return a as CurrentAutomation;
  return canonicalDraft(a) as CurrentAutomation;
}
// Normalize editable drafts before the first request, so a server response
// cannot introduce a stale implicit graph or message representation mid-edit.
export function canonicalDraft(a: Partial<Automation>): Partial<Automation> {
  const graph = commentFlow(a);
  return {
    ...a,
    documentVersion: 1,
    messageNodes: messageNodes(a).map((n) => ({
      ...n,
      sendMode: messageSendMode(n),
    })),
    entryTriggers: entryTriggers(a),
    steps: a.steps || [],
    graph: a.graph || { version: 1, positions: {}, edges: graph.edges },
  };
}
export function hydrateAutomation(input: unknown): Automation {
  const a = input as Partial<Automation>;
  // Defaults are historical missing values, never invented business evidence.
  return {
    channelId: "",
    postId: "",
    keywords: [],
    publicReply: "",
    dm: "",
    link: "",
    createdAt: "",
    updatedAt: "",
    ...a,
    ...(a.entryTriggers
      ? {
          entryTriggers: a.entryTriggers.map((t) =>
            entryTriggerSchema.parse(t),
          ),
        }
      : {}),
    ...(a.messageNodes
      ? { messageNodes: a.messageNodes.map((n) => messageNodeSchema.parse(n)) }
      : {}),
    ...(a.published ? { published: hydrateAutomation(a.published) } : {}),
  } as Automation;
}
export function publishedAutomation(input: unknown): CurrentAutomation {
  const a = hydrateAutomation(input);
  return currentDocument(hydrateAutomation(displayedAutomation(a, true)));
}
export function automationTarget(
  flows: Automation[],
  id: string,
  channelId: string,
): CurrentAutomation | undefined {
  const row = flows.find(
    (a) =>
      a.id === id &&
      !a.deletedAt &&
      a.status === "active" &&
      a.triggerEnabled !== false,
  );
  const flow = row && publishedAutomation(row);
  return flow?.channelId === channelId ? flow : undefined;
}
export function displayedAutomation(
  a: Partial<Automation>,
  published: boolean,
): Partial<Automation> {
  return published
    ? {
        ...(a.published || a),
        id: a.id,
        status: a.status,
        channelStopEpoch: a.channelStopEpoch,
        triggerEnabled: a.triggerEnabled,
        deletedAt: a.deletedAt,
        publishedRevisionId: a.publishedRevisionId,
      }
    : a;
}
