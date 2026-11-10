"use client";
import { useState } from "react";
import MessageActionDialog from "./message-action-dialog";
import { Icon } from "./icons";

export default function DelayBlockEditor({
  seconds,
  disabled,
  onChange,
}: {
  seconds: number;
  disabled: boolean;
  onChange: (seconds: number) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState(String(seconds));
  const value = Number(draft);
  const valid =
    draft.trim() !== "" && Number.isInteger(value) && value >= 1 && value <= 60;
  return (
    <>
      <button
        type="button"
        className={`delay-block-trigger ${anchor ? "is-editing" : ""}`}
        disabled={disabled}
        aria-label={`Edit delay: ${seconds} ${seconds === 1 ? "second" : "seconds"}`}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(event) => {
          setDraft(String(seconds));
          setAnchor(event.currentTarget);
        }}
      >
        <span>Waiting</span>
        <Icon name="clock" size={18} />
        <span>
          {seconds} {seconds === 1 ? "second" : "seconds"}
        </span>
      </button>
      {anchor && (
        <MessageActionDialog
          title="Delay"
          className="delay-settings-dialog"
          anchor={anchor}
          onClose={() => setAnchor(null)}
          footer={
            <button
              type="button"
              className="button primary"
              disabled={!valid}
              onClick={() => setAnchor(null)}
            >
              Done
            </button>
          }
        >
          <label className="field-label">
            Delay in seconds
            <input
              data-dialog-initial-focus=""
              type="number"
              min={1}
              max={60}
              step={1}
              value={draft}
              aria-invalid={!valid}
              aria-describedby="delay-seconds-hint"
              onChange={(event) => {
                const next = event.target.value;
                setDraft(next);
                const number = Number(next);
                if (
                  next.trim() !== "" &&
                  Number.isInteger(number) &&
                  number >= 1 &&
                  number <= 60
                )
                  onChange(number);
              }}
            />
          </label>
          <p
            id="delay-seconds-hint"
            className="field-hint"
            role={valid ? undefined : "alert"}
          >
            Choose a delay between 1 and 60 seconds.
          </p>
        </MessageActionDialog>
      )}
    </>
  );
}
