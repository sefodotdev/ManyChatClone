import type { Automation } from "./types";
export function draftContent(a: Partial<Automation>): Partial<Automation> {
  const {
    id,
    draftVersion,
    channelStopEpoch,
    documentVersion,
    status,
    published,
    publishedRevisionId,
    publishedAt,
    createdAt,
    updatedAt,
    triggerEnabled,
    deletedAt,
    ...content
  } = a;
  void id;
  void draftVersion;
  void channelStopEpoch;
  void documentVersion;
  void status;
  void published;
  void publishedRevisionId;
  void publishedAt;
  void createdAt;
  void updatedAt;
  void triggerEnabled;
  void deletedAt;
  // API parsing can reorder object keys. Stable field order keeps a redo back
  // to saved content from being reported as an unsaved edit.
  return Object.fromEntries(
    Object.entries(content).sort(([a], [b]) => a.localeCompare(b)),
  );
}
export type DraftHistory = {
  present: Partial<Automation>;
  past: Partial<Automation>[];
  future: Partial<Automation>[];
};
export type DraftAction =
  | { type: "edit"; patch: Partial<Automation> }
  | {
      type: "replace";
      value:
        Partial<Automation> | ((a: Partial<Automation>) => Partial<Automation>);
    }
  | { type: "undo" }
  | { type: "redo" };
export function draftHistoryReducer(
  state: DraftHistory,
  action: DraftAction,
): DraftHistory {
  const content = draftContent(state.present);
  if (action.type === "undo" || action.type === "redo") {
    const source = action.type === "undo" ? state.past : state.future;
    if (!source.length) return state;
    // Operational state and published revisions never travel backwards with edits.
    const present = { ...state.present };
    for (const key of Object.keys(draftContent(present)))
      delete (present as Record<string, unknown>)[key];
    Object.assign(present, source[source.length - 1]);
    return action.type === "undo"
      ? {
          present,
          past: source.slice(0, -1),
          future: [...state.future, content],
        }
      : {
          present,
          past: [...state.past, content],
          future: source.slice(0, -1),
        };
  }
  let next: Partial<Automation>;
  if (action.type === "replace")
    next =
      typeof action.value === "function"
        ? action.value(state.present)
        : action.value;
  else {
    next = { ...state.present, ...action.patch };
    if (next.graph && action.patch.publicReply !== undefined) {
      const edges = next.graph.edges.filter(
        (e) => next.publicReply || e.target !== "public-response",
      );
      if (
        next.publicReply &&
        !state.present.publicReply &&
        !edges.some((e) => e.target === "public-response")
      )
        edges.push({
          id: "comment-trigger:public-response",
          source: "comment-trigger",
          target: "public-response",
        });
      next.graph = { ...next.graph, edges };
    }
  }
  if (JSON.stringify(content) === JSON.stringify(draftContent(next)))
    return { ...state, present: next };
  return {
    present: next,
    past: [...state.past.slice(-99), content],
    future: [],
  };
}
