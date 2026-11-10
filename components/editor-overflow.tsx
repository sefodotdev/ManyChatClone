"use client";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";

export type EditorAction = {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  disabled?: boolean;
  title?: string;
  danger?: boolean;
  divider?: boolean;
  checked?: boolean;
};

export default function EditorOverflow({ items }: { items: EditorAction[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null),
    last = useRef(false);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const buttons = menu.current?.querySelectorAll<HTMLButtonElement>(
      "button:not(:disabled)",
    );
    buttons?.[last.current ? buttons.length - 1 : 0]?.focus();
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  return (
    <div className="editor-overflow" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="button secondary editor-more-button"
        aria-label="More automation actions"
        title="More automation actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          last.current = false;
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            last.current = event.key === "ArrowUp";
            setOpen(true);
          }
        }}
      >
        <Icon name="more" size={20} />
      </button>
      {open && (
        <div
          id={id}
          ref={menu}
          className="editor-overflow-menu"
          role="menu"
          aria-label="Automation actions"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              trigger.current?.focus();
            } else if (
              ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
            ) {
              event.preventDefault();
              const buttons = Array.from(
                menu.current?.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                ) || [],
              );
              const index = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : (index +
                        (event.key === "ArrowDown" ? 1 : -1) +
                        buttons.length) %
                      buttons.length;
              buttons[next]?.focus();
            } else if (event.key === "Tab") {
              setOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.divider && (
                <div role="separator" className="editor-menu-divider" />
              )}
              <button
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                className={item.danger ? "danger-text" : ""}
                title={item.title}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                  item.onSelect();
                }}
              >
                {item.icon ? (
                  <Icon name={item.icon} size={19} />
                ) : (
                  <span className="editor-menu-icon" />
                )}
                <span>{item.label}</span>
                {item.checked && <Icon name="check" size={16} />}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
