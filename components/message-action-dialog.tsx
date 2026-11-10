"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";

export default function MessageActionDialog({
  title,
  anchor,
  onClose,
  children,
  footer,
  className = "",
}: {
  title: string;
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const place = () => {
      if (window.innerWidth <= 760) {
        dialog.style.removeProperty("left");
        dialog.style.removeProperty("top");
        return;
      }
      const rect = anchor?.getBoundingClientRect();
      const left = rect
        ? rect.left - dialog.offsetWidth - 18
        : (innerWidth - dialog.offsetWidth) / 2;
      dialog.style.left = `${Math.max(16, Math.min(innerWidth - dialog.offsetWidth - 16, left))}px`;
      dialog.style.top = `${Math.max(16, Math.min(innerHeight - dialog.offsetHeight - 16, rect?.top ?? 80))}px`;
    };
    dialog.showModal();
    place();
    dialog
      .querySelector<HTMLInputElement>("[data-dialog-initial-focus]")
      ?.focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(dialog);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, [anchor]);
  return createPortal(
    <dialog
      ref={ref}
      className={`message-action-dialog ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close action picker"
          onClick={onClose}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="message-action-dialog-body">{children}</div>
      <footer>{footer}</footer>
    </dialog>,
    document.body,
  );
}
