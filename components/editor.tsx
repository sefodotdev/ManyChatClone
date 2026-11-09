"use client";
import { formatDate, outcomeLabel } from "@/lib/format";
import { useCallback, useEffect, useRef, useState, useReducer } from "react";
import type {
  Automation,
  Channel,
  Media,
  Platform,
  FlowMetrics,
} from "@/lib/types";
import { automationSchema, renderMessage } from "@/lib/automation";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
import Modal from "./modal";
import FlowCanvas from "./flow-canvas";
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
export const newAutomation = commentDraft;
export default function Editor({
  initial,
  channels,
  onSave,
  onBack,
  onConnect,
  onDirty,
  draftStorageKey,
  timezone,
  initialHistory,
  onHistoryChange,
}: {
  initial: Partial<Automation>;
  channels: Channel[];
  onSave: (
    a: Partial<Automation>,
    intent: Intent,
    revisionId?: string,
  ) => Promise<Automation>;
  onBack: () => void;
  onConnect: (p: Platform) => void;
  onDirty: (dirty: boolean) => void;
  draftStorageKey: string;
  timezone: string;
  initialHistory?: DraftHistory | null;
  onHistoryChange?: (history: DraftHistory) => void;
}) {
  const [documentHistory, dispatch] = useReducer(
    draftHistoryReducer,
    initialHistory || {
      present: { ...newAutomation, ...initial },
      past: [],
      future: [],
    },
  );
  const form = documentHistory.present;
  useEffect(() => {
    onHistoryChange?.(documentHistory);
  }, [documentHistory, onHistoryChange]);
  const savedContent = useRef(
    JSON.stringify(draftContent({ ...newAutomation, ...initial })),
  );
  const setForm = (
    value:
      Partial<Automation> | ((a: Partial<Automation>) => Partial<Automation>),
  ) => dispatch({ type: "replace", value });
  const [builderView, setBuilderView] = useState<"flow" | "basic">("flow"),
    [step, setStep] = useState(0),
    [inspectorOpen, setInspectorOpen] = useState(true),
    [previewOpen, setPreviewOpen] = useState(false),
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
    [posts, setPosts] = useState<Media[]>([]),
    [after, setAfter] = useState<string | null>(null),
    [loadingPosts, setLoadingPosts] = useState(false),
    [postError, setPostError] = useState(""),
    [specific, setSpecific] = useState(!!initial.postId),
    [comment, setComment] = useState("Please send the LINK"),
    [testPost, setTestPost] = useState(initial.postId || ""),
    [nested, setNested] = useState(false),
    [testName, setTestName] = useState(""),
    [previewVariant, setPreviewVariant] = useState(0),
    [result, setResult] = useState<string | null>(null),
    [history, setHistory] = useState<Revision[] | null>(null),
    [metrics, setMetrics] = useState<FlowMetrics | null>(null),
    [published, setPublished] = useState(false),
    [revisionPreview, setRevisionPreview] = useState<Revision | null>(null);
  const dirty =
    documentDirty ||
    Object.values(keywordDrafts).some(
      (draft) => !!draft.value.trim() || draft.editing !== null,
    );
  const recoveryKeywords = useRef<Record<string, KeywordDraft>>({});
  useEffect(() => {
    try {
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
    const generation = ++mediaGeneration.current;
    setPosts([]);
    setAfter(null);
    setPostError("");
    setLoadingPosts(false);
    if (!form.channelId) return;
    setLoadingPosts(true);
    api<{ data: Media[]; after: string | null }>(
      `/api/channels?media=${encodeURIComponent(form.channelId)}`,
    )
      .then((r) => {
        if (generation === mediaGeneration.current) {
          setPosts(r.data);
          setAfter(r.after);
        }
      })
      .catch((e) => {
        if (generation === mediaGeneration.current) setPostError(e.message);
      })
      .finally(() => {
        if (generation === mediaGeneration.current) setLoadingPosts(false);
      });
    return () => {
      mediaGeneration.current++;
    };
  }, [form.channelId]);
  useEffect(() => {
    if (!initial.id) return;
    let active = true;
    api<{ metrics: FlowMetrics }>(`/api/automations?id=${initial.id}`)
      .then((r) => {
        if (active) setMetrics(r.metrics);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [initial.id, initial.publishedRevisionId]);
  const update = useCallback((patch: Partial<Automation>) => {
    dispatch({ type: "edit", patch });
    setDirty(true);
    setResult(null);
    setError("");
  }, []);
  const travel = useCallback(
    (type: "undo" | "redo") => {
      if (saving || published) return;
      const next = draftHistoryReducer(documentHistory, { type });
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
    setStep(selected);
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
      const saved = await onSave(form, intent, revisionId);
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
        setPosts((p) => [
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
  return (
    <div className="editor node-editor">
      <header className="editor-header">
        <div className="editor-identity">
          <button className="back-link" onClick={onBack}>
            <Icon name="back" size={16} />
            My automations
          </button>
          <input
            className="automation-title"
            aria-label="Automation name"
            maxLength={100}
            value={form.name || ""}
            disabled={controlsLocked}
            onChange={(e) => update({ name: e.target.value })}
          />
          <span className={`status ${form.status}`}>
            <span />
            {outcomeLabel(form.status || "draft")}
          </span>
          <small className="muted">
            {form.publishedAt
              ? `Published ${formatDate(form.publishedAt, timezone)} (${timezone})`
              : "No published revision"}
          </small>
        </div>
        <div className="editor-header-actions">
          <button
            className="button secondary small"
            onClick={() => {
              setPreviewSource(published ? "published" : "draft");
              setResult(null);
              setPreviewOpen(true);
            }}
          >
            <Icon name="play" size={15} />
            Preview
          </button>
          {metrics && (
            <button
              className="icon-button"
              aria-label="View automation results"
              onClick={() => setResultsOpen(true)}
            >
              <Icon name="activity" size={18} />
            </button>
          )}
          <button
            className="button secondary small"
            disabled={controlsLocked || !documentHistory.past.length}
            title="Undo (Ctrl/Cmd+Z outside text fields)"
            onClick={() => travel("undo")}
          >
            Undo
          </button>
          <button
            className="button secondary small"
            disabled={controlsLocked || !documentHistory.future.length}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            onClick={() => travel("redo")}
          >
            Redo
          </button>
          <span className="save-state" role="status">
            {saving
              ? "Saving…"
              : dirty
                ? form.published
                  ? "Live version · unpublished edits"
                  : "Unsaved changes"
                : "Saved"}
          </span>
          {form.published && (
            <button
              className="button secondary small"
              disabled={saving}
              onClick={() => setPublished(!published)}
            >
              {published ? "Edit draft" : "View published"}
            </button>
          )}
          {form.id && (
            <button
              className="icon-button"
              aria-label="Version history"
              onClick={async () => {
                try {
                  setHistory(
                    (
                      await api<{ revisions: Revision[] }>(
                        `/api/automations?id=${form.id}`,
                      )
                    ).revisions,
                  );
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <Icon name="clock" />
            </button>
          )}
          <button
            className="button secondary small"
            disabled={controlsLocked}
            onClick={() => save("save")}
          >
            Save draft
          </button>
          <button
            className="button primary small"
            disabled={controlsLocked}
            onClick={() => {
              setError("");
              setPublishReview(true);
            }}
          >
            Publish{form.published ? " changes" : ""}
          </button>
          {form.status === "paused" && form.published && (
            <button
              className="button secondary small"
              disabled={saving || dirty}
              title="Resume the saved published revision"
              onClick={() => save("resume")}
            >
              Resume published
            </button>
          )}
          {form.status === "active" && (
            <button
              className="button secondary small"
              disabled={saving || dirty}
              title={
                dirty ? "Save or discard changes before pausing" : undefined
              }
              onClick={() => save("pause")}
            >
              <Icon name="pause" size={15} />
              Pause
            </button>
          )}
        </div>
      </header>
      {error && (
        <div role="alert" className="error-inline validation-summary">
          {error}
        </div>
      )}
      <div className="builder-view-toolbar">
        <div role="group" aria-label="Builder view">
          <button
            className="button secondary small"
            aria-pressed={builderView === "basic"}
            onClick={() => {
              setBuilderView("basic");
              setInspectorOpen(true);
            }}
          >
            Basic builder
          </button>
          <button
            className="button secondary small"
            aria-pressed={builderView === "flow"}
            onClick={() => setBuilderView("flow")}
          >
            Flow builder
          </button>
        </div>
        <span className="field-hint">
          {published
            ? "Published revision · read only"
            : `Draft editor · ${timezone}`}
        </span>
      </div>
      <div
        className={`node-builder-layout ${inspectorOpen ? "has-inspector" : ""} ${builderView === "basic" ? "basic-builder-layout" : ""}`}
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
              <strong>Comment trigger</strong>
              <span>
                {(published ? form.published || form : form).trigger === "any"
                  ? "Any comment"
                  : (published ? form.published || form : form).keywords?.join(
                      ", ",
                    )}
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
                    : (published ? form.published || form : form).dm}
                </span>
              </button>
            ))}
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
            step={inspectorOpen ? step : null}
            readOnly={published || saving}
            onSelect={selectNode}
            onDeselect={deselectNode}
            onGraphChange={changeGraph}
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
                  graph: { ...form.graph, positions },
                });
              } else setVariants([reply]);
              selectNode(1);
            }}
            onRemovePublic={() => {
              setVariants([]);
              selectNode(0);
            }}
          />
        )}
        {inspectorOpen && (
          <aside className="node-inspector" aria-label="Selected node settings">
            <div className="inspector-topbar">
              <span>
                <Icon
                  name={
                    step === 0 ? "automation" : step === 1 ? "comment" : "send"
                  }
                  size={18}
                />
                {published ? "Published step" : "Edit step"}
              </span>
              <button
                className="icon-button"
                aria-label="Close node settings"
                onClick={() => setInspectorOpen(false)}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            {published ? (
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
            ) : (
              <section className="builder-form">
                <div className="step-heading">
                  <span className="inspector-kind">
                    {step === 0
                      ? "Entry point"
                      : step === 1
                        ? "Public comment"
                        : "Private message"}
                  </span>
                  <h1>
                    {
                      ["Comment trigger", "Public response", "Private reply"][
                        step
                      ]
                    }
                  </h1>
                  <p>
                    {
                      [
                        "Choose an account, publication and matching rules.",
                        "An optional response under the matching comment.",
                        "Plain text and an optional link. Follow-up messaging is not enabled.",
                      ][step]
                    }
                  </p>
                </div>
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
                {step !== 0 && (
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
                      <label className="field-label" htmlFor="platform">
                        Channel
                      </label>
                      <select
                        id="platform"
                        value={platform}
                        onChange={(e) => {
                          update({
                            platform: e.target.value as Platform,
                            channelId: "",
                            postId: "",
                          });
                          setSpecific(false);
                        }}
                      >
                        <option value="instagram">Instagram</option>
                        <option value="facebook">Facebook Messenger</option>
                      </select>
                      <label className="field-label" htmlFor="account">
                        Connected account
                      </label>
                      <select
                        id="account"
                        value={form.channelId || ""}
                        onChange={(e) =>
                          update({ channelId: e.target.value, postId: "" })
                        }
                      >
                        <option value="">Select an account</option>
                        {channels
                          .filter((c) => c.platform === platform)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.enabled === false ? " · Disabled" : ""}
                              {c.health === "error" ? " · Needs attention" : ""}
                            </option>
                          ))}
                      </select>
                      <button
                        className="text-button"
                        onClick={() => onConnect(platform)}
                      >
                        <Icon name="plus" size={16} />
                        Connect or refresh account
                      </button>
                      {channel && (
                        <div
                          className={`info-note ${channel.health === "error" ? "error-inline" : ""}`}
                        >
                          <PlatformIcon platform={platform} />
                          <p>
                            <strong>{channel.name}</strong>
                            <br />
                            {channel.enabled === false
                              ? "This account is disabled. Enable it in channel settings."
                              : channel.healthMessage ||
                                "Connection saved. Permission health and real delivery are not verified."}
                          </p>
                        </div>
                      )}
                      <label className="field-label" htmlFor="scope">
                        Publication scope
                      </label>
                      <select
                        id="scope"
                        value={specific ? "specific" : "all"}
                        onChange={(e) => {
                          setSpecific(e.target.value === "specific");
                          update({ postId: "" });
                        }}
                      >
                        <option value="all">All posts</option>
                        <option value="specific">A specific post</option>
                      </select>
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
                          <select
                            id="post"
                            value={
                              posts.some((p) => p.id === form.postId)
                                ? form.postId
                                : ""
                            }
                            onChange={(e) => {
                              update({ postId: e.target.value });
                              setTestPost(e.target.value);
                            }}
                          >
                            <option value="">
                              Choose a loaded publication
                            </option>
                            {posts
                              .filter(
                                (p) =>
                                  p.id === form.postId ||
                                  `${p.id} ${p.caption || p.message || ""}`
                                    .toLowerCase()
                                    .includes(postSearch.toLowerCase()),
                              )
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {(p.caption || p.message || p.id).slice(
                                    0,
                                    100,
                                  )}
                                </option>
                              ))}
                          </select>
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
                      <select
                        id="match-mode"
                        value={form.trigger}
                        onChange={(e) =>
                          update({
                            trigger: e.target.value as Automation["trigger"],
                          })
                        }
                      >
                        <option value="keywords">
                          Included words or phrases
                        </option>
                        <option value="any">Any comment</option>
                      </select>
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
                            <label
                              className="field-label"
                              htmlFor={`reply-${i}`}
                            >
                              Reply variant {i + 1}
                            </label>
                            <textarea
                              id={`reply-${i}`}
                              rows={3}
                              maxLength={1000}
                              value={text}
                              onChange={(e) => {
                                const items = [...variants];
                                items[i] = e.target.value;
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
                  {step === 2 && (
                    <>
                      <label className="field-label" htmlFor="dm">
                        Private reply text
                      </label>
                      <textarea
                        id="dm"
                        rows={7}
                        maxLength={900}
                        value={form.dm || ""}
                        onChange={(e) => update({ dm: e.target.value })}
                      />
                      <div className="row-actions">
                        <small className="muted">
                          {form.dm?.length || 0}/900
                        </small>
                        <button
                          className="text-button"
                          onClick={() =>
                            update({ dm: `${form.dm || ""}{{first_name}}` })
                          }
                        >
                          Insert first name
                        </button>
                      </div>
                      <label className="field-label" htmlFor="fallback">
                        First-name fallback
                      </label>
                      <input
                        id="fallback"
                        maxLength={60}
                        value={form.firstNameFallback ?? "there"}
                        onChange={(e) =>
                          update({ firstNameFallback: e.target.value })
                        }
                      />
                      <p className="field-hint">
                        Used when the contact’s verified first name is
                        unavailable.
                      </p>
                      <label className="field-label" htmlFor="link">
                        Link (optional)
                      </label>
                      <input
                        id="link"
                        type="url"
                        maxLength={1000}
                        value={form.link || ""}
                        onChange={(e) => update({ link: e.target.value })}
                      />
                      <p className="field-hint">
                        Appears below your message as a plain-text link.
                      </p>
                      <div className="info-note">
                        <Icon name="shield" />
                        <p>
                          One initial private reply per matching comment. A
                          comment does not open permission for broadcast or
                          follow-up messages. Uncertain sends require review.
                        </p>
                      </div>
                    </>
                  )}
                </fieldset>
                <div className="inspector-footer">
                  <button
                    className="button primary full"
                    onClick={() => setInspectorOpen(false)}
                  >
                    Done
                    <Icon name="check" size={16} />
                  </button>
                  <small>
                    Changes are kept in your draft. Publish when ready.
                  </small>
                </div>
              </section>
            )}
          </aside>
        )}
      </div>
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
            {channel?.name || "No account selected"} ·{" "}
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
      {previewOpen && (
        <Modal
          wide
          title="Preview automation"
          subtitle="Try saved or draft content with a sample comment. No messages are sent."
          onClose={() => setPreviewOpen(false)}
        >
          <label className="field-label" htmlFor="preview-source">
            Content to preview
          </label>
          <select
            id="preview-source"
            value={previewSource}
            onChange={(e) => {
              setPreviewSource(e.target.value as "draft" | "published");
              setResult(null);
            }}
          >
            <option value="draft">Working draft</option>
            <option value="published" disabled={!form.published}>
              Published revision
            </option>
          </select>
          <div className="preview-panel">
            <div className="preview-title">
              <Icon name="play" size={16} />
              <strong>Local preview</strong>
              <span className="status draft">No sends</span>
            </div>
            <div className="message-preview">
              <PlatformIcon
                platform={previewDocument.platform || "instagram"}
              />
              <strong>{previewChannel?.name || "Select an account"}</strong>
              <small>Initial private reply</small>
              <div className="message-bubble">
                {renderMessage(
                  previewDocument.dm || "",
                  testName,
                  previewDocument.firstNameFallback,
                )}
                {previewDocument.link && (
                  <>
                    <br />
                    <br />
                    {previewDocument.link}
                  </>
                )}
              </div>
              {previewDocument.publicReply && (
                <div className="public-preview">
                  <small>
                    Public reply · variant{" "}
                    {Math.min(previewVariant, previewVariants.length - 1) + 1}{" "}
                    of {previewVariants.length}
                  </small>
                  <select
                    aria-label="Preview public reply variant"
                    value={Math.min(previewVariant, previewVariants.length - 1)}
                    onChange={(e) => setPreviewVariant(Number(e.target.value))}
                  >
                    {previewVariants.map((_, i) => (
                      <option key={i} value={i}>
                        Variant {i + 1}
                      </option>
                    ))}
                  </select>
                  <p>
                    {renderMessage(
                      previewVariants[
                        Math.min(previewVariant, previewVariants.length - 1)
                      ],
                      testName,
                      previewDocument.firstNameFallback,
                    )}
                  </p>
                </div>
              )}
            </div>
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
                        ? "Selected channel is disabled."
                        : evaluateCommentFlow(
                            { ...parsed.data, status: "active" } as Automation,
                            {
                              id: "preview",
                              accountId: previewChannel.accountId,
                              platform: previewDocument.platform || "instagram",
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
      <dt>Private reply</dt>
      <dd>
        {a.dm}
        <br />
        {a.link}
      </dd>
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
