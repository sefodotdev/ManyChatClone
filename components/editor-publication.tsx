"use client";
import type { Intent } from "./editor-persistence";

import { publicationIssues } from "@/lib/publication";
import type { Automation, Channel } from "@/lib/types";
import { Icon } from "./icons";
import Modal from "./modal";

export default function EditorPublication({
  saving,
  setPublishReview,
  form,
  channel,
  channels,
  selectNode,
  error,
  save,
}: {
  saving: boolean;
  setPublishReview: import("react").Dispatch<
    import("react").SetStateAction<boolean>
  >;
  form: Partial<Automation>;
  channel: Channel | undefined;
  channels: Channel[];
  selectNode: (selected: number) => void;
  error: string;
  save: (intent: Intent, revisionId?: string) => Promise<boolean>;
}) {
  return (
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
            Local checks passed. The server rechecks account ownership, enabled
            state, graph validity and overlapping live triggers before
            publication. Provider permissions and recipient delivery are
            separate evidence.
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
  );
}
