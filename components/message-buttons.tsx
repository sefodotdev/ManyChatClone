"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import type { MessageButton } from "@/lib/message-content";
import { reorderMessageButtons } from "@/lib/message-editing";
import { Icon } from "./icons";
import MessageActionDialog from "./message-action-dialog";

type Drag = {
  id: string;
  startY: number;
  active: boolean;
  offset: number;
  target: number;
};
export default function MessageButtons({
  items,
  onChange,
  quick = false,
  disabled = false,
  addDisabled = false,
  addHint,
  connected,
  renderTarget,
  children,
}: {
  items: MessageButton[];
  onChange: (items: MessageButton[]) => void;
  quick?: boolean;
  disabled?: boolean;
  addDisabled?: boolean;
  addHint?: string;
  connected: (button: MessageButton) => boolean;
  renderTarget: (button: MessageButton) => ReactNode;
  children?: ReactNode;
}) {
  const helpId = useId();
  const [selected, setSelected] = useState<string | null>(null),
    [creating, setCreating] = useState(false),
    [reorderMenu, setReorderMenu] = useState<string | null>(null),
    [drag, setDrag] = useState<Drag | null>(null),
    [announcement, setAnnouncement] = useState("");
  const rows = useRef(new Map<string, HTMLDivElement>()),
    popupAnchor = useRef<HTMLElement | null>(null),
    gesture = useRef<Drag | null>(null),
    suppressClick = useRef(false);
  const active = items.find((button) => button.id === selected);
  const limit = quick ? 13 : 3;
  function update(button: MessageButton, patch: Partial<MessageButton>) {
    onChange(
      items.map((item) =>
        item.id === button.id ? { ...button, ...patch } : item,
      ),
    );
  }
  function move(id: string, target: number) {
    const next = reorderMessageButtons(items, id, target);
    if (next !== items) {
      onChange(next);
      setAnnouncement(
        `Moved ${items.find((button) => button.id === id)?.title} to position ${target + 1} of ${items.length}.`,
      );
    }
    setReorderMenu(null);
  }
  function destination(id: string, y: number) {
    return items
      .filter((button) => button.id !== id)
      .filter((button) => {
        const rect = rows.current.get(button.id)?.getBoundingClientRect();
        return rect && y > rect.top + rect.height / 2;
      }).length;
  }
  return (
    <div
      className={`message-buttons-editor ${quick ? "quick-replies-editor" : ""}`}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setReorderMenu(null);
      }}
    >
      <div
        className={`message-content-preview ${children ? "has-message-text" : ""}`}
      >
        {children}
        <div className="message-button-rows">
          {items.map((button, index) => (
            <div
              ref={(element) => {
                if (element) rows.current.set(button.id, element);
                else rows.current.delete(button.id);
              }}
              key={button.id}
              data-button-id={button.id}
              className={`message-choice-row ${selected === button.id ? "is-editing" : ""} ${drag?.id === button.id ? "is-dragging" : ""}`}
              style={
                drag?.active && drag.id === button.id
                  ? { transform: `translateY(${drag.offset}px)` }
                  : undefined
              }
            >
              <button
                type="button"
                className="button-reorder-handle"
                aria-label={`Reorder ${button.title}`}
                aria-expanded={reorderMenu === button.id}
                aria-describedby={helpId}
                title="Drag to reorder, or click for options"
                disabled={disabled || items.length < 2}
                onPointerDown={(event) => {
                  if (event.button !== 0 || disabled || items.length < 2)
                    return;
                  suppressClick.current = false;
                  gesture.current = {
                    id: button.id,
                    startY: event.clientY,
                    active: false,
                    offset: 0,
                    target: index,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const current = gesture.current;
                  if (!current || current.id !== button.id) return;
                  const offset = event.clientY - current.startY;
                  if (!current.active && Math.abs(offset) < 5) return;
                  const next = {
                    ...current,
                    active: true,
                    offset,
                    target: destination(button.id, event.clientY),
                  };
                  gesture.current = next;
                  setDrag(next);
                  setReorderMenu(null);
                }}
                onPointerUp={(event) => {
                  const current = gesture.current;
                  if (current?.active) {
                    suppressClick.current = true;
                    move(button.id, destination(button.id, event.clientY));
                  }
                  gesture.current = null;
                  setDrag(null);
                  if (event.currentTarget.hasPointerCapture(event.pointerId))
                    event.currentTarget.releasePointerCapture(event.pointerId);
                }}
                onPointerCancel={() => {
                  gesture.current = null;
                  setDrag(null);
                }}
                onClick={() => {
                  popupAnchor.current = rows.current.get(button.id) || null;
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  setReorderMenu(reorderMenu === button.id ? null : button.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                    event.preventDefault();
                    move(
                      button.id,
                      Math.max(
                        0,
                        Math.min(
                          items.length - 1,
                          index + (event.key === "ArrowUp" ? -1 : 1),
                        ),
                      ),
                    );
                  } else if (event.key === "Escape") {
                    event.stopPropagation();
                    setReorderMenu(null);
                  }
                }}
              >
                <Icon name="grip" size={20} />
              </button>
              <button
                type="button"
                className="message-choice-button"
                disabled={disabled}
                aria-label={`Edit ${quick ? "quick reply" : "button"} ${button.title}`}
                aria-expanded={selected === button.id}
                onClick={() => {
                  popupAnchor.current = rows.current.get(button.id) || null;
                  setSelected(selected === button.id ? null : button.id);
                  setCreating(false);
                  setReorderMenu(null);
                }}
              >
                <span className="message-choice-title">
                  {button.title || "Untitled button"}
                </span>
                <span
                  className={`message-choice-connection ${connected(button) ? "is-connected" : ""}`}
                  aria-label={
                    connected(button) ? "Connected" : "Choose next step"
                  }
                >
                  {button.action === "url" ? (
                    <Icon name="external" size={16} />
                  ) : (
                    <span />
                  )}
                </span>
              </button>
              {reorderMenu === button.id && (
                <div
                  className="button-reorder-menu"
                  role="group"
                  aria-label={`Reorder ${button.title}`}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setReorderMenu(null);
                      rows.current
                        .get(button.id)
                        ?.querySelector<HTMLButtonElement>(
                          ".button-reorder-handle",
                        )
                        ?.focus();
                    }
                  }}
                >
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    aria-label={`Move ${button.title} up`}
                    onClick={() => move(button.id, index - 1)}
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === items.length - 1}
                    aria-label={`Move ${button.title} down`}
                    onClick={() => move(button.id, index + 1)}
                  >
                    Move down
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="add-message-button"
          disabled={disabled || addDisabled || items.length >= limit}
          title={addHint}
          onClick={(event) => {
            popupAnchor.current = event.currentTarget;
            let number = items.length + 1;
            while (
              items.some((button) => button.title === `New Button #${number}`)
            )
              number++;
            const next: MessageButton = {
              id: crypto.randomUUID(),
              title: quick ? "Quick reply" : `New Button #${number}`,
              action: "node",
              url: "",
            };
            onChange([...items, next]);
            setSelected(next.id);
            setCreating(true);
            setReorderMenu(null);
          }}
        >
          <Icon name="plus" size={15} />
          {quick ? "Add quick reply" : "Add Button"}
          <span className="sr-only">
            {" "}
            ({items.length}/{limit})
          </span>
        </button>
      </div>
      {drag?.active && (
        <p className="button-reorder-status" role="status">
          Drop at position {drag.target + 1} of {items.length}
        </p>
      )}
      {active && (
        <MessageActionDialog
          title={`${creating ? "Create" : "Edit"} ${quick ? "Quick Reply" : "Button"}`}
          anchor={popupAnchor.current}
          onClose={() => setSelected(null)}
          footer={
            <>
              <button
                type="button"
                className="text-button danger-text"
                disabled={disabled}
                aria-label={`Remove ${active.title}`}
                onClick={() => {
                  onChange(items.filter((button) => button.id !== active.id));
                  setSelected(null);
                }}
              >
                <Icon name="trash" size={16} />
                Delete {quick ? "quick reply" : "button"}
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => setSelected(null)}
              >
                Done
              </button>
            </>
          }
        >
          <label className="field-label">
            {quick ? "Quick reply title" : "Button title"}
            <input
              aria-label={`${quick ? "Quick reply" : "Button"} ${items.findIndex((button) => button.id === active.id) + 1} label`}
              value={active.title}
              maxLength={20}
              autoFocus
              data-dialog-initial-focus=""
              onFocus={(event) => event.currentTarget.select()}
              disabled={disabled}
              onChange={(event) =>
                update(active, { title: event.target.value })
              }
            />
          </label>
          <p className="action-picker-heading">
            When this {quick ? "quick reply" : "button"} is pressed
          </p>
          {active.action === "url" && !quick ? (
            <>
              <label className="field-label">
                Website URL
                <input
                  aria-label={`Website URL for ${active.title}`}
                  type="url"
                  placeholder="https://example.com"
                  value={active.url}
                  disabled={disabled}
                  onChange={(event) =>
                    update(active, { url: event.target.value })
                  }
                />
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => update(active, { action: "node", url: "" })}
              >
                Choose a different action
              </button>
            </>
          ) : (
            <>
              {renderTarget(active)}
              {!quick && (
                <button
                  type="button"
                  className="message-action-option"
                  disabled={disabled}
                  onClick={() => update(active, { action: "url" })}
                >
                  <Icon name="link" size={24} />
                  <span>
                    Open website<small>Open a link in the browser</small>
                  </span>
                </button>
              )}
            </>
          )}
        </MessageActionDialog>
      )}
      <span id={helpId} className="sr-only">
        Drag the nine-dot handle, click it for move options, or use the Up and
        Down arrow keys.
      </span>
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </div>
  );
}
