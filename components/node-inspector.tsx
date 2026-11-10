"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

const mobileQuery = "(max-width: 760px)";
function subscribe(callback: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const mobileSnapshot = () => window.matchMedia(mobileQuery).matches;
const serverSnapshot = () => false;
export function useMobileNodeEditor() {
  return useSyncExternalStore(subscribe, mobileSnapshot, serverSnapshot);
}

export default function NodeInspector({
  children,
  fullScreen,
  onClose,
}: {
  children: ReactNode;
  fullScreen: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!fullScreen) return;
    const element = dialog.current;
    if (!element) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    // Keep the form and Done action inside the visible area when the phone's
    // keyboard shrinks or pans the visual viewport.
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport) return;
      element.style.setProperty("--inspector-height", `${viewport.height}px`);
      element.style.setProperty("--inspector-top", `${viewport.offsetTop}px`);
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      element.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [fullScreen]);
  return fullScreen ? (
    <dialog
      ref={dialog}
      className="node-inspector mobile-node-inspector"
      aria-label="Selected node settings"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  ) : (
    <aside className="node-inspector" aria-label="Selected node settings">
      {children}
    </aside>
  );
}
