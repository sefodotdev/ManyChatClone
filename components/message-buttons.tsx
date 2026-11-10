"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import type { MessageButton } from "@/lib/message-content";
import { reorderMessageButtons } from "@/lib/message-editing";
import { Icon } from "./icons";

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
  connected,
  renderTarget,
  children,
}: {
  items: MessageButton[];
  onChange: (items: MessageButton[]) => void;
  quick?: boolean;
  disabled?: boolean;
  connected: (button: MessageButton) => boolean;
  renderTarget: (button: MessageButton) => ReactNode;
  children?: ReactNode;
}) {
  const helpId = useId();
  const [selected, setSelected] = useState<string | null>(null),
    [reorderMenu, setReorderMenu] = useState<string | null>(null),
    [drag, setDrag] = useState<Drag | null>(null),
    [announcement, setAnnouncement] = useState("");
  const rows = useRef(new Map<string, HTMLDivElement>()),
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
                  setSelected(selected === button.id ? null : button.id);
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
          disabled={disabled || items.length >= limit}
          onClick={() => {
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
        <section
          className="message-button-settings"
          aria-label={`Settings for ${active.title}`}
        >
          <div className="row-actions">
            <strong>{quick ? "Quick reply" : "Button"} settings</strong>
            <button
              type="button"
              className="icon-button"
              aria-label="Done editing button"
              onClick={() => setSelected(null)}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
          <label className="field-label">
            Button label
            <input
              aria-label={`${quick ? "Quick reply" : "Button"} ${items.findIndex((button) => button.id === active.id) + 1} label`}
              value={active.title}
              maxLength={20}
              disabled={disabled}
              onChange={(event) =>
                update(active, { title: event.target.value })
              }
            />
          </label>
          {!quick && (
            <label className="field-label">
              Button action
              <select
                aria-label={`Action for ${active.title}`}
                value={active.action}
                disabled={disabled}
                onChange={(event) =>
                  update(active, {
                    action: event.target.value as "node" | "url",
                  })
                }
              >
                <option value="node">Send another message</option>
                <option value="url">Open website</option>
              </select>
            </label>
          )}
          {active.action === "url" ? (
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
          ) : (
            renderTarget(active)
          )}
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
            <Icon name="trash" size={15} />
            Remove {quick ? "quick reply" : "button"}
          </button>
        </section>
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
