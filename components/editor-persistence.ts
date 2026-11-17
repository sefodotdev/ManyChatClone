"use client";
import { canonicalDraft } from "@/lib/automation-document";
import { automationSchema } from "@/lib/automation";
import { commentGraphIssue } from "@/lib/comment-graph";
import {
  draftContent,
  draftHistoryReducer,
  type DraftHistory,
} from "@/lib/draft-history";
import { commentDraft as newAutomation } from "@/lib/templates";
import type { Automation, Channel } from "@/lib/types";
import { bindWorkspaceChannel } from "@/lib/workspace-channel";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
export type Intent =
  "save" | "publish" | "pause" | "resume" | "trigger" | "revision";
export type KeywordDraft = {
  value: string;
  editing: number | null;
  error: string;
};
export type SaveDraft = (
  a: Partial<Automation>,
  intent: Intent,
  revisionId?: string,
  quiet?: boolean,
) => Promise<Automation>;
export function useDraftPersistence({
  initial,
  workspaceChannel,
  onSave,
  onDirty,
  draftStorageKey,
  initialHistory,
  onHistoryChange,
  published,
}: {
  initial: Partial<Automation>;
  workspaceChannel?: Channel;
  onSave: SaveDraft;
  onDirty: (dirty: boolean) => void;
  draftStorageKey: string;
  initialHistory?: DraftHistory | null;
  onHistoryChange?: (history: DraftHistory) => void;
  published: boolean;
}) {
  const initialDocument = canonicalDraft(
    bindWorkspaceChannel({ ...newAutomation, ...initial }, workspaceChannel),
  );
  const [documentHistory, dispatch] = useReducer(
    draftHistoryReducer,
    initialHistory
      ? {
          ...initialHistory,
          present: canonicalDraft(initialHistory.present),
          past: initialHistory.past.map(canonicalDraft),
          future: initialHistory.future.map(canonicalDraft),
        }
      : {
          present: initialDocument,
          past: [],
          future: [],
        },
  );
  const form = useMemo(
    () => bindWorkspaceChannel(documentHistory.present, workspaceChannel),
    [documentHistory.present, workspaceChannel],
  );
  useEffect(() => {
    onHistoryChange?.(documentHistory);
  }, [documentHistory, onHistoryChange]);
  const savedContent = useRef(JSON.stringify(draftContent(initialDocument)));
  const latestForm = useRef(form),
    hasEdited = useRef(false),
    autoRequest = useRef<Promise<Automation> | null>(null),
    failedAutosave = useRef(""),
    savedId = useRef(initial.id),
    savedVersion = useRef(initial.draftVersion || 0);
  const [autosaving, setAutosaving] = useState(false),
    [autosaveError, setAutosaveError] = useState("");
  useEffect(() => {
    latestForm.current = form;
  }, [form]);
  const setForm = (
    value:
      Partial<Automation> | ((a: Partial<Automation>) => Partial<Automation>),
  ) => dispatch({ type: "replace", value });

  const [keywordDrafts, setKeywordDrafts] = useState<
      Record<string, KeywordDraft>
    >({}),
    [documentDirty, setDirty] = useState(!initial.id),
    [saving, setSaving] = useState(false),
    [recovery, setRecovery] = useState<Partial<Automation> | null>(null),
    [storageReady, setStorageReady] = useState(false),
    [error, setError] = useState(""),
    [specific, setSpecific] = useState(!!initialDocument.postId);
  const dirty =
    documentDirty ||
    Object.values(keywordDrafts).some(
      (draft) => !!draft.value.trim() || draft.editing !== null,
    );
  const recoveryKeywords = useRef<Record<string, KeywordDraft>>({});
  const previousStorageKey = useRef(draftStorageKey);
  useEffect(() => {
    try {
      if (previousStorageKey.current !== draftStorageKey) {
        sessionStorage.removeItem(previousStorageKey.current);
        previousStorageKey.current = draftStorageKey;
      }
      const stored = sessionStorage.getItem(draftStorageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object" && parsed.version === 1) {
          setRecovery(parsed.draft);
          recoveryKeywords.current = parsed.keywordDrafts || {};
        }
      }
    } catch {
      /* Local storage may be disabled; server drafts still work. */
    }
    setStorageReady(true);
  }, [draftStorageKey]);
  useEffect(() => {
    if (!storageReady || recovery) return;
    try {
      if (!dirty) {
        sessionStorage.removeItem(draftStorageKey);
        return;
      }
      const { published, publishedRevisionId, publishedAt, status, ...draft } =
        form;
      void published;
      void publishedRevisionId;
      void publishedAt;
      void status;
      sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({ version: 1, draft, keywordDrafts }),
      );
    } catch {
      /* Server save status remains independent of browser storage. */
    }
  }, [form, dirty, draftStorageKey, storageReady, recovery, keywordDrafts]);
  useEffect(() => {
    onDirty(dirty);
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      onDirty(false);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty, onDirty]);
  async function save(intent: Intent, revisionId?: string) {
    setSaving(true);
    setError("");
    try {
      if (
        ["save", "publish"].includes(intent) &&
        Object.values(keywordDrafts).some(
          (draft) => !!draft.value.trim() || draft.editing !== null,
        )
      )
        throw new Error(
          "Finish adding or editing keywords before saving. Use Add/Update or Cancel in the keyword editor.",
        );
      if (specific && !form.postId && ["save", "publish"].includes(intent))
        throw new Error("Select a publication or enter its Meta post ID.");
      if (intent === "publish") {
        const issue = commentGraphIssue(form);
        if (issue) throw new Error(issue);
      }
      const parsed = automationSchema.safeParse(form);
      if (!parsed.success)
        throw new Error(
          parsed.error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("\n"),
        );
      await autoRequest.current;

      const saved = await onSave(
        {
          ...form,
          id: form.id || savedId.current,
          draftVersion: savedVersion.current,
        },
        intent,
        revisionId,
      );
      savedId.current = saved.id;
      savedVersion.current = saved.draftVersion || 0;
      failedAutosave.current = "";
      setAutosaveError("");
      try {
        sessionStorage.removeItem(draftStorageKey);
      } catch {}
      setForm(saved);
      savedContent.current = JSON.stringify(draftContent(saved));
      setDirty(false);
      setSpecific(!!saved.postId);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  }
  const unfinishedKeywords = Object.values(keywordDrafts).some(
    (draft) => !!draft.value.trim() || draft.editing !== null,
  );
  const autosaveValid =
    automationSchema.safeParse(form).success &&
    !(specific && !form.postId) &&
    !unfinishedKeywords;
  useEffect(() => {
    if (
      !storageReady ||
      recovery ||
      saving ||
      autosaving ||
      published ||
      !documentDirty ||
      !hasEdited.current ||
      !autosaveValid
    )
      return;
    const fingerprint = JSON.stringify(draftContent(form));
    if (fingerprint === failedAutosave.current) return;
    const timer = setTimeout(() => {
      const snapshot = form;
      setAutosaving(true);
      setAutosaveError("");
      const request = onSave(
        {
          ...snapshot,
          id: snapshot.id || savedId.current,
          draftVersion: savedVersion.current,
        },
        "save",
        undefined,
        true,
      );
      autoRequest.current = request;
      void request
        .then((saved) => {
          savedId.current = saved.id;
          savedVersion.current = saved.draftVersion || 0;
          savedContent.current = JSON.stringify(
            draftContent({ ...saved, ...draftContent(snapshot) }),
          );
          const unchanged =
            JSON.stringify(draftContent(latestForm.current)) === fingerprint;
          // Retain editable whitespace as well as newer edits. A server-normalized
          // response must not remove the space a person just typed between words.
          setForm((current) => ({ ...saved, ...draftContent(current) }));
          if (unchanged) {
            setDirty(false);
            try {
              sessionStorage.removeItem(draftStorageKey);
            } catch {}
          } else {
            // The next pass saves the edits made while this request was in flight.
            setDirty(true);
          }
          failedAutosave.current = "";
        })
        .catch((error: unknown) => {
          failedAutosave.current = fingerprint;
          setAutosaveError(
            (error as Error).message || "Changes could not be saved.",
          );
        })
        .finally(() => {
          autoRequest.current = null;
          setAutosaving(false);
        });
    }, 700);
    return () => clearTimeout(timer);
  }, [
    form,
    documentDirty,
    autosaveValid,
    storageReady,
    recovery,
    saving,
    autosaving,
    published,
    draftStorageKey,
    onSave,
  ]);

  function restoreRecovery() {
    if (!recovery) return;
    savedVersion.current = recovery.draftVersion ?? 0;
    hasEdited.current = true;
    setForm((current) => ({ ...current, ...canonicalDraft(recovery) }));
    setKeywordDrafts(recoveryKeywords.current);
    setSpecific(!!recovery.postId);
    setDirty(true);
    setRecovery(null);
  }
  return {
    initialDocument,
    documentHistory,
    dispatch,
    form,
    savedContent,
    hasEdited,
    setForm,
    autosaving,
    autosaveError,
    keywordDrafts,
    setKeywordDrafts,
    documentDirty,
    setDirty,
    saving,
    setSaving,
    recovery,
    setRecovery,
    error,
    setError,
    specific,
    setSpecific,
    autosaveValid,
    dirty,
    restoreRecovery,
    save,
  };
}
