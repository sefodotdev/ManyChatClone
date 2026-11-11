"use client";
import { useState } from "react";
import Link from "next/link";
import { useApi, useCachedQuery } from "./data-cache";
import type { IdentityWorkspace } from "@/lib/identity";
import ChannelAvatar from "./channel-avatar";
export default function WorkspaceSwitcher({
  destination,
  beforeSwitch,
  onClose,
}: {
  destination: string;
  beforeSwitch: () => boolean;
  onClose: () => void;
}) {
  const api = useApi();
  const {
    data,
    error: loadError,
    refresh,
  } = useCachedQuery<{
    items: IdentityWorkspace[];
    active: IdentityWorkspace | null;
  }>("/api/workspaces");
  const [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [actionError, setError] = useState("");
  const error = actionError || loadError?.message;
  const rows = data?.items.filter((w) =>
    w.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section
      id="workspace-dropdown"
      className="workspace-dropdown"
      aria-label="Switch workspace"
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
          <button className="text-button" onClick={() => void refresh()}>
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
              {w.channel ? (
                <ChannelAvatar
                  name={w.channel.name}
                  platform={w.channel.platform}
                  pictureUrl={w.channel.pictureUrl}
                  compact
                />
              ) : (
                <span className="workspace-avatar">{w.name[0]}</span>
              )}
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
      <div className="workspace-dropdown-actions">
        <Link className="text-button" href="/account">
          Manage Accounts
        </Link>
        <Link className="button primary small" href="/account/new">
          + New Account
        </Link>
      </div>
    </section>
  );
}
