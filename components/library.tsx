"use client";
import { formatDate, outcomeLabel, plural } from "@/lib/format";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Automation, Folder, Channel } from "@/lib/types";
import { PlatformIcon } from "./shared";
import { useApi, useCachedQuery } from "./data-cache";
import { Icon } from "./icons";
import Modal from "./modal";
import TemplateCatalog from "./template-catalog";
import type { LibraryResult } from "@/lib/backend-types";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
export default function Library({
  automations,
  timezone,
  channels,
  refresh,
  notify,
  onEdit,
  preferenceKey,
}: {
  automations: Automation[];
  timezone: string;
  channels: Channel[];
  refresh: () => Promise<void>;
  notify: (s: string) => void;
  onEdit: (id: string) => void;
  preferenceKey: string;
}) {
  const api = useApi();
  const q = useSearchParams(),
    folder = q.get("folder") || "",
    trash = q.get("trash") === "1";
  const search = q.get("search") || "",
    status = q.get("status") || "all",
    platform = channels.length === 1 ? "all" : q.get("platform") || "all",
    trigger = q.get("trigger") || "all",
    sort = q.get("sort") || "updated",
    direction = q.get("direction") || (sort === "name" ? "asc" : "desc"),
    view = q.get("layout") || "list";
  function filter(patch: Record<string, string>) {
    const next = new URLSearchParams(q.toString());
    next.delete("page");
    for (const [key, value] of Object.entries(patch))
      value ? next.set(key, value) : next.delete(key);
    if (patch.layout) {
      try {
        localStorage.setItem(
          `${preferenceKey}:library-layout:v1`,
          patch.layout,
        );
      } catch {}
    }
    window.history.pushState(null, "", `/automation?${next}`);
  }
  const params = new URLSearchParams(q.toString());
  if (channels.length === 1) params.delete("platform");
  params.set("view", "library");
  const queryString = params.toString();
  const foldersQuery = useCachedQuery<Folder[]>("/api/folders");
  const folders = foldersQuery.data ?? [];
  const [catalog, setCatalog] = useState(q.get("templates") === "1"),
    [metadata, setMetadata] = useState<{
      flow: Automation;
      action: "rename" | "move";
    } | null>(null),
    [name, setName] = useState(""),
    [destination, setDestination] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState<{
      title: string;
      run: () => Promise<void>;
    } | null>(null),
    [folderDialog, setFolderDialog] = useState<Folder | null>(null),
    [folderName, setFolderName] = useState("");
  useEffect(() => {
    if (q.get("templates") === "1") setCatalog(true);
  }, [q]);
  useEffect(() => {
    if (q.has("layout")) return;
    try {
      const layout = localStorage.getItem(`${preferenceKey}:library-layout:v1`);
      if (layout === "grid") {
        const next = new URLSearchParams(q.toString());
        next.set("layout", layout);
        window.history.replaceState(null, "", `/automation?${next}`);
      }
    } catch {}
  }, [preferenceKey, q]);
  const [debouncedQuery, setDebouncedQuery] = useState(queryString);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryString), 150);
    return () => clearTimeout(timer);
  }, [queryString]);
  const libraryQuery = useCachedQuery<LibraryResult>(
    `/api/automations?${debouncedQuery}`,
    LIVE_REFRESH_MS,
  );
  const result = libraryQuery.data;
  const loading = !result && libraryQuery.isLoading;
  async function loadFolders() {
    await api<Folder[]>("/api/folders");
  }
  useEffect(() => {
    setSelected([]);
    setError("");
  }, [queryString]);
  const rows = result?.rows || [],
    pages = result?.pages || 1,
    current = result?.page || 1;
  const total = result?.total || 0;
  function setPage(page: number) {
    const next = new URLSearchParams(q.toString());
    next.set("page", String(page));
    window.history.pushState(null, "", `/automation?${next}`);
  }
  async function selectedAction(action: (a: Automation) => Promise<unknown>) {
    let done = 0;
    const failures: string[] = [];
    for (const a of rows.filter((a) => selected.includes(a.id))) {
      try {
        await action(a);
        done++;
      } catch (e) {
        failures.push(`${a.name}: ${(e as Error).message}`);
      }
    }
    if (failures.length)
      throw new Error(
        `${done} updated; ${failures.length} failed. ${failures.join("; ")}`,
      );
  }
  async function metadataAction(
    a: Automation,
    action: string,
    patch: Record<string, string> = {},
  ) {
    await api("/api/automations", {
      method: "PATCH",
      body: JSON.stringify({ id: a.id, action, ...patch }),
    });
  }
  async function perform(run: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await run();
      await loadFolders();
      setSelected([]);
      setMetadata(null);
      notify("Automation library updated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await refresh().catch(() => {});
      setBusy(false);
      setConfirm(null);
    }
  }
  async function update(
    a: Automation,
    intent: string,
    patch: Partial<Automation> = {},
  ) {
    await api("/api/automations", {
      method: "POST",
      body: JSON.stringify({ ...a, ...patch, intent }),
    });
  }
  async function remove(a: Automation) {
    await api(`/api/automations?id=${a.id}${trash ? "&permanent=true" : ""}`, {
      method: "DELETE",
    });
  }
  const rowActions = (a: Automation) => (
    <div className="row-actions">
      {trash ? (
        <>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => perform(() => update(a, "restore"))}
          >
            Restore
          </button>
          <button
            className="icon-button danger-text"
            aria-label={`Permanently delete ${a.name}`}
            onClick={() =>
              setConfirm({
                title: `Permanently delete “${a.name}”?`,
                run: () => remove(a),
              })
            }
          >
            <Icon name="trash" size={17} />
          </button>
        </>
      ) : (
        <>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              setMetadata({ flow: a, action: "rename" });
              setName(a.name);
            }}
          >
            Rename
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              setMetadata({ flow: a, action: "move" });
              setDestination(a.folderId || "");
            }}
          >
            Move
          </button>

          <button
            className="icon-button"
            aria-label={`${a.status === "active" ? "Pause" : "Resume published version of"} ${a.name}`}
            disabled={busy || (!a.published && a.status !== "active")}
            onClick={() =>
              perform(() =>
                update(a, a.status === "active" ? "pause" : "resume"),
              )
            }
          >
            <Icon name={a.status === "active" ? "pause" : "play"} size={17} />
          </button>
          <button
            className="icon-button"
            aria-label={`Duplicate ${a.name}`}
            disabled={busy}
            onClick={() => perform(() => metadataAction(a, "duplicate"))}
          >
            <Icon name="copy" size={17} />
          </button>
          <button
            className="icon-button danger-text"
            aria-label={`Move ${a.name} to Trash`}
            onClick={() =>
              setConfirm({
                title: `Move “${a.name}” to Trash?`,
                run: () => remove(a),
              })
            }
          >
            <Icon name="trash" size={17} />
          </button>
        </>
      )}
    </div>
  );
  return (
    <div className="module-layout">
      <aside className="module-nav" aria-label="Automation folders">
        <h2>Automation</h2>
        <Link
          className={!folder && !trash ? "selected" : ""}
          href="/automation"
        >
          All automations{" "}
          <span>{automations.filter((a) => !a.deletedAt).length}</span>
        </Link>
        <Link className={trash ? "selected" : ""} href="/automation?trash=1">
          <Icon name="trash" size={17} />
          Trash
        </Link>
        <div className="module-nav-label">
          Folders
          <button
            aria-label="Create folder"
            className="icon-button"
            onClick={() => {
              setFolderDialog({ id: "", name: "" });
              setFolderName("");
            }}
          >
            <Icon name="plus" size={16} />
          </button>
        </div>
        {folders.map((f) => (
          <div className="folder-row" key={f.id}>
            <Link
              className={folder === f.id ? "selected" : ""}
              href={`/automation?folder=${f.id}`}
            >
              {f.name}
            </Link>
            <button
              className="icon-button"
              aria-label={`Rename ${f.name}`}
              onClick={() => {
                setFolderDialog(f);
                setFolderName(f.name);
              }}
            >
              <Icon name="edit" size={15} />
            </button>
          </div>
        ))}
      </aside>
      <section className="module-content">
        <div className="page-heading">
          <div>
            <h1>
              {trash
                ? "Trash"
                : folders.find((f) => f.id === folder)?.name ||
                  "My automations"}
            </h1>
            <p>
              {trash
                ? "Restored automations remain paused."
                : "Comment triggers with independently saved drafts and published revisions."}
            </p>
          </div>
          {!trash && (
            <button className="button primary" onClick={() => setCatalog(true)}>
              <Icon name="plus" size={18} />
              New automation
            </button>
          )}
        </div>
        {(error || libraryQuery.error || foldersQuery.error) && (
          <div role="alert" className="error-inline">
            {error ||
              libraryQuery.error?.message ||
              foldersQuery.error?.message}
          </div>
        )}
        <div className="table-toolbar">
          <label className="search-field">
            <Icon name="search" size={18} />
            <input
              aria-label="Search automations"
              placeholder="Search automations"
              value={search}
              onChange={(e) => filter({ search: e.target.value })}
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => filter({ status: e.target.value })}
          >
            <option value="all">All statuses</option>
            {["active", "draft", "paused"].map((s) => (
              <option key={s} value={s}>
                {outcomeLabel(s)}
              </option>
            ))}
          </select>
          {channels.length !== 1 && (
            <select
              aria-label="Filter by channel"
              value={platform}
              onChange={(e) => filter({ platform: e.target.value })}
            >
              <option value="all">All channels</option>
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
            </select>
          )}
          <select
            aria-label="Filter by trigger state"
            value={trigger}
            onChange={(e) => filter({ trigger: e.target.value })}
          >
            <option value="all">Any trigger state</option>
            <option value="enabled">Enabled triggers</option>
            <option value="disabled">Disabled triggers</option>
          </select>
          <select
            aria-label="Sort automations"
            value={sort}
            onChange={(e) =>
              filter({
                sort: e.target.value,
                direction: e.target.value === "name" ? "asc" : "desc",
              })
            }
          >
            <option value="updated">Recently modified</option>
            <option value="name">Name A–Z</option>
            <option value="sent">DMs accepted</option>
          </select>
        </div>
        <div className="table-toolbar">
          <button
            className="button secondary small"
            onClick={() =>
              filter({ direction: direction === "asc" ? "desc" : "asc" })
            }
          >
            Sort {direction === "asc" ? "ascending ↑" : "descending ↓"}
          </button>
          <div role="group" aria-label="Library layout">
            <button
              className="button secondary small"
              aria-pressed={view === "list"}
              onClick={() => filter({ layout: "list" })}
            >
              List
            </button>
            <button
              className="button secondary small"
              aria-pressed={view === "grid"}
              onClick={() => filter({ layout: "grid" })}
            >
              Grid
            </button>
          </div>
          <span className="muted">
            {plural(total, "matching automation")} · selection applies to this
            page
          </span>
          <Link
            className="text-button"
            href={
              folder
                ? `/automation?folder=${encodeURIComponent(folder)}`
                : trash
                  ? "/automation?trash=1"
                  : "/automation"
            }
          >
            Clear filters
          </Link>
        </div>
        {selected.length > 0 && (
          <div className="bulk-bar">
            <strong>{selected.length} selected</strong>
            {!trash && (
              <>
                <button
                  disabled={busy}
                  className="button secondary small"
                  onClick={() =>
                    perform(async () => {
                      await selectedAction((a) => update(a, "pause"));
                    })
                  }
                >
                  Pause selected
                </button>
                <select
                  aria-label="Move selected to folder"
                  disabled={busy}
                  defaultValue=""
                  onChange={(e) => {
                    const folderId = e.target.value;
                    if (folderId === "") return;
                    perform(async () => {
                      await selectedAction((a) =>
                        metadataAction(a, "move", {
                          folderId: folderId === "none" ? "" : folderId,
                        }),
                      );
                    });
                    e.target.value = "";
                  }}
                >
                  <option value="">Move to folder…</option>
                  <option value="none">No folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            {trash && (
              <button
                className="button secondary small"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await selectedAction((a) => update(a, "restore"));
                  })
                }
              >
                Restore selected
              </button>
            )}
            <button
              className="button danger small"
              disabled={busy}
              onClick={() =>
                setConfirm({
                  title: trash
                    ? "Permanently delete selected automations?"
                    : "Move selected automations to Trash?",
                  run: async () => {
                    await selectedAction(remove);
                  },
                })
              }
            >
              {trash ? "Delete permanently" : "Move to Trash"}
            </button>
          </div>
        )}
        {loading ? (
          <p role="status">Loading automations…</p>
        ) : rows.length && view === "grid" ? (
          <div className="automation-grid">
            {rows.map((a) => (
              <article className="panel automation-card" key={a.id}>
                <label className="check-field">
                  <input
                    type="checkbox"
                    aria-label={`Select ${a.name}`}
                    checked={selected.includes(a.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, a.id]
                          : selected.filter((id) => id !== a.id),
                      )
                    }
                  />
                  <span className={`status ${a.status}`}>
                    {outcomeLabel(a.status)}
                  </span>
                </label>
                <button
                  className="table-name"
                  disabled={trash}
                  onClick={() => onEdit(a.id)}
                >
                  <PlatformIcon platform={a.platform} />
                  <strong>{a.name}</strong>
                </button>
                <p>
                  {a.triggerEnabled === false
                    ? "Trigger disabled"
                    : (a.published || a).trigger === "any"
                      ? "Any comment"
                      : (a.published || a).keywords.join(", ")}
                </p>
                <p className="muted">
                  {(a.published || a).postId ? "Selected post" : "All posts"} ·{" "}
                  {result?.metrics[a.id]?.runs || 0} runs ·{" "}
                  {result?.metrics[a.id]?.uniqueContacts || 0} contacts ·{" "}
                  {result?.metrics[a.id]?.accepted || 0} DMs accepted
                </p>
                <small>
                  Modified {formatDate(a.updatedAt, timezone)} ({timezone})
                </small>
                {rowActions(a)}
              </article>
            ))}
          </div>
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select this page"
                      checked={rows.every((a) => selected.includes(a.id))}
                      ref={(element) => {
                        if (element)
                          element.indeterminate =
                            selected.length > 0 &&
                            !rows.every((a) => selected.includes(a.id));
                      }}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? Array.from(
                                new Set([
                                  ...selected,
                                  ...rows.map((a) => a.id),
                                ]),
                              )
                            : selected.filter(
                                (id) => !rows.some((a) => a.id === id),
                              ),
                        )
                      }
                    />
                  </th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Comment trigger</th>
                  <th>Runs / contacts</th>
                  <th>DMs accepted</th>
                  <th>Modified ({timezone})</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${a.name}`}
                        checked={selected.includes(a.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, a.id]
                              : selected.filter((id) => id !== a.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        className="table-name"
                        onClick={() => onEdit(a.id)}
                        disabled={trash}
                      >
                        <PlatformIcon platform={a.platform} />
                        <span>
                          <strong>{a.name}</strong>
                          <small>
                            {a.publishedRevisionId
                              ? "Has published revision"
                              : "Never published"}
                          </small>
                        </span>
                      </button>
                    </td>
                    <td>
                      <span className={`status ${a.status}`}>
                        <span />
                        {outcomeLabel(a.status)}
                      </span>
                    </td>
                    <td>
                      {a.triggerEnabled === false
                        ? "Disabled"
                        : (a.published || a).trigger === "any"
                          ? "Any comment"
                          : (a.published || a).keywords.join(", ")}
                      <small className="cell-detail">
                        {(a.published || a).postId
                          ? "Selected post"
                          : "All posts"}
                      </small>
                    </td>
                    <td>
                      {result?.metrics[a.id]?.runs || 0} /{" "}
                      {result?.metrics[a.id]?.uniqueContacts || 0}
                    </td>
                    <td>{result?.metrics[a.id]?.accepted || 0}</td>
                    <td>{formatDate(a.updatedAt, timezone, true)}</td>
                    <td>{rowActions(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <Icon name={trash ? "trash" : "automation"} size={32} />
            <h2>
              {search ||
              status !== "all" ||
              platform !== "all" ||
              trigger !== "all"
                ? "No automations match these filters"
                : trash
                  ? "Trash is empty"
                  : "Create a comment automation"}
            </h2>
            <p>
              {trash
                ? "Removed automations can be restored here."
                : "Choose a connected account, a comment trigger and the messages to send."}
            </p>
            {!trash && (
              <button
                className="button primary"
                onClick={() => setCatalog(true)}
              >
                Create automation
              </button>
            )}
          </div>
        )}
        <div className="pagination">
          <span>{plural(total, "automation")}</span>
          <button
            className="button secondary small"
            disabled={current === 1}
            onClick={() => setPage(current - 1)}
          >
            Previous
          </button>
          <span>
            {current} / {pages}
          </span>
          <button
            className="button secondary small"
            disabled={current === pages}
            onClick={() => setPage(current + 1)}
          >
            Next
          </button>
        </div>
        <p className="field-hint">
          Accepted counts mean Meta confirmed a send request. Delivery, opens
          and clicks are unavailable.
        </p>
      </section>
      {catalog && (
        <TemplateCatalog
          channels={channels}
          onClose={() => setCatalog(false)}
          onScratch={() => onEdit("new")}
          onInstalled={async (id) => {
            await refresh();
            setCatalog(false);
            onEdit(id);
          }}
        />
      )}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <p className="modal-description">
            Pending sends will be cancelled.{" "}
            {trash
              ? "Published revisions will be removed. Existing delivery records remain."
              : "The automation will be paused and can be restored."}
          </p>
          <div className="modal-buttons">
            <button
              className="button secondary"
              onClick={() => setConfirm(null)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() => perform(confirm.run)}
            >
              Confirm
            </button>
          </div>
        </Modal>
      )}
      {metadata && (
        <Modal
          title={`${metadata.action === "rename" ? "Rename" : "Move"} ${metadata.flow.name}`}
          onClose={() => {
            if (!busy) setMetadata(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              perform(() =>
                metadataAction(
                  metadata.flow,
                  metadata.action,
                  metadata.action === "rename"
                    ? { name }
                    : { folderId: destination },
                ),
              );
            }}
          >
            <p className="field-hint">
              This changes library metadata only. The published revision stays
              unchanged.
            </p>
            {metadata.action === "rename" ? (
              <>
                <label className="field-label" htmlFor="rename-flow">
                  Automation name
                </label>
                <input
                  id="rename-flow"
                  autoFocus
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </>
            ) : (
              <>
                <label className="field-label" htmlFor="move-flow">
                  Destination folder
                </label>
                <select
                  id="move-flow"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                >
                  <option value="">All automations (root)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                      {f.id === metadata.flow.folderId ? " (current)" : ""}
                    </option>
                  ))}
                </select>
              </>
            )}
            {error && (
              <p className="error-inline" role="alert">
                {error}
              </p>
            )}
            <div className="modal-buttons">
              <button
                className="button secondary"
                type="button"
                disabled={busy}
                onClick={() => setMetadata(null)}
              >
                Cancel
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {folderDialog && (
        <Modal
          title={folderDialog.id ? "Rename folder" : "Create folder"}
          onClose={() => setFolderDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              perform(async () => {
                await api("/api/folders", {
                  method: "POST",
                  body: JSON.stringify({
                    id: folderDialog.id || undefined,
                    name: folderName,
                  }),
                });
                setFolderDialog(null);
              });
            }}
          >
            <label className="field-label" htmlFor="folder-name">
              Folder name
            </label>
            <input
              id="folder-name"
              autoFocus
              required
              maxLength={100}
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
            />
            <div className="modal-buttons">
              {folderDialog.id && (
                <button
                  type="button"
                  className="button danger"
                  onClick={() => {
                    const id = folderDialog.id;
                    setFolderDialog(null);
                    setConfirm({
                      title:
                        "Remove this folder? Automations will move to All automations.",
                      run: async () => {
                        await api(`/api/folders?id=${id}`, {
                          method: "DELETE",
                        });
                      },
                    });
                  }}
                >
                  Remove folder
                </button>
              )}
              <button className="button primary" disabled={busy}>
                Save folder
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
