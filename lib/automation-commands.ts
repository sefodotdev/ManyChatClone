import { operation } from "./operations";
import { automationSchema } from "./automation";
import type { Automation } from "./types";
export type DraftIntent =
  "save" | "publish" | "pause" | "resume" | "restore" | "trigger" | "revision";
export function automationCommand(
  a: Partial<Automation>,
  intent: DraftIntent,
  revisionId?: string,
) {
  const expectedVersion = a.draftVersion || 0;
  if (intent === "save" || intent === "publish")
    return operation(intent === "save" ? "saveDraft" : "publishDraft", {
      document: automationSchema.parse(a),
      expectedVersion,
    });
  if (!a.id) throw new Error("Save the draft first.");
  if (intent === "revision") {
    if (!revisionId) throw new Error("Choose a revision.");
    return operation("restoreRevision", {
      id: a.id,
      revisionId,
      expectedVersion,
    });
  }
  if (intent === "trigger")
    return operation("setTrigger", {
      id: a.id,
      enabled: a.triggerEnabled !== false,
    });
  return operation("setAutomationState", { id: a.id, state: intent });
}
