"use client";
import Select, { SelectItem } from "./select";
import { formatDate, outcomeLabel } from "@/lib/format";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  useReducer,
  useMemo,
} from "react";
import Link from "next/link";
import type { Automation, Channel, Media, FlowMetrics } from "@/lib/types";
import { automationSchema, renderMessage } from "@/lib/automation";
import { useApi, useCachedQuery } from "./data-cache";
import { Icon } from "./icons";
import Modal from "./modal";
import FlowCanvas from "./flow-canvas";
import InlineNodeName from "./inline-node-name";
import EditorOverflow from "./editor-overflow";
import NodeInspector, { useMobileNodeEditor } from "./node-inspector";
import {
  draftContent,
  draftHistoryReducer,
  type DraftHistory,
} from "@/lib/draft-history";
import { commentGraphIssue, type CommentGraph } from "@/lib/comment-graph";
import { commentFlow, evaluateCommentFlow } from "@/lib/flow";
type Intent = "save" | "publish" | "pause" | "resume" | "trigger" | "revision";
type KeywordDraft = { value: string; editing: number | null; error: string };
const emptyKeywordDraft: KeywordDraft = { value: "", editing: null, error: "" };
type Revision = { id: string; created: string; data: Automation };
import { commentDraft } from "@/lib/templates";
import { publicationIssues } from "@/lib/publication";
import { bindWorkspaceChannel } from "@/lib/workspace-channel";
import ChannelAvatar from "./channel-avatar";
import MessageComposer from "./message-composer";
import VariableTextarea from "./variable-textarea";
import { messageNodes, nodeSummary, nodeButtons } from "@/lib/message-content";
import {
  addMessage,
  removeMessage,
  duplicateMessage,
  addStep,
} from "@/lib/message-editing";
import ConversationPreview from "./conversation-preview";
import StepSettings from "./step-settings";
import TriggerPicker from "./trigger-picker";
import TriggerOverview from "./trigger-overview";
import TriggerSettings from "./trigger-settings";
import { triggerChoice, triggerName } from "@/lib/trigger-catalog";
import {
  entryTriggers,
  commentEntry,
  hasWindowEntry,
  hasCommentEntry,
  newEntryTrigger,
  triggerSummary,
  type EntryTrigger,
  type TriggerType,
} from "@/lib/triggers";
import { stepSummary } from "@/lib/automation-steps";
export const newAutomation = commentDraft;
export default function Editor({
  initial,
  channels,
  onSave,
  onBack,
  onDirty,
  draftStorageKey,
  timezone,
  initialHistory,
  onHistoryChange,
  onToggleNavigation,
  navigationOpen,
  onManage,
}: {
  initial: Partial<Automation>;
  channels: Channel[];
  onSave: (
    a: Partial<Automation>,
    intent: Intent,
    revisionId?: string,
    quiet?: boolean,
  ) => Promise<Automation>;
  onBack: () => void;
  onToggleNavigation: () => void;
  navigationOpen: boolean;
  onManage: (id: string, action: "duplicate" | "delete") => Promise<void>;
  onDirty: (dirty: boolean) => void;
  draftStorageKey: string;
  timezone: string;
  initialHistory?: DraftHistory | null;
  onHistoryChange?: (history: DraftHistory) => void;
}) {
  const api = useApi();
  const mobile = useMobileNodeEditor();
  const automationTitle = useRef<HTMLInputElement>(null);
  const [confirmation, setConfirmation] = useState<"delete" | "revert" | null>(
    null,
  );
  const workspaceChannel = channels.length === 1 ? channels[0] : undefined;
  const initialDocument = bindWorkspaceChannel(
    { ...newAutomation, ...initial },
    workspaceChannel,
  );
  const [documentHistory, dispatch] = useReducer(
    draftHistoryReducer,
    initialHistory || {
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
    savedId = useRef(initial.id);
  const [autosaving, setAutosaving] = useState(false),
    [autosaveError, setAutosaveError] = useState("");
  useEffect(() => {
    latestForm.current = form;
  }, [form]);
  const setForm = (
    value:
      Partial<Automation> | ((a: Partial<Automation>) => Partial<Automation>),
  ) => dispatch({ type: "replace", value });
  const [builderView, setBuilderView] = useState<"flow" | "basic">("flow"),
    [step, setStep] = useState(0),
    [triggerEditing, setTriggerEditing] = useState(false),
    [selectedTriggerId, setSelectedTriggerId] = useState("comment"),
    [triggerPickerOpen, setTriggerPickerOpen] = useState(false),
    [inspectorOpen, setInspectorOpen] = useState(true),
    [inspectorRequested, setInspectorRequested] = useState(false),
    [previewOpen, setPreviewOpen] = useState(false),
    [previewTab, setPreviewTab] = useState<"preview" | "test">("preview"),
    [publishReview, setPublishReview] = useState(false),
    [previewSource, setPreviewSource] = useState<"draft" | "published">(
      "draft",
    ),
    [postSearch, setPostSearch] = useState(""),
    [keywordDrafts, setKeywordDrafts] = useState<Record<string, KeywordDraft>>(
      {},
    ),
    [resultsOpen, setResultsOpen] = useState(false),
    [documentDirty, setDirty] = useState(!initial.id),
    [saving, setSaving] = useState(false),
    [recovery, setRecovery] = useState<Partial<Automation> | null>(null),
    [storageReady, setStorageReady] = useState(false),
    [error, setError] = useState(""),
    [morePosts, setMorePosts] = useState<Media[]>([]),
    [moreAfter, setAfter] = useState<string | null | undefined>(undefined),
    [loadingMorePosts, setLoadingPosts] = useState(false),
    [morePostError, setPostError] = useState(""),
    [specific, setSpecific] = useState(!!initialDocument.postId),
    [comment, setComment] = useState("Please send the LINK"),
    [testPost, setTestPost] = useState(initial.postId || ""),
    [nested, setNested] = useState(false),
    [testName, setTestName] = useState(""),
    [previewVariant, setPreviewVariant] = useState(0),
    [result, setResult] = useState<string | null>(null),
    [history, setHistory] = useState<Revision[] | null>(null),
    [published, setPublished] = useState(false),
    [revisionPreview, setRevisionPreview] = useState<Revision | null>(null);
  const mediaQuery = useCachedQuery<{ data: Media[]; after: string | null }>(
    form.channelId
      ? `/api/channels?media=${encodeURIComponent(form.channelId)}`
      : null,
  );
  const posts = [
    ...(mediaQuery.data?.data ?? []),
    ...morePosts.filter(
      (post) => !mediaQuery.data?.data.some((item) => item.id === post.id),
    ),
  ];
  const after =
    moreAfter === undefined ? (mediaQuery.data?.after ?? null) : moreAfter;
  const loadingPosts =
    loadingMorePosts || (!mediaQuery.data && mediaQuery.isLoading);
  const postError = morePostError || mediaQuery.error?.message;
  const metricsQuery = useCachedQuery<{ metrics: FlowMetrics }>(
    initial.id ? `/api/automations?id=${encodeURIComponent(initial.id)}` : null,
  );
  const metrics = metricsQuery.data?.metrics;
  useEffect(() => {
    if (metricsQuery.error) setError(metricsQuery.error.message);
  }, [metricsQuery.error]);
  useEffect(() => {
    if (!previewOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    document.getElementById("preview-tab-preview")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewOpen(false);
    };
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
      if (previous?.isConnected) previous.focus();
    };
  }, [previewOpen]);
  const inspectorVisible = inspectorOpen && (!mobile || inspectorRequested);
  const selectedTrigger =
    entryTriggers(published ? form.published || form : form).find(
      (t) => t.id === selectedTriggerId,
    ) || entryTriggers(published ? form.published || form : form)[0];
  const inspectorMessage =
    step >= 2
      ? messageNodes(published ? form.published || form : form)[step - 2]
      : undefined;
  const inspectorStep =
    step >= 100
      ? (published ? form.published || form : form).steps?.[step - 100]
      : undefined;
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
  const mediaGeneration = useRef(0),
    platform = form.platform || "instagram",
    channel = channels.find((c) => c.id === form.channelId),
    selectedPost = posts.find((p) => p.id === form.postId);
  const variants = form.replyVariants?.length
    ? form.replyVariants
    : [form.publicReply || ""];
  const controlsLocked = saving || published;
  const previewDocument =
    previewSource === "published"
      ? { ...(form.published || form), triggerEnabled: form.triggerEnabled }
      : form;
  const previewChannel = channels.find(
    (c) => c.id === previewDocument.channelId,
  );
  const previewVariants = previewDocument.replyVariants?.length
    ? previewDocument.replyVariants
    : [previewDocument.publicReply || ""];
  const setKeywordDraft = useCallback(
    (label: string, draft: KeywordDraft) =>
      setKeywordDrafts((previous) => ({ ...previous, [label]: draft })),
    [],
  );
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
  useEffect(() => {
    mediaGeneration.current++;
    setMorePosts([]);
    setAfter(undefined);
    setPostError("");
    setLoadingPosts(false);
    return () => {
      mediaGeneration.current++;
    };
  }, [form.channelId]);
  const update = useCallback((patch: Partial<Automation>) => {
    hasEdited.current = true;
    dispatch({ type: "edit", patch });
    setDirty(true);
    setResult(null);
    setError("");
  }, []);
  function updateEntries(triggers: EntryTrigger[]) {
    const next = { ...form, entryTriggers: triggers };
    const privateMode = hasCommentEntry(next) || !hasWindowEntry(next);
    update({
      entryTriggers: triggers,
      commentTriggerConfigured: hasCommentEntry(next),
      ...(form.messageNodes
        ? {
            messageNodes: form.messageNodes.map((node) =>
              node.id === "private-reply"
                ? {
                    ...node,
                    sendMode: privateMode
                      ? ("private_reply" as const)
                      : ("within_window" as const),
                    name: ["Initial private reply", "First message"].includes(
                      node.name,
                    )
                      ? privateMode
                        ? "Initial private reply"
                        : "First message"
                      : node.name,
                  }
                : node,
            ),
          }
        : {}),
    });
  }
  function chooseTrigger(type: TriggerType) {
    const triggers = entryTriggers(form),
      existing = triggers.find((trigger) => trigger.type === type);
    const trigger = existing || {
      ...newEntryTrigger(type),
      ...(type === "facebook-qr" ? { enabled: false } : {}),
    };
    if (!existing) updateEntries([...triggers, trigger]);
    setSelectedTriggerId(trigger.id);
    setTriggerPickerOpen(false);
    setTriggerEditing(type !== "facebook-shop");
  }
  const travel = useCallback(
    (type: "undo" | "redo") => {
      if (saving || published) return;
      const next = draftHistoryReducer(documentHistory, { type });
      hasEdited.current = true;
      dispatch({ type });
      setDirty(
        JSON.stringify(draftContent(next.present)) !== savedContent.current,
      );
      setSpecific(!!next.present.postId);
      setResult(null);
      setError("");
    },
    [documentHistory, saving, published],
  );
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest(
          "input,textarea,select,[contenteditable=true],[role=dialog]",
        )
      )
        return;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        ["z", "y"].includes(event.key.toLowerCase())
      ) {
        event.preventDefault();
        travel(
          event.shiftKey || event.key.toLowerCase() === "y" ? "redo" : "undo",
        );
      }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [travel]);
  const selectNode = useCallback((selected: number) => {
    setPreviewOpen(false);
    setStep(selected);
    setTriggerEditing(false);
    setInspectorRequested(true);
    setInspectorOpen(true);
  }, []);
  const deselectNode = useCallback(() => setInspectorOpen(false), []);
  const changeGraph = useCallback(
    (graph: CommentGraph) => update({ graph }),
    [update],
  );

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
        { ...form, id: form.id || savedId.current },
        intent,
        revisionId,
      );
      savedId.current = saved.id;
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
  async function loadMore() {
    if (!after || !form.channelId) return;
    const generation = mediaGeneration.current;
    setLoadingPosts(true);
    setPostError("");
    try {
      const r = await api<{ data: Media[]; after: string | null }>(
        `/api/channels?media=${encodeURIComponent(form.channelId)}&after=${encodeURIComponent(after)}`,
      );
      if (generation === mediaGeneration.current) {
        setMorePosts((p) => [
          ...p,
          ...r.data.filter((x) => !p.some((y) => y.id === x.id)),
        ]);
        setAfter(r.after);
      }
    } catch (e) {
      if (generation === mediaGeneration.current)
        setPostError((e as Error).message);
    } finally {
      if (generation === mediaGeneration.current) setLoadingPosts(false);
    }
  }
  function setVariants(items: string[]) {
    update({ replyVariants: items, publicReply: items[0] || "" });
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
        { ...snapshot, id: snapshot.id || savedId.current },
        "save",
        undefined,
        true,
      );
      autoRequest.current = request;
      void request
        .then((saved) => {
          savedId.current = saved.id;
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

  async function manage(action: "duplicate" | "delete") {
    if (!form.id) return;
    if (action === "duplicate" && dirty && !(await save("save"))) return;
    setSaving(true);
    setError("");
    try {
      await onManage(form.id, action);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
      setConfirmation(null);
    }
  }
  function revertToPublished() {
    if (!form.published) return;
    hasEdited.current = true;
    const next = { ...form };
    for (const key of Object.keys(draftContent(next)))
      delete (next as Record<string, unknown>)[key];
    Object.assign(next, draftContent(form.published));
    setForm(next);
    setDirty(JSON.stringify(draftContent(next)) !== savedContent.current);
    setKeywordDrafts({});
    setSpecific(!!next.postId);
    setPublished(false);
    setConfirmation(null);
    setError("");
    setResult(null);
    setStep(0);
  }
  const saveLabel =
    saving || autosaving
      ? "Saving…"
      : autosaveError
        ? "Couldn't save"
        : dirty
          ? "Unsaved changes"
          : "Saved";
  const writeBusy = saving || autosaving;
  return (
    <div className="editor node-editor compact-editor">
      <header className="editor-header" aria-label="Automation toolbar">
        <div className="editor-identity">
          <button
            type="button"
            className="icon-button editor-navigation-toggle"
            aria-label="Toggle navigation"
            aria-expanded={navigationOpen}
            onClick={onToggleNavigation}
          >
            <Icon name="list" />
          </button>
          <button
            className="back-link"
            onClick={onBack}
            aria-label="My automations"
          >
            <Icon name="back" size={18} />
            <span>Automations</span>
          </button>
          <Icon
            name="right"
            size={14}
            className="editor-breadcrumb-separator"
          />
          <div className="editor-name">
            <input
              ref={automationTitle}
              className="automation-title"
              aria-label="Automation name"
              maxLength={100}
              size={Math.max(6, (form.name || "").length)}
              value={form.name || ""}
              disabled={controlsLocked}
              onChange={(e) => update({ name: e.target.value })}
            />
            <button
              type="button"
              className="icon-button editor-rename"
              aria-label="Rename automation"
              title="Rename automation"
              disabled={controlsLocked}
              onClick={() => {
                automationTitle.current?.focus();
                automationTitle.current?.select();
              }}
            >
              <Icon name="edit" size={16} />
            </button>
          </div>
          <span
            className={`status ${form.status}`}
            title={outcomeLabel(form.status || "draft")}
          >
            <span />
            {outcomeLabel(form.status || "draft")}
          </span>
        </div>
        <div className="editor-header-actions">
          <div className="editor-tools" role="group" aria-label="Editor tools">
            <span
              className={`save-state ${dirty ? "is-dirty" : ""}`}
              role="status"
              title={
                autosaveError ||
                (dirty && !autosaveValid
                  ? "Complete the current fields to save automatically."
                  : saveLabel)
              }
            >
              {mobile ? (
                <>
                  <Icon
                    name={dirty || writeBusy ? "clock" : "check"}
                    size={17}
                  />
                  <span>{saveLabel}</span>
                </>
              ) : (
                <button
                  type="button"
                  className="editor-save-indicator"
                  aria-label="Save draft"
                  title={
                    autosaveError
                      ? "Retry saving draft"
                      : "Changes save automatically. Click to save now."
                  }
                  disabled={controlsLocked || autosaving}
                  onClick={() => save("save")}
                >
                  <Icon
                    name={dirty || writeBusy ? "clock" : "check"}
                    size={17}
                  />
                  <span>{saveLabel}</span>
                </button>
              )}
            </span>
            <div
              className="editor-history-controls"
              role="group"
              aria-label="Edit history"
            >
              <button
                className="button secondary small"
                disabled={controlsLocked || !documentHistory.past.length}
                aria-label="Undo"
                title="Undo (Ctrl/Cmd+Z outside text fields)"
                onClick={() => travel("undo")}
              >
                <Icon name="undo" size={19} />
                <span className="sr-only">Undo</span>
              </button>
              <button
                className="button secondary small"
                disabled={controlsLocked || !documentHistory.future.length}
                aria-label="Redo"
                title="Redo (Ctrl/Cmd+Shift+Z)"
                onClick={() => travel("redo")}
              >
                <Icon name="redo" size={19} />
                <span className="sr-only">Redo</span>
              </button>
            </div>
            <button
              className="button secondary small editor-preview"
              aria-expanded={previewOpen}
              aria-controls="automation-preview"
              onClick={() => {
                setPreviewSource(published ? "published" : "draft");
                setResult(null);
                setPreviewTab("preview");
                setInspectorOpen(false);
                setPreviewOpen(!previewOpen);
              }}
            >
              <Icon name="play" size={16} />
              Preview
            </button>
          </div>
          <div
            className="editor-publication-actions"
            role="group"
            aria-label="Save and publish"
          >
            {mobile && (
              <button
                className="button secondary small editor-save"
                disabled={controlsLocked || autosaving}
                aria-label="Save draft"
                title="Save draft"
                onClick={() => save("save")}
              >
                <Icon name="save" size={18} />
                <span>Save draft</span>
              </button>
            )}
            <button
              className="button primary small editor-publish"
              disabled={controlsLocked || autosaving}
              onClick={() => {
                setError("");
                setPublishReview(true);
              }}
            >
              {form.published ? "Update" : "Publish"}
            </button>
            <EditorOverflow
              items={[
                {
                  label: "Duplicate",
                  icon: "copy",
                  disabled: !form.id || writeBusy || published,
                  title: !form.id
                    ? "Save this draft before duplicating"
                    : "Duplicate this automation as a draft",
                  onSelect: () => {
                    void manage("duplicate");
                  },
                },
                {
                  label: "Show version history",
                  icon: "clock",
                  disabled: !form.id || writeBusy,
                  onSelect: () => {
                    api<{ revisions: Revision[] }>(
                      `/api/automations?id=${form.id}`,
                    )
                      .then((result) => setHistory(result.revisions))
                      .catch((e) => setError(e.message));
                  },
                },
                ...(metrics
                  ? [
                      {
                        label: "View automation results",
                        icon: "activity" as const,
                        onSelect: () => setResultsOpen(true),
                      },
                    ]
                  : []),
                ...(form.published
                  ? [
                      {
                        label: published ? "Edit draft" : "View published",
                        icon: "automation" as const,
                        disabled: saving,
                        onSelect: () => setPublished(!published),
                      },
                    ]
                  : []),
                ...(form.status === "paused" && form.published
                  ? [
                      {
                        label: "Resume published",
                        icon: "play" as const,
                        disabled: writeBusy || dirty,
                        title: "Resume the saved published revision",
                        onSelect: () => {
                          void save("resume");
                        },
                      },
                    ]
                  : []),
                ...(form.status === "active"
                  ? [
                      {
                        label: "Pause",
                        icon: "pause" as const,
                        disabled: writeBusy || dirty,
                        title: dirty
                          ? "Save or discard changes before pausing"
                          : undefined,
                        onSelect: () => {
                          void save("pause");
                        },
                      },
                    ]
                  : []),
                {
                  label: "Basic builder",
                  icon: "list",
                  divider: true,
                  checked: builderView === "basic",
                  onSelect: () => {
                    setBuilderView("basic");
                    setInspectorRequested(false);
                    setInspectorOpen(true);
                  },
                },
                {
                  label: "Flow builder",
                  icon: "grid",
                  checked: builderView === "flow",
                  onSelect: () => {
                    setBuilderView("flow");
                    setInspectorRequested(false);
                  },
                },
                {
                  label: "Delete",
                  icon: "trash",
                  danger: true,
                  divider: true,
                  disabled: !form.id || writeBusy,
                  onSelect: () => setConfirmation("delete"),
                },
                ...(form.published
                  ? [
                      {
                        label: "Revert to published",
                        icon: "undo" as const,
                        danger: true,
                        divider: true,
                        disabled: writeBusy || published,
                        onSelect: () => setConfirmation("revert"),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </header>
      {(error || autosaveError) && (
        <div role="alert" className="error-inline validation-summary">
          {error ||
            `Autosave failed: ${autosaveError} Your edits are kept on this device. Use Save draft to retry.`}
        </div>
      )}
      <div
        className={`node-builder-layout ${inspectorVisible && !previewOpen ? "has-inspector" : ""} ${previewOpen ? "has-preview" : ""} ${builderView === "basic" ? "basic-builder-layout" : ""}`}
      >
        {builderView === "basic" ? (
          <section
            className="basic-step-list"
            aria-label="Comment automation steps"
          >
            <h2>Starting step</h2>
            <button
              className={`basic-step ${step === 0 ? "selected" : ""}`}
              onClick={() => selectNode(0)}
            >
              <Icon name="automation" />
              <strong>When...</strong>
              <span>
                {entryTriggers(published ? form.published || form : form).length
                  ? `${entryTriggers(published ? form.published || form : form).length} configured trigger(s)`
                  : "Add a trigger"}
              </span>
            </button>
            <h2>Independent responses</h2>
            {[1, 2].map((index) => (
              <button
                className={`basic-step ${step === index ? "selected" : ""}`}
                key={index}
                onClick={() => selectNode(index)}
              >
                <Icon name={index === 1 ? "comment" : "send"} />
                <strong>
                  {index === 1
                    ? "Public response (optional)"
                    : "Initial private reply"}
                </strong>
                <span>
                  {index === 1
                    ? (published ? form.published || form : form).publicReply ||
                      "No public response configured"
                    : nodeSummary(
                        messageNodes(
                          published ? form.published || form : form,
                        )[0],
                      )}
                </span>
              </button>
            ))}
            {messageNodes(published ? form.published || form : form)
              .filter((n) => n.id !== "private-reply")
              .map((n, i) => (
                <button
                  key={n.id}
                  className={`basic-step ${step === i + 3 ? "selected" : ""}`}
                  onClick={() => selectNode(i + 3)}
                >
                  <Icon name="send" />
                  <strong>{n.name}</strong>
                  <span>{nodeSummary(n)}</span>
                </button>
              ))}
            {(published ? form.published || form : form).steps?.map(
              (node, i) => (
                <button
                  key={node.id}
                  className={`basic-step ${step === 100 + i ? "selected" : ""}`}
                  onClick={() => selectNode(100 + i)}
                >
                  <Icon name="flow" />
                  <strong>{node.name}</strong>
                  <span>{stepSummary(node)}</span>
                </button>
              ),
            )}
            <p className="field-hint">
              Public and private responses start independently from a matching
              comment. Layout and connections are shared with Flow builder.
            </p>
            {commentGraphIssue(published ? form.published || form : form) && (
              <p className="error-inline">
                {commentGraphIssue(published ? form.published || form : form)}{" "}
                Open Flow builder to repair connections.
              </p>
            )}
          </section>
        ) : (
          <FlowCanvas
            a={published ? form.published || form : form}
            channels={channels}
            readOnly={published || saving}
            onSelect={selectNode}
            onDeselect={deselectNode}
            onNewTrigger={() => {
              selectNode(0);
              setTriggerPickerOpen(true);
            }}
            onGraphChange={changeGraph}
            onAddStep={(type, source, handle, position) => {
              const added = addStep(form, type, source, handle, position);
              if (added) {
                update(added.patch);
                selectNode(added.step);
              }
            }}
            onAddMessage={(source, handle, position) => {
              const { patch, step } = addMessage(
                form,
                source,
                handle,
                position,
              );
              update(patch);
              selectNode(step);
            }}
            onDuplicateMessage={(id) => {
              const copy = duplicateMessage(form, id);
              if (!copy) return;
              update(copy.patch);
              selectNode(copy.step);
              return copy.id;
            }}
            onRemoveMessage={(id) => {
              update(removeMessage(form, id));
              deselectNode();
            }}
            onAddPublic={() => {
              const reply =
                "Thanks for your comment. Please check your message requests.";
              if (form.graph) {
                const positions = { ...form.graph.positions };
                if (
                  positions["private-reply"]?.x === 510 &&
                  positions["private-reply"]?.y === 220
                )
                  positions["private-reply"] = { x: 510, y: 360 };
                update({
                  publicReply: reply,
                  replyVariants: [reply],
                  graph: {
                    ...form.graph,
                    positions,
                    edges: [
                      ...form.graph.edges.filter(
                        (edge) => edge.target !== "public-response",
                      ),
                      {
                        id: "comment-trigger:public-response",
                        source: "comment-trigger",
                        target: "public-response",
                      },
                    ],
                  },
                });
              } else setVariants([reply]);
              selectNode(1);
            }}
            onRemovePublic={() => {
              const graph = commentFlow(form);
              update({
                publicReply: "",
                replyVariants: [],
                graph: {
                  version: 1,
                  positions: Object.fromEntries(
                    graph.nodes
                      .filter((node) => node.id !== "public-response")
                      .map((node) => [node.id, { x: node.x, y: node.y }]),
                  ),
                  edges: graph.edges.filter(
                    (edge) => edge.target !== "public-response",
                  ),
                },
              });
              deselectNode();
            }}
          />
        )}
        {inspectorVisible && !previewOpen && (
          <NodeInspector fullScreen={mobile} onClose={deselectNode}>
            <div
              className={`inspector-topbar ${step === 0 ? "trigger-inspector-header" : ""} ${inspectorMessage ? "message-inspector-header" : ""} ${inspectorStep && ["randomizer", "smart_delay"].includes(inspectorStep.type) ? `control-step-header control-${inspectorStep.type}` : ""}`}
            >
              {step === 0 && triggerEditing && selectedTrigger ? (
                <>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="All triggers"
                    onClick={() => setTriggerEditing(false)}
                  >
                    <Icon name="back" size={20} />
                  </button>
                  <InlineNodeName
                    key={selectedTrigger.id}
                    kind="trigger"
                    value={triggerName(selectedTrigger)}
                    disabled={published || saving}
                    onChange={(name) =>
                      updateEntries(
                        entryTriggers(form).map((trigger) =>
                          trigger.id === selectedTrigger.id
                            ? { ...trigger, name }
                            : trigger,
                        ),
                      )
                    }
                  />
                </>
              ) : inspectorStep ? (
                <>
                  {["randomizer", "smart_delay"].includes(
                    inspectorStep.type,
                  ) && (
                    <span className="inspector-control-icon">
                      <Icon
                        name={
                          inspectorStep.type === "randomizer"
                            ? "randomizer"
                            : "clock"
                        }
                        size={23}
                      />
                    </span>
                  )}
                  <InlineNodeName
                    key={inspectorStep.id}
                    kind="step"
                    value={inspectorStep.name}
                    disabled={published || saving}
                    onChange={(name) =>
                      update({
                        steps: form.steps?.map((s) =>
                          s.id === inspectorStep.id ? { ...s, name } : s,
                        ),
                      })
                    }
                  />
                </>
              ) : inspectorMessage ? (
                <InlineNodeName
                  key={inspectorMessage.id}
                  value={inspectorMessage.name}
                  disabled={published || saving}
                  onChange={(name) =>
                    update({
                      messageNodes: messageNodes(form).map((node) =>
                        node.id === inspectorMessage.id
                          ? { ...node, name }
                          : node,
                      ),
                    })
                  }
                />
              ) : (
                <span>
                  <Icon
                    name={step === 0 ? "automation" : "comment"}
                    size={18}
                  />
                  {["When...", "Public response"][step]}
                </span>
              )}
              <button
                className="icon-button"
                aria-label="Close node settings"
                onClick={() => setInspectorOpen(false)}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            {step === 0 && !triggerEditing ? (
              <div className="builder-form trigger-inspector-body">
                <TriggerOverview
                  a={published ? form.published || form : form}
                  disabled={controlsLocked}
                  onAdd={() => setTriggerPickerOpen(true)}
                  onToggle={(id) =>
                    updateEntries(
                      entryTriggers(form).map((trigger) =>
                        trigger.id === id
                          ? { ...trigger, enabled: !trigger.enabled }
                          : trigger,
                      ),
                    )
                  }
                  onEdit={(trigger) => {
                    setSelectedTriggerId(trigger.id);
                    setTriggerEditing(true);
                  }}
                  onRemove={(id) =>
                    updateEntries(
                      entryTriggers(form).filter(
                        (trigger) => trigger.id !== id,
                      ),
                    )
                  }
                  onSelect={selectNode}
                  onGraphChange={changeGraph}
                />
              </div>
            ) : published ? (
              <div className="published-panel">
                <h2>Published revision</h2>
                <p>
                  Live content is read-only. Return to the draft to make
                  changes.
                </p>
                <Definition a={form.published || form} />
                <p className="field-hint">
                  Revision: {form.publishedRevisionId}
                </p>
              </div>
            ) : step === 0 &&
              selectedTrigger &&
              !commentEntry(selectedTrigger.type) ? (
              <section className="builder-form trigger-detail-body">
                <fieldset disabled={saving} className="editor-fields">
                  <TriggerSettings
                    trigger={selectedTrigger}
                    channel={channel}
                    onChange={(next) =>
                      updateEntries(
                        entryTriggers(form).map((trigger) =>
                          trigger.id === next.id ? next : trigger,
                        ),
                      )
                    }
                  />
                </fieldset>
              </section>
            ) : (
              <section className="builder-form">
                {step < 2 ? (
                  <div className="step-heading">
                    <h1>{["When...", "Public response"][step]}</h1>
                    <p>
                      {step === 0
                        ? "Choose posts and matching rules for this workspace's account."
                        : "An optional response under the matching comment."}
                    </p>
                  </div>
                ) : inspectorStep ? (
                  ["randomizer", "smart_delay"].includes(
                    inspectorStep.type,
                  ) ? null : (
                    <p className="field-hint">{stepSummary(inspectorStep)}</p>
                  )
                ) : (
                  <p className="message-delivery-mode">
                    Send{" "}
                    <span>
                      {inspectorMessage?.sendMode === "within_window"
                        ? "within 24 hour window"
                        : inspectorMessage?.id === "private-reply"
                          ? "as Private Reply"
                          : "within 24 hour window"}
                    </span>
                  </p>
                )}
                {step === 0 && selectedTrigger && (
                  <TriggerSettings
                    trigger={selectedTrigger}
                    channel={channel}
                    onChange={(next) =>
                      updateEntries(
                        entryTriggers(form).map((trigger) =>
                          trigger.id === next.id ? next : trigger,
                        ),
                      )
                    }
                  />
                )}
                {step === 0 && form.id && (
                  <label className="check-field live-trigger-toggle">
                    <input
                      type="checkbox"
                      checked={form.triggerEnabled !== false}
                      disabled={saving || dirty}
                      onChange={async (e) => {
                        setSaving(true);
                        try {
                          const saved = await onSave(
                            { ...form, triggerEnabled: e.target.checked },
                            "trigger",
                          );
                          setForm(saved);
                        } catch (e) {
                          setError((e as Error).message);
                        } finally {
                          setSaving(false);
                        }
                      }}
                    />
                    Comment trigger enabled
                    {dirty && (
                      <small>
                        Save draft before changing live trigger state.
                      </small>
                    )}
                  </label>
                )}
                {step === 1 && (
                  <div className="inspector-connection">
                    <Icon name="link" size={16} />
                    <span>
                      {commentFlow(form).edges.some(
                        (e) =>
                          e.target ===
                          (step === 1 ? "public-response" : "private-reply"),
                      )
                        ? "Connected to comment trigger"
                        : "Not connected to trigger"}
                    </span>
                    {!commentFlow(form).edges.some(
                      (e) =>
                        e.target ===
                        (step === 1 ? "public-response" : "private-reply"),
                    ) && (
                      <button
                        className="text-button"
                        onClick={() => {
                          const graph = commentFlow(form);
                          const target =
                            step === 1 ? "public-response" : "private-reply";
                          changeGraph({
                            version: 1,
                            positions: form.graph?.positions || {},
                            edges: [
                              ...graph.edges.filter((e) => e.target !== target),
                              {
                                id: `comment-trigger:${target}`,
                                source: "comment-trigger",
                                target,
                              },
                            ] as CommentGraph["edges"],
                          });
                        }}
                      >
                        Connect
                      </button>
                    )}
                  </div>
                )}
                <fieldset disabled={saving} className="editor-fields">
                  {step === 0 && (
                    <>
                      <p className="field-label">Workspace account</p>
                      {channel && (
                        <div
                          className={`info-note ${channel.health === "error" ? "error-inline" : ""}`}
                        >
                          <ChannelAvatar
                            name={channel.name}
                            platform={channel.platform}
                            pictureUrl={channel.pictureUrl}
                            compact
                          />
                          <p>
                            <strong>{channel.name}</strong>
                            <br />
                            {channel.enabled === false
                              ? "This account is disabled. Enable it in Settings → Account."
                              : channel.healthMessage ||
                                "All automations in this workspace use this account."}
                          </p>
                        </div>
                      )}
                      {!channel && (
                        <p className="error-inline">
                          This workspace's account is disconnected. Reconnect it
                          before publishing.
                        </p>
                      )}
                      <Link className="text-button" href="/settings/channels">
                        Manage this account
                        <Icon name="right" size={15} />
                      </Link>
                      <label className="field-label" htmlFor="scope">
                        Publication scope
                      </label>
                      <Select
                        id="scope"
                        value={specific ? "specific" : "all"}
                        onValueChange={(value) => {
                          setSpecific(value === "specific");
                          update({ postId: "" });
                        }}
                      >
                        <SelectItem value="all">All posts</SelectItem>
                        <SelectItem value="specific">
                          A specific post
                        </SelectItem>
                      </Select>
                      {specific && (
                        <div className="specific-post">
                          <label className="field-label" htmlFor="post">
                            Select a publication
                          </label>
                          <label className="field-label" htmlFor="post-search">
                            Filter loaded publications
                          </label>
                          <input
                            id="post-search"
                            value={postSearch}
                            onChange={(e) => setPostSearch(e.target.value)}
                            placeholder="Search captions or IDs already loaded"
                          />
                          <p className="field-hint">
                            Filters only loaded results. Load more to include
                            older publications; your selected post is retained.
                          </p>
                          <Select
                            id="post"
                            value={
                              posts.some((p) => p.id === form.postId)
                                ? form.postId
                                : ""
                            }
                            onValueChange={(value) => {
                              update({ postId: value });
                              setTestPost(value);
                            }}
                          >
                            <SelectItem value="">
                              Choose a loaded publication
                            </SelectItem>
                            {posts
                              .filter(
                                (p) =>
                                  p.id === form.postId ||
                                  `${p.id} ${p.caption || p.message || ""}`
                                    .toLowerCase()
                                    .includes(postSearch.toLowerCase()),
                              )
                              .map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {(p.caption || p.message || p.id).slice(
                                    0,
                                    100,
                                  )}
                                </SelectItem>
                              ))}
                          </Select>
                          {selectedPost ? (
                            <article className="publication-preview">
                              {safeUrl(
                                selectedPost.thumbnail_url ||
                                  selectedPost.full_picture ||
                                  selectedPost.media_url,
                              ) && (
                                <img
                                  src={
                                    selectedPost.thumbnail_url ||
                                    selectedPost.full_picture ||
                                    selectedPost.media_url
                                  }
                                  alt="Selected publication"
                                />
                              )}
                              <div>
                                <p>
                                  {selectedPost.caption ||
                                    selectedPost.message ||
                                    "No caption returned."}
                                </p>
                                <small>
                                  {selectedPost.timestamp ||
                                  selectedPost.created_time
                                    ? formatDate(
                                        selectedPost.timestamp ||
                                          selectedPost.created_time!,
                                        timezone,
                                      )
                                    : "Publication date unavailable"}
                                </small>
                                {safeUrl(
                                  selectedPost.permalink ||
                                    selectedPost.permalink_url,
                                ) && (
                                  <a
                                    className="text-button"
                                    target="_blank"
                                    rel="noreferrer"
                                    href={
                                      selectedPost.permalink ||
                                      selectedPost.permalink_url
                                    }
                                  >
                                    View on{" "}
                                    {platform === "instagram"
                                      ? "Instagram"
                                      : "Facebook"}
                                    <Icon name="external" size={15} />
                                  </a>
                                )}
                              </div>
                            </article>
                          ) : form.postId ? (
                            <p className="info-note">
                              This ID is outside the loaded publications. Its
                              availability is unverified; load more or select
                              another publication.
                            </p>
                          ) : null}
                          {loadingPosts && (
                            <p role="status" className="muted">
                              Loading publications…
                            </p>
                          )}
                          {postError && (
                            <p role="alert" className="error-inline">
                              {postError}
                            </p>
                          )}
                          {after && (
                            <button
                              className="button secondary small"
                              disabled={loadingPosts}
                              onClick={loadMore}
                            >
                              Load more publications
                            </button>
                          )}
                          {!posts.length && !loadingPosts && (
                            <p className="field-hint">
                              {channel
                                ? "No publications returned. You can enter an ID."
                                : "Select a connected account to browse publications."}
                            </p>
                          )}
                          <label className="field-label" htmlFor="post-id">
                            Meta post ID
                          </label>
                          <input
                            id="post-id"
                            maxLength={100}
                            value={form.postId || ""}
                            onChange={(e) => {
                              update({ postId: e.target.value });
                              setTestPost(e.target.value);
                            }}
                          />
                        </div>
                      )}
                      <label className="field-label" htmlFor="match-mode">
                        Comment matching
                      </label>
                      <Select
                        id="match-mode"
                        value={form.trigger}
                        onValueChange={(value) =>
                          update({
                            trigger: value as Automation["trigger"],
                          })
                        }
                      >
                        <SelectItem value="keywords">
                          Included words or phrases
                        </SelectItem>
                        <SelectItem value="any">Any comment</SelectItem>
                      </Select>
                      {form.trigger === "keywords" && (
                        <KeywordEditor
                          drafts={keywordDrafts}
                          onDraft={setKeywordDraft}
                          label="Included keywords"
                          items={form.keywords || []}
                          onChange={(keywords) => update({ keywords })}
                        />
                      )}
                      <KeywordEditor
                        drafts={keywordDrafts}
                        onDraft={setKeywordDraft}
                        label="Excluded keywords"
                        items={form.excludedKeywords || []}
                        onChange={(excludedKeywords) =>
                          update({ excludedKeywords })
                        }
                      />
                      <p className="field-hint">
                        Whole words and phrases, regardless of capitalization.
                        Excluded words always take priority.
                      </p>
                      <label className="check-field">
                        <input
                          type="checkbox"
                          checked={form.firstLevelOnly !== false}
                          onChange={(e) =>
                            update({ firstLevelOnly: e.target.checked })
                          }
                        />
                        First-level comments only
                      </label>
                      <p className="field-hint">
                        When off, replies with a parent comment ID may match.
                        Your own account comments are always suppressed.
                      </p>
                    </>
                  )}
                  {step === 1 && (
                    <>
                      <label className="check-field">
                        <input
                          type="checkbox"
                          checked={!!form.publicReply}
                          onChange={(e) =>
                            setVariants(
                              e.target.checked
                                ? [
                                    "Thanks for your comment. Please check your message requests.",
                                  ]
                                : [],
                            )
                          }
                        />
                        Reply under the comment
                      </label>
                      {form.publicReply !== "" &&
                        variants.map((text, i) => (
                          <div key={i} className="variant-editor">
                            <VariableTextarea
                              disabled={saving}
                              id={`reply-${i}`}
                              label={`Reply variant ${i + 1}`}
                              rows={3}
                              maxLength={1000}
                              value={text}
                              onChange={(value) => {
                                const items = [...variants];
                                items[i] = value;
                                update({
                                  replyVariants: items,
                                  publicReply: items[0] || " ",
                                });
                              }}
                            />
                            <div className="row-actions">
                              <span className="muted">{text.length}/1000</span>
                              <button
                                className="text-button"
                                disabled={i === 0}
                                aria-label={`Move reply variant ${i + 1} up`}
                                onClick={() => {
                                  const items = [...variants];
                                  [items[i - 1], items[i]] = [
                                    items[i],
                                    items[i - 1],
                                  ];
                                  setVariants(items);
                                }}
                              >
                                Move up
                              </button>
                              <button
                                className="text-button danger-text"
                                aria-label={`Remove reply variant ${i + 1}`}
                                onClick={() =>
                                  setVariants(
                                    variants.filter((_, n) => n !== i),
                                  )
                                }
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      {form.publicReply && (
                        <button
                          className="button secondary small"
                          disabled={variants.length >= 10}
                          onClick={() => setVariants([...variants, ""])}
                        >
                          <Icon name="plus" size={16} />
                          Add reply variant
                        </button>
                      )}
                      <div className="info-note">
                        <Icon name="info" />
                        <p>
                          One variant is selected randomly per matching comment
                          and stored before sending. Retries use that same text.
                          Public and private outcomes are recorded separately.
                        </p>
                      </div>
                    </>
                  )}
                  {inspectorStep && (
                    <StepSettings
                      step={inspectorStep}
                      a={form}
                      onChange={update}
                      onSelect={selectNode}
                      timezone={timezone}
                    />
                  )}
                  {step >= 2 && step < 100 && (
                    <MessageComposer
                      disabled={saving}
                      a={form}
                      nodeId={
                        messageNodes(form)[step - 2]?.id || "private-reply"
                      }
                      onChange={update}
                      onSelect={selectNode}
                    />
                  )}
                </fieldset>
              </section>
            )}
            <div className="inspector-footer">
              {step === 0 && triggerEditing && !published && (
                <button
                  type="button"
                  className="button primary full"
                  disabled={writeBusy || (!dirty && !autosaveError)}
                  onClick={() => void save("save")}
                >
                  {writeBusy
                    ? "Saving…"
                    : autosaveError
                      ? "Retry save"
                      : dirty
                        ? "Save"
                        : "✓ Saved"}
                </button>
              )}
              <button
                className="button primary full"
                onClick={() => setInspectorOpen(false)}
              >
                Done
                <Icon name="check" size={16} />
              </button>
              <small>
                {published
                  ? "Published content is read-only."
                  : "Changes are kept in your draft. Publish when ready."}
              </small>
            </div>
          </NodeInspector>
        )}
        {triggerPickerOpen && !controlsLocked && (
          <TriggerPicker
            platform={platform}
            configured={entryTriggers(form).map((trigger) => trigger.type)}
            onClose={() => setTriggerPickerOpen(false)}
            onChoose={chooseTrigger}
          />
        )}
        {previewOpen && (
          <aside
            id="automation-preview"
            className="automation-preview-panel"
            aria-label="Automation preview"
            onKeyDown={(event) => {
              if (event.key === "Escape") setPreviewOpen(false);
            }}
          >
            <div className="automation-preview-toolbar">
              <div
                className="preview-tabs"
                role="tablist"
                aria-label="Automation preview mode"
              >
                {(["preview", "test"] as const).map((tab) => (
                  <button
                    type="button"
                    role="tab"
                    key={tab}
                    id={`preview-tab-${tab}`}
                    aria-selected={previewTab === tab}
                    aria-controls={`preview-pane-${tab}`}
                    tabIndex={previewTab === tab ? 0 : -1}
                    onClick={() => setPreviewTab(tab)}
                    onKeyDown={(event) => {
                      if (
                        ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                          event.key,
                        )
                      ) {
                        event.preventDefault();
                        const next =
                          event.key === "Home"
                            ? "preview"
                            : event.key === "End"
                              ? "test"
                              : tab === "preview"
                                ? "test"
                                : "preview";
                        setPreviewTab(next);
                        document.getElementById(`preview-tab-${next}`)?.focus();
                      }
                    }}
                  >
                    {tab === "preview" ? "Preview" : "Test"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close preview"
                onClick={() => setPreviewOpen(false)}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="preview-source-control">
              <label className="field-label" htmlFor="preview-source">
                Content to preview
              </label>
              <Select
                id="preview-source"
                value={previewSource}
                onValueChange={(value) => {
                  setPreviewSource(value as "draft" | "published");
                  setResult(null);
                }}
              >
                <SelectItem value="draft">Working draft</SelectItem>
                <SelectItem value="published" disabled={!form.published}>
                  Published revision
                </SelectItem>
              </Select>
            </div>
            <div
              className="automation-preview-content"
              id="preview-pane-preview"
              role="tabpanel"
              aria-labelledby="preview-tab-preview"
              hidden={previewTab !== "preview"}
            >
              <ConversationPreview
                key={JSON.stringify([
                  previewSource,
                  previewDocument.messageNodes,
                  previewDocument.dm,
                  previewDocument.link,
                  previewDocument.graph?.edges,
                  previewDocument.firstNameFallback,
                  testName,
                  comment,
                ])}
                a={previewDocument}
                timezone={timezone}
                firstName={testName}
                comment={comment}
                channel={previewChannel}
              />
              {previewDocument.publicReply && (
                <details className="public-preview">
                  <summary>Public reply</summary>
                  <small>
                    Public reply · variant{" "}
                    {Math.min(previewVariant, previewVariants.length - 1) + 1}{" "}
                    of {previewVariants.length}
                  </small>
                  <Select
                    aria-label="Preview public reply variant"
                    value={Math.min(previewVariant, previewVariants.length - 1)}
                    onValueChange={(value) => setPreviewVariant(Number(value))}
                  >
                    {previewVariants.map((_, i) => (
                      <SelectItem key={i} value={i}>
                        Variant {i + 1}
                      </SelectItem>
                    ))}
                  </Select>
                  <p>
                    {renderMessage(
                      previewVariants[
                        Math.min(previewVariant, previewVariants.length - 1)
                      ],
                      testName,
                      previewDocument.firstNameFallback,
                    )}
                  </p>
                </details>
              )}
            </div>
            <div
              className="automation-test-content"
              id="preview-pane-test"
              role="tabpanel"
              aria-labelledby="preview-tab-test"
              hidden={previewTab !== "test"}
            >
              <div className="test-panel">
                <h3>
                  Test{" "}
                  {previewSource === "draft"
                    ? "the draft"
                    : "the published revision"}
                </h3>
                <label className="field-label" htmlFor="test-comment">
                  Comment text
                </label>
                <textarea
                  id="test-comment"
                  rows={2}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    setResult(null);
                  }}
                />
                <label className="field-label" htmlFor="test-post">
                  Comment’s post ID
                </label>
                <input
                  id="test-post"
                  value={testPost}
                  onChange={(e) => {
                    setTestPost(e.target.value);
                    setResult(null);
                  }}
                />
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={nested}
                    onChange={(e) => {
                      setNested(e.target.checked);
                      setResult(null);
                    }}
                  />
                  Reply to another comment
                </label>
                <label className="field-label" htmlFor="test-name">
                  Simulated verified first name (optional)
                </label>
                <input
                  id="test-name"
                  maxLength={60}
                  value={testName}
                  onChange={(e) => {
                    setTestName(e.target.value);
                    setResult(null);
                  }}
                />
                <button
                  className="button secondary full"
                  disabled={!comment.trim()}
                  onClick={() => {
                    const parsed = automationSchema.safeParse(previewDocument);
                    if (!parsed.success) {
                      setResult(
                        parsed.error.issues.map((i) => i.message).join(" "),
                      );
                      return;
                    }
                    setResult(
                      !previewChannel
                        ? "No connected account selected."
                        : previewChannel.enabled === false
                          ? "This workspace's account is disabled."
                          : evaluateCommentFlow(
                              {
                                ...parsed.data,
                                status: "active",
                              } as Automation,
                              {
                                id: "preview",
                                accountId: previewChannel.accountId,
                                platform:
                                  previewDocument.platform || "instagram",
                                postId: testPost,
                                text: comment,
                                username: "preview",
                                authorId: "preview",
                                timestamp: Date.now(),
                                parentId: nested ? "parent" : undefined,
                              },
                            ).reason ||
                            "Matched. This configuration would enqueue one private reply and the enabled public response.",
                    );
                  }}
                >
                  Run local test
                </button>
                {result && (
                  <p className="info-note" role="status">
                    {result}
                  </p>
                )}
                <small>
                  Tests evaluate the chosen content as live. They create no
                  contacts, runs, jobs or metrics.
                </small>
              </div>
            </div>
          </aside>
        )}
      </div>
      {confirmation && (
        <Modal
          title={
            confirmation === "delete"
              ? "Delete this automation?"
              : "Revert to published?"
          }
          onClose={() => {
            if (!saving) setConfirmation(null);
          }}
        >
          <p className="modal-description">
            {confirmation === "delete"
              ? "The automation will be paused and moved to Trash. You can restore it from the automation library."
              : "Replace the current draft with the published version. You can undo this change. Live delivery stays on the existing published version until you publish again."}
          </p>
          <div className="modal-actions">
            <button
              className="button secondary"
              disabled={saving}
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={saving}
              onClick={() => {
                if (confirmation === "delete") void manage("delete");
                else revertToPublished();
              }}
            >
              {saving
                ? "Deleting…"
                : confirmation === "delete"
                  ? "Delete automation"
                  : "Revert draft"}
            </button>
          </div>
        </Modal>
      )}
      {publishReview && (
        <Modal
          title="Review publication"
          subtitle="Publishing creates one immutable live revision. Saving a draft does not publish it."
          onClose={() => {
            if (!saving) setPublishReview(false);
          }}
        >
          <p>
            <strong>{form.name}</strong> ·{" "}
            {channel?.name || "Workspace account disconnected"} ·{" "}
            {form.postId ? `Post ${form.postId}` : "All posts"}
          </p>
          <p>
            {form.triggerEnabled === false
              ? "The entry trigger is disabled. Publication will not enable it."
              : "Matching new comments may create independent public/private deliveries when the worker runs."}
          </p>
          {publicationIssues(form, channels).length ? (
            <>
              <h3>Resolve before publishing</h3>
              <ul className="affected-list">
                {publicationIssues(form, channels).map((issue, index) => (
                  <li key={index}>
                    <button
                      className="text-button"
                      onClick={() => {
                        setPublishReview(false);
                        selectNode(issue.step);
                      }}
                    >
                      {issue.message} · Open step
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="info-note">
              <Icon name="info" />
              <p>
                Local checks passed. The server rechecks account ownership,
                enabled state, graph validity and overlapping live triggers
                before publication. Provider permissions and recipient delivery
                are separate evidence.
              </p>
            </div>
          )}
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <div className="modal-buttons">
            <button
              className="button secondary"
              disabled={saving}
              onClick={() => setPublishReview(false)}
            >
              Keep editing
            </button>
            <button
              className="button primary"
              disabled={saving || publicationIssues(form, channels).length > 0}
              onClick={async () => {
                if (await save("publish")) setPublishReview(false);
              }}
            >
              {saving ? "Publishing…" : "Publish revision"}
            </button>
          </div>
        </Modal>
      )}
      {metrics && resultsOpen && (
        <Modal
          wide
          title="Recorded outcomes"
          onClose={() => setResultsOpen(false)}
        >
          <section className="flow-metrics">
            <h2>Recorded outcomes</h2>
            <dl>
              {Object.entries({
                Runs: metrics.runs,
                "Unique identified contacts": metrics.uniqueContacts,
                "Public sends accepted": metrics.repliesAccepted,
                "Private sends accepted": metrics.dmsAccepted,
                "Failed jobs": metrics.failed,
                "Needs review": metrics.review,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="field-hint">
              Runs and unique contacts are tracked from this release. Accepted
              sends include retained historical jobs. Delivery, open and click
              receipts are unavailable.
            </p>
          </section>
        </Modal>
      )}
      {recovery && (
        <Modal
          title="Recover unsaved edits?"
          subtitle="This browser tab retained edits from a previous visit. Recovering them changes only the draft."
          onClose={() => {
            setRecovery(null);
            setDirty(false);
          }}
        >
          <div className="modal-buttons">
            <button
              className="button secondary"
              onClick={() => {
                setRecovery(null);
                setDirty(false);
              }}
            >
              Discard local edits
            </button>
            <button
              className="button primary"
              onClick={() => {
                hasEdited.current = true;
                setForm((f) => ({ ...f, ...recovery }));
                setKeywordDrafts(recoveryKeywords.current);
                setDirty(true);
                setRecovery(null);
              }}
            >
              Recover draft
            </button>
          </div>
        </Modal>
      )}
      {history && (
        <Modal
          title="Published revisions"
          subtitle="Restoring creates a draft. Live content changes only after publishing."
          onClose={() => {
            setHistory(null);
            setRevisionPreview(null);
          }}
        >
          {history.length ? (
            <div className="history-list">
              {history.map((r) => (
                <div key={r.id}>
                  <strong>{formatDate(r.created, timezone)}</strong>
                  <div className="row-actions">
                    <button
                      className="text-button"
                      onClick={() => setRevisionPreview(r)}
                    >
                      View
                    </button>
                    <button
                      className="text-button"
                      disabled={saving || dirty}
                      onClick={async () => {
                        await save("revision", r.id);
                        setHistory(null);
                      }}
                    >
                      Restore as draft
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="modal-description">No published revisions yet.</p>
          )}
          {revisionPreview && <Definition a={revisionPreview.data} />}
        </Modal>
      )}
    </div>
  );
}
function safeUrl(value?: string) {
  return value && /^https?:\/\//i.test(value) ? value : undefined;
}
function Definition({ a }: { a: Partial<Automation> }) {
  return (
    <dl className="detail-grid">
      <dt>Platform / account</dt>
      <dd>
        {a.platform} / {a.channelId || "None"}
      </dd>
      <dt>Triggers</dt>
      <dd>
        {entryTriggers(a).map((trigger) => (
          <p key={trigger.id}>
            {triggerChoice(trigger.type).category}: {triggerSummary(a, trigger)}
          </p>
        ))}
      </dd>
      <dt>Post scope</dt>
      <dd>{a.postId || "All posts"}</dd>
      <dt>Included words</dt>
      <dd>{a.trigger === "any" ? "Any comment" : a.keywords?.join(", ")}</dd>
      <dt>Excluded words</dt>
      <dd>{a.excludedKeywords?.join(", ") || "None"}</dd>
      <dt>Comment depth</dt>
      <dd>
        {a.firstLevelOnly === false
          ? "All received comments"
          : "First-level only"}
      </dd>
      <dt>Public response</dt>
      <dd>
        {a.publicReply
          ? (a.replyVariants?.length ? a.replyVariants : [a.publicReply]).map(
              (v, i) => <p key={i}>{v}</p>,
            )
          : "Off"}
      </dd>
      {a.steps?.map((node) => (
        <Fragment key={node.id}>
          <dt>{node.name}</dt>
          <dd>{stepSummary(node)}</dd>
        </Fragment>
      ))}
      {messageNodes(a).map((n) => (
        <Fragment key={n.id}>
          <dt>{n.name}</dt>
          <dd style={{ whiteSpace: "pre-wrap" }}>
            {nodeSummary(n)}
            {nodeButtons(n).map((b) => (
              <p key={b.id}>
                Button: {b.title} —{" "}
                {b.action === "url"
                  ? b.url
                  : a.graph?.edges.find(
                      (e) => e.source === n.id && e.sourceHandle === b.id,
                    )?.target || "Choose next step"}
              </p>
            ))}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}
function KeywordEditor({
  label,
  items,
  onChange,
  drafts,
  onDraft,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  drafts: Record<string, KeywordDraft>;
  onDraft: (label: string, draft: KeywordDraft) => void;
}) {
  const draft = drafts[label] || emptyKeywordDraft,
    { value, editing, error } = draft;
  function input(text: string) {
    onDraft(label, { ...draft, value: text, error: "" });
  }
  function cancel() {
    onDraft(label, emptyKeywordDraft);
  }
  function fail(message: string) {
    onDraft(label, { ...draft, error: message });
  }
  function add() {
    const text = value.trim();
    if (!text || text.length > 60) return fail("Use 1–60 characters.");
    if (editing === null && items.length >= 30)
      return fail("A maximum of 30 phrases is supported.");
    if (editing !== null && editing >= items.length)
      return fail("The edited phrase changed. Cancel and select it again.");
    if (
      items.some(
        (x, i) =>
          i !== editing &&
          x.normalize("NFKC").toLowerCase() ===
            text.normalize("NFKC").toLowerCase(),
      )
    )
      return fail("This phrase is already included.");
    onChange(
      editing === null
        ? [...items, text]
        : items.map((x, i) => (i === editing ? text : x)),
    );
    cancel();
  }
  return (
    <div className="keyword-editor">
      <label className="field-label" htmlFor={label}>
        {label} <small>({items.length}/30)</small>
      </label>
      <div className="keyword-chips">
        {items.map((k, i) => (
          <span className="keyword editable" key={`${k}-${i}`}>
            <button
              className="keyword-edit"
              aria-label={`Edit ${label.toLowerCase()} ${k}`}
              onClick={() => {
                onDraft(label, { value: k, editing: i, error: "" });
                document.getElementById(label)?.focus();
              }}
            >
              {k}
            </button>
            <button
              aria-label={`Remove ${label.toLowerCase()} ${k}`}
              onClick={() => {
                onChange(items.filter((_, n) => i !== n));
                cancel();
              }}
            >
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
      </div>
      <div className="keyword-add">
        <input
          id={label}
          maxLength={60}
          value={value}
          aria-invalid={!!error}
          aria-describedby={error ? `${label}-error` : undefined}
          onChange={(e) => input(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
            if (e.key === "Escape") cancel();
            if (e.key === "Backspace" && !value && items.length)
              onDraft(label, {
                value: items[items.length - 1],
                editing: items.length - 1,
                error: "",
              });
          }}
          placeholder="Enter a word or phrase"
        />
        <button
          className="button secondary small"
          disabled={!value.trim()}
          onClick={add}
        >
          {editing === null ? "Add" : "Update"}
        </button>
        {(value || editing !== null) && (
          <button className="text-button" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
      {error && (
        <p id={`${label}-error`} className="error-inline" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
