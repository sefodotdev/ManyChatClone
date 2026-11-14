"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

export default function InlineNodeName({
  value,
  disabled,
  onChange,
  kind = "message",
}: {
  value: string;
  disabled: boolean;
  onChange: (name: string) => void;
  kind?: "message" | "step" | "trigger";
}) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(value);
  const input = useRef<HTMLInputElement>(null),
    cancelled = useRef(false);
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  function finish() {
    if (cancelled.current) return;
    const name = draft.trim();
    if (name && name !== value) onChange(name);
    setEditing(false);
  }
  return (
    <div className="inline-node-name">
      {editing ? (
        <input
          ref={input}
          className="inline-node-name-input"
          aria-label={
            kind === "step"
              ? "Step name"
              : kind === "trigger"
                ? "Trigger name"
                : "Message name"
          }
          value={draft}
          maxLength={80}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              cancelled.current = true;
              setEditing(false);
            }
          }}
        />
      ) : (
        <>
          <h2 className="inspector-node-title">{value}</h2>
          {!disabled && (
            <button
              type="button"
              className="icon-button rename-node-button"
              aria-label={`Rename ${kind}`}
              title={`Rename ${kind}`}
              onClick={() => {
                cancelled.current = false;
                setDraft(value);
                setEditing(true);
              }}
            >
              <Icon name="edit" size={17} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
