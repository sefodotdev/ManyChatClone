"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Modal from "./modal";
import { api } from "./shared";
import type { IdentityWorkspace } from "@/lib/identity";
export default function WorkspaceSwitcher({
  destination,
  beforeSwitch,
  onClose,
}: {
  destination: string;
  beforeSwitch: () => boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<{
      items: IdentityWorkspace[];
      active: IdentityWorkspace | null;
    } | null>(null),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [generation, setGeneration] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    api<NonNullable<typeof data>>("/api/workspaces")
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [generation]);
  const rows = data?.items.filter((w) =>
    w.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <Modal
      title="Switch workspace"
      subtitle="Only workspaces linked to your signed-in account appear here."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <label className="field-label" htmlFor="workspace-search">
        Search workspaces
      </label>
      <input
        id="workspace-search"
        autoFocus
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && (
        <p className="error-inline" role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setGeneration((g) => g + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {!data ? (
        <p role="status">Loading your workspaces…</p>
      ) : (
        <div className="owned-workspaces">
          {rows?.map((w) => (
            <button
              key={w.id}
              disabled={busy}
              aria-current={data.active?.id === w.id ? "true" : undefined}
              onClick={async () => {
                if (data.active?.id === w.id) {
                  onClose();
                  return;
                }
                if (!beforeSwitch()) return;
                setBusy(true);
                setError("");
                try {
                  await api("/api/workspaces", {
                    method: "POST",
                    body: JSON.stringify({ action: "switch", id: w.id }),
                  });
                  window.location.assign(destination);
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              <span className="workspace-avatar">{w.name[0]}</span>
              <span>
                <strong>{w.name}</strong>
                <small>
                  {data.active?.id === w.id
                    ? "Current workspace"
                    : "Open workspace"}
                </small>
              </span>
            </button>
          ))}
          {!rows?.length && <p>No workspaces match this search.</p>}
        </div>
      )}
      <div className="modal-buttons">
        <Link className="text-button" href="/onboarding">
          Create or link a workspace
        </Link>
      </div>
    </Modal>
  );
}
