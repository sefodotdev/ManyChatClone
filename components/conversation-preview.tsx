"use client";
import { useState } from "react";
import type { Automation } from "@/lib/types";
import {
  branchTarget,
  collectionValue,
  messageNodes,
  messageSendModeLabel,
  nodeButtons,
  type MessageButton,
} from "@/lib/message-content";
import {
  nameVariables,
  renderVariables,
  type VariableValues,
} from "@/lib/message-variables";
export default function ConversationPreview({
  a,
  firstName,
  comment,
}: {
  a: Partial<Automation>;
  firstName: string;
  comment: string;
}) {
  const [path, setPath] = useState(["private-reply"]),
    [values, setValues] = useState<VariableValues>({}),
    [answer, setAnswer] = useState(""),
    [error, setError] = useState("");
  const nodes = messageNodes(a),
    sample = {
      ...nameVariables(firstName),
      contact_id: "preview-contact",
      subscribed: "",
      subscription_status: "unknown",
      last_text_input: comment,
      ...values,
    };
  const render = (text: string) =>
    renderVariables(text, sample, a.firstNameFallback);
  function follow(source: string, handle: string) {
    const target = branchTarget(a, source, handle);
    if (target) {
      setPath([...path, target]);
      setError("");
    } else setError("Choose a next step for this output in the editor.");
  }
  function button(nodeId: string, b: MessageButton, enabled: boolean) {
    return b.action === "url" ? (
      <a
        key={b.id}
        className="preview-message-button"
        href={b.url}
        target="_blank"
        rel="noreferrer"
      >
        {b.title}
      </a>
    ) : (
      <button
        type="button"
        key={b.id}
        className="preview-message-button"
        disabled={!enabled}
        onClick={() => follow(nodeId, b.id)}
      >
        {b.title}
      </button>
    );
  }
  return (
    <div className="conversation-preview">
      <button
        type="button"
        className="text-button"
        onClick={() => {
          setPath(["private-reply"]);
          setValues({});
          setAnswer("");
          setError("");
        }}
      >
        Restart preview
      </button>
      {path.map((id, index) => {
        const node = nodes.find((n) => n.id === id);
        if (!node) return null;
        const enabled = index === path.length - 1;
        return (
          <div key={`${id}-${index}`} className="preview-message-group">
            <small>{node.name}</small>
            <small>{messageSendModeLabel(node)}</small>
            {!node.blocks.length && (
              <p className="field-hint" role="status">
                This message is empty. Add content in the editor before
                publishing.
              </p>
            )}
            {node.blocks.map((b) => (
              <div key={b.id} className="preview-content-block">
                {b.type === "text" && (
                  <>
                    <div className="message-bubble">{render(b.text)}</div>
                    {b.buttons.map((item) => button(id, item, enabled))}
                  </>
                )}
                {b.type === "dynamic" && (
                  <p className="info-note">
                    Dynamic content loads from your server during delivery.
                    Preview makes no external request.
                  </p>
                )}
                {b.type === "messenger_list" && (
                  <div className="message-bubble">
                    <strong>{b.title}</strong>
                    <p>Messenger subscription request</p>
                    <small>
                      Consent is recorded only from a verified Meta opt-in.
                    </small>
                    {enabled && (
                      <button
                        className="button secondary small"
                        onClick={() => {
                          setValues({
                            ...values,
                            subscription_status: "subscribed",
                            subscribed: "Simulated subscription",
                          });
                          follow(
                            id,
                            branchTarget(a, id, "optin") ? "optin" : "next",
                          );
                        }}
                      >
                        Simulate subscription
                      </button>
                    )}
                  </div>
                )}
                {b.type === "delay" && (
                  <p className="preview-delay">Wait {b.seconds} seconds</p>
                )}
                {(b.type === "card" || b.type === "gallery") && (
                  <div className="preview-gallery">
                    {b.cards.map((c) => (
                      <div key={c.id} className="preview-card">
                        {c.imageUrl && <img src={c.imageUrl} alt="" />}
                        <strong>{render(c.title)}</strong>
                        <p>{render(c.subtitle)}</p>
                        {c.buttons.map((item) => button(id, item, enabled))}
                      </div>
                    ))}
                  </div>
                )}
                {b.type === "image" && (
                  <img
                    className="composer-image"
                    src={b.url}
                    alt={b.name || "Message image"}
                  />
                )}
                {b.type === "audio" && <audio controls src={b.url} />}
                {b.type === "video" && <video controls src={b.url} />}
                {b.type === "file" && (
                  <a href={b.url} target="_blank" rel="noreferrer">
                    {b.name || "Open file"}
                  </a>
                )}
                {b.type === "collection" && (
                  <>
                    <div className="message-bubble">{render(b.prompt)}</div>
                    {enabled && (
                      <form
                        className="preview-answer"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const value = collectionValue(b.field, answer);
                          if (!value) {
                            setError(render(b.retry));
                            return;
                          }
                          setValues({
                            ...values,
                            [b.field]: value,
                            last_text_input: answer,
                            ...(b.field === "full_name"
                              ? nameVariables(value)
                              : {}),
                          });
                          setAnswer("");
                          const target = branchTarget(
                            a,
                            id,
                            id === "private-reply" ? "response" : "next",
                          );
                          if (target) setPath([...path, target]);
                          else setError("Answer saved in this local preview.");
                        }}
                      >
                        <input
                          aria-label={`Preview answer for ${b.field}`}
                          value={answer}
                          onChange={(e) => setAnswer(e.target.value)}
                        />
                        <button className="button secondary small">
                          Send answer
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            ))}
            <div className="preview-quick-replies">
              {node.quickReplies.map((b) => button(id, b, enabled))}
            </div>
            {enabled &&
              node.blocks.length > 0 &&
              branchTarget(
                a,
                id,
                id === "private-reply" ? "response" : "next",
              ) &&
              !node.blocks.some(
                (b) => b.type === "collection" || b.type === "messenger_list",
              ) && (
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() =>
                    follow(id, id === "private-reply" ? "response" : "next")
                  }
                >
                  {id === "private-reply" ||
                  nodeButtons(node).some((button) => button.action === "node")
                    ? "Simulate contact reply"
                    : "Continue to next step"}
                </button>
              )}
          </div>
        );
      })}
      {error && (
        <p role="status" className="field-hint">
          {error}
        </p>
      )}
      <p className="field-hint">
        Sample values only. Delays are shown without waiting.
      </p>
    </div>
  );
}
