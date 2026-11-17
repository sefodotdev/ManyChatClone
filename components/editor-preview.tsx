"use client";

import { automationSchema, renderMessage } from "@/lib/automation";
import { evaluateCommentFlow } from "@/lib/flow";
import type { Automation, Channel } from "@/lib/types";
import ConversationPreview from "./conversation-preview";
import { Icon } from "./icons";
import Select, { SelectItem } from "./select";

export default function EditorPreview({
  setPreviewOpen,
  previewTab,
  setPreviewTab,
  previewSource,
  setPreviewSource,
  setResult,
  form,
  previewDocument,
  testName,
  comment,
  timezone,
  previewChannel,
  previewVariant,
  previewVariants,
  setPreviewVariant,
  setComment,
  testPost,
  setTestPost,
  nested,
  setNested,
  setTestName,
  result,
}: {
  setPreviewOpen: import("react").Dispatch<
    import("react").SetStateAction<boolean>
  >;
  previewTab: "preview" | "test";
  setPreviewTab: import("react").Dispatch<
    import("react").SetStateAction<"preview" | "test">
  >;
  previewSource: "draft" | "published";
  setPreviewSource: import("react").Dispatch<
    import("react").SetStateAction<"draft" | "published">
  >;
  setResult: import("react").Dispatch<
    import("react").SetStateAction<string | null>
  >;
  form: Partial<Automation>;
  previewDocument: Partial<Automation>;
  testName: string;
  comment: string;
  timezone: string;
  previewChannel: Channel | undefined;
  previewVariant: number;
  previewVariants: string[];
  setPreviewVariant: import("react").Dispatch<
    import("react").SetStateAction<number>
  >;
  setComment: import("react").Dispatch<import("react").SetStateAction<string>>;
  testPost: string;
  setTestPost: import("react").Dispatch<import("react").SetStateAction<string>>;
  nested: boolean;
  setNested: import("react").Dispatch<import("react").SetStateAction<boolean>>;
  setTestName: import("react").Dispatch<import("react").SetStateAction<string>>;
  result: string | null;
}) {
  return (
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
                  ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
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
              {Math.min(previewVariant, previewVariants.length - 1) + 1} of{" "}
              {previewVariants.length}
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
            {previewSource === "draft" ? "the draft" : "the published revision"}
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
                setResult(parsed.error.issues.map((i) => i.message).join(" "));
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
            Tests evaluate the chosen content as live. They create no contacts,
            runs, jobs or metrics.
          </small>
        </div>
      </div>
    </aside>
  );
}
