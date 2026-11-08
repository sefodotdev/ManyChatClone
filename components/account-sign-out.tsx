"use client";
import { useEffect, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { api } from "./shared";
import { Icon } from "./icons";
type Props = {
  provider?: "clerk" | "legacy";
  slug?: string;
  beforeSignOut: () => boolean;
  onError: (error: string) => void;
};
function clearDrafts(slug?: string) {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(`comment-studio:${slug}:`))
        sessionStorage.removeItem(key);
  } catch {}
}
function Button({
  onClick,
  busy = false,
}: {
  onClick: () => void;
  busy?: boolean;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <button
      className="nav-item"
      aria-label="Sign out"
      title="Sign out"
      onClick={onClick}
      disabled={busy || !ready}
      aria-busy={busy}
    >
      <Icon name="logout" />
      <span>{busy ? "Signing out…" : "Sign out"}</span>
    </button>
  );
}
function ClerkLogout(props: Props) {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      busy={busy}
      onClick={async () => {
        if (busy || !props.beforeSignOut()) return;
        setBusy(true);
        try {
          await api("/api/session", { method: "DELETE" });
          clearDrafts(props.slug);
          let navigating = false;
          const finish = () => {
            if (navigating) return;
            navigating = true;
            window.location.replace("/sign-in");
          };
          // Override SDK navigation: revoked sessions can make cleanup a no-op.
          // The callback and fallback must share a guard to avoid a second reload.
          await signOut(finish);
          finish();
        } catch (err) {
          props.onError(
            err instanceof Error
              ? err.message
              : "Could not sign out. Please try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
export default function AccountSignOut(props: Props) {
  return props.provider === "clerk" ? (
    <ClerkLogout {...props} />
  ) : (
    <Button
      onClick={async () => {
        if (!props.beforeSignOut()) return;
        try {
          await api("/api/session", { method: "DELETE" });
          clearDrafts(props.slug);
          location.reload();
        } catch (err) {
          props.onError(
            err instanceof Error
              ? err.message
              : "Could not sign out. Please try again.",
          );
        }
      }}
    />
  );
}
