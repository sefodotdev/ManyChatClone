"use client";
import { publishedAutomation } from "@/lib/automation-document";
import { automationCommand, type DraftIntent } from "@/lib/automation-commands";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import { folderLabel, folderPath } from "@/lib/folders";
import { formatDate, outcomeLabel, plural } from "@/lib/format";
import { operation, parameter, queryInput } from "@/lib/operation-client";
import type { Automation, Channel, Folder } from "@/lib/types";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import AutomationThumbnail from "./automation-thumbnail";
import { useApi, useCachedQuery } from "./data-cache";
import EditorOverflow, { type EditorAction } from "./editor-overflow";
import { Icon } from "./icons";
import Modal from "./modal";
import PageHeading from "./page-heading";
import Select, { SelectGroup, SelectItem } from "./select";
import { PlatformIcon } from "./shared";
import TemplateCatalog from "./template-catalog";
export default function Library({
  timezone,
  channels,
  refresh,
  notify,
  onEdit,
  preferenceKey,
}: {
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
  const foldersQuery = useCachedQuery(operation("folders", {}));
  const folders = foldersQuery.data ?? [];
  const currentFolder = folders.find((item) => item.id === folder);
  const breadcrumbs = folderPath(folders, folder);
  const visibleFolders = folders.filter(
    (item) => (item.parentId || "") === folder,
  );
  const hasFilters =
    !!search || status !== "all" || platform !== "all" || trigger !== "all";
  function folderHref(id = "") {
    const next = new URLSearchParams();
    if (id) next.set("folder", id);
    if (view === "grid") next.set("layout", "grid");
    return `/automation${next.size ? `?${next}` : ""}`;
  }
  function editFolder(item: Folder) {
    setFolderDialog(item);
    setFolderName(item.name);
  }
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
  const libraryQuery = useCachedQuery(
    operation(
      "automationLibrary",
      queryInput(`/api/automations?${debouncedQuery}`),
    ),
    LIVE_REFRESH_MS,
  );
  const result = libraryQuery.data;
  const loading = !result && libraryQuery.isLoading;
  async function loadFolders() {
    await api(operation("folders", {}));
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
    if (action === "duplicate")
      await api(operation("duplicateAutomation", { id: a.id }));
    else if (action === "rename")
      await api(
        operation("renameAutomation", {
          id: a.id,
          name: patch.name!,
          expectedVersion: a.draftVersion || 0,
        }),
      );
    else if (action === "move")
      await api(
        operation("moveAutomation", {
          id: a.id,
          folderId: patch.folderId!,
          expectedVersion: a.draftVersion || 0,
        }),
      );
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
    intent: DraftIntent,
    patch: Partial<Automation> = {},
  ) {
    await api(automationCommand({ ...a, ...patch }, intent));
  }
  async function remove(a: Automation) {
    await api(operation("deleteAutomation", { id: a.id, permanent: trash }));
  }
  const rowActions = (a: Automation) => {
    const items: EditorAction[] = trash
      ? [
          {
            label: "Restore",
            icon: "undo",
            disabled: busy,
            onSelect: () => {
              void perform(() => update(a, "restore"));
            },
          },
          {
            label: "Delete permanently",
            icon: "trash",
            danger: true,
            disabled: busy,
            onSelect: () =>
              setConfirm({
                title: `Permanently delete “${a.name}”?`,
                run: () => remove(a),
              }),
          },
        ]
      : [
          {
            label: "Rename",
            icon: "edit",
            disabled: busy,
            onSelect: () => {
              setMetadata({ flow: a, action: "rename" });
              setName(a.name);
            },
          },
          {
            label: "Move to folder",
            icon: "folder",
            disabled: busy,
            onSelect: () => {
              setMetadata({ flow: a, action: "move" });
              setDestination(a.folderId || "");
            },
          },
          {
            label: a.status === "active" ? "Pause" : "Resume published version",
            icon: a.status === "active" ? "pause" : "play",
            disabled: busy || (!a.published && a.status !== "active"),
            onSelect: () => {
              void perform(() =>
                update(a, a.status === "active" ? "pause" : "resume"),
              );
            },
          },
          {
            label: "Duplicate",
            icon: "copy",
            disabled: busy,
            onSelect: () => {
              void perform(() => metadataAction(a, "duplicate"));
            },
          },
          {
            label: "Move to Trash",
            icon: "trash",
            danger: true,
            divider: true,
            disabled: busy,
            onSelect: () =>
              setConfirm({
                title: `Move “${a.name}” to Trash?`,
                run: () => remove(a),
              }),
          },
        ];
    return (
      <EditorOverflow floating label={`Actions for ${a.name}`} items={items} />
    );
  };
  function toggleSelected(id: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, id] : current.filter((item) => item !== id),
    );
  }
  function sortBy(key: string) {
    filter({
      sort: key,
      direction:
        sort === key
          ? direction === "asc"
            ? "desc"
            : "asc"
          : key === "name"
            ? "asc"
            : "desc",
    });
  }
  return (
    <div className="module-layout automation-library">
      <aside
        className="module-nav automation-nav"
        aria-label="Automation navigation"
      >
        <Link
          className={!trash ? "selected" : ""}
          href={folderHref()}
          aria-current={!trash ? "page" : undefined}
        >
          <Icon name="flow" size={19} /> My Automations
        </Link>
        <button onClick={() => setCatalog(true)}>
          <Icon name="grid" size={19} /> Templates
        </button>
        <Link href="/activity">
          <Icon name="activity" size={19} /> Delivery activity
        </Link>
      </aside>
      <section className="module-content library-content">
        <PageHeading className="library-heading">
          {folder && currentFolder && !trash ? (
            <nav
              className="library-breadcrumbs"
              aria-label="Folder breadcrumbs"
            >
              <Link href={folderHref()}>My Automations</Link>
              {breadcrumbs.map((item, index) => (
                <span key={item.id}>
                  <Icon name="right" size={17} />
                  {index === breadcrumbs.length - 1 ? (
                    <h1>
                      <button
                        onClick={() => editFolder(item)}
                        aria-label={`Rename ${item.name}`}
                      >
                        {item.name}
                        <Icon name="edit" size={18} />
                      </button>
                    </h1>
                  ) : (
                    <Link href={folderHref(item.id)}>{item.name}</Link>
                  )}
                </span>
              ))}
            </nav>
          ) : (
            <h1>{trash ? "Trash" : "My Automations"}</h1>
          )}
          {!trash && (
            <button className="button primary" onClick={() => setCatalog(true)}>
              <Icon name="plus" size={20} />
              New automation
            </button>
          )}
        </PageHeading>
        {trash && (
          <p className="field-hint">Restored automations remain paused.</p>
        )}
        {(error || libraryQuery.error || foldersQuery.error) && (
          <div role="alert" className="error-inline">
            {error ||
              libraryQuery.error?.message ||
              foldersQuery.error?.message}
          </div>
        )}
        <div className="library-filters">
          <label className="search-field">
            <Icon name="search" size={21} />
            <input
              aria-label="Search automations"
              placeholder="Search all Automations"
              value={search}
              onChange={(e) => filter({ search: e.target.value })}
            />
          </label>
          <Select
            aria-label="Filter by status"
            value={status}
            onValueChange={(value) => filter({ status: value })}
          >
            <SelectGroup label="Automation status">
              <SelectItem value="all">Any status</SelectItem>
              {(["active", "draft", "paused"] as const).map((value) => (
                <SelectItem
                  key={value}
                  value={value}
                  icon={
                    <Icon
                      name={
                        value === "active"
                          ? "play"
                          : value === "draft"
                            ? "edit"
                            : "pause"
                      }
                      size={19}
                    />
                  }
                >
                  {outcomeLabel(value)}
                </SelectItem>
              ))}
            </SelectGroup>
          </Select>
          <Select
            aria-label="Filter by trigger state"
            value={trigger}
            onValueChange={(value) => filter({ trigger: value })}
          >
            <SelectGroup label="Trigger state">
              <SelectItem value="all">Any Trigger states</SelectItem>
              <SelectItem
                value="enabled"
                icon={<Icon name="automation" size={19} />}
              >
                Enabled triggers
              </SelectItem>
              <SelectItem
                value="disabled"
                icon={<Icon name="pause" size={19} />}
              >
                Disabled triggers
              </SelectItem>
            </SelectGroup>
          </Select>
          {channels.length !== 1 && (
            <Select
              aria-label="Filter by channel"
              value={platform}
              onValueChange={(value) => filter({ platform: value })}
            >
              <SelectGroup label="Channels">
                <SelectItem value="all">All channels</SelectItem>
                <SelectItem
                  value="instagram"
                  icon={<PlatformIcon platform="instagram" />}
                >
                  Instagram
                </SelectItem>
                <SelectItem
                  value="facebook"
                  icon={<PlatformIcon platform="facebook" />}
                >
                  Facebook
                </SelectItem>
              </SelectGroup>
            </Select>
          )}
        </div>
        {!trash && (
          <>
            <div className="library-folders" aria-label="Folders">
              {visibleFolders.map((item) => (
                <div className="library-folder" key={item.id}>
                  <Link href={folderHref(item.id)}>
                    <Icon name="folder" size={25} />
                    <span dir="auto">{item.name}</span>
                  </Link>
                  <button
                    className="icon-button"
                    aria-label={`Rename ${item.name}`}
                    onClick={() => editFolder(item)}
                  >
                    <Icon name="edit" size={16} />
                  </button>
                </div>
              ))}
              <button
                className="library-new-folder"
                aria-label="Create folder"
                onClick={() =>
                  editFolder({ id: "", name: "", parentId: folder })
                }
              >
                <Icon name="plus" size={23} />
                New Folder
              </button>
            </div>
            <div className="library-trash-link">
              <Link href="/automation?trash=1">
                <Icon name="trash" size={17} />
                Trash
              </Link>
            </div>
          </>
        )}
        {trash && (
          <Link className="back-link" href={folderHref()}>
            <Icon name="back" size={17} />
            My Automations
          </Link>
        )}
        <div className="library-view-toolbar">
          {hasFilters && (
            <>
              <span className="muted">
                {plural(total, "matching automation")}
              </span>
              <Link
                className="text-button"
                href={trash ? "/automation?trash=1" : folderHref(folder)}
              >
                Clear filters
              </Link>
            </>
          )}
          <div className="library-view-controls">
            <Select
              aria-label="Sort automations"
              value={`${sort}:${direction}`}
              onValueChange={(value) => {
                const [sort, direction] = value.split(":");
                filter({ sort, direction });
              }}
            >
              <SelectItem value="updated:desc">Recently modified</SelectItem>
              <SelectItem value="updated:asc">Oldest modified</SelectItem>
              <SelectItem value="name:asc">Name A–Z</SelectItem>
              <SelectItem value="name:desc">Name Z–A</SelectItem>
              <SelectItem value="runs:desc">Most runs</SelectItem>
              <SelectItem value="runs:asc">Fewest runs</SelectItem>
              <SelectItem value="sent:desc">Most DMs accepted</SelectItem>
              <SelectItem value="sent:asc">Fewest DMs accepted</SelectItem>
            </Select>
            <button
              className="library-view-toggle"
              aria-label={view === "grid" ? "List" : "Grid"}
              onClick={() =>
                filter({ layout: view === "grid" ? "list" : "grid" })
              }
            >
              <Icon name={view === "grid" ? "list" : "grid"} size={18} />
              View as {view === "grid" ? "list" : "grid"}
            </button>
          </div>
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
                <Select
                  aria-label="Move selected to folder"
                  disabled={busy}
                  value=""
                  onValueChange={(value) => {
                    const folderId = value;
                    if (folderId === "") return;
                    perform(async () => {
                      await selectedAction((a) =>
                        metadataAction(a, "move", {
                          folderId: folderId === "none" ? "" : folderId,
                        }),
                      );
                    });
                  }}
                >
                  <SelectItem value="">Move to folder…</SelectItem>
                  <SelectItem value="none">No folder</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {folderLabel(folders, f.id)}
                    </SelectItem>
                  ))}
                </Select>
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
          <div
            className="library-loading"
            role="status"
            aria-label="Loading automations"
          >
            <div />
            <div />
            <div />
          </div>
        ) : rows.length && view === "grid" ? (
          <div className="automation-grid library-grid">
            {rows.map((a) => (
              <article
                className={`library-grid-card ${selected.includes(a.id) ? "is-selected" : ""}`}
                key={a.id}
              >
                <div className="library-grid-preview">
                  <button
                    aria-label={`Open ${a.name}`}
                    disabled={trash}
                    onClick={() => onEdit(a.id)}
                  >
                    <AutomationThumbnail automation={a} />
                  </button>
                  <input
                    type="checkbox"
                    aria-label={`Select ${a.name}`}
                    checked={selected.includes(a.id)}
                    onChange={(e) => toggleSelected(a.id, e.target.checked)}
                  />
                  <span className={`status ${a.status}`}>
                    {outcomeLabel(a.status)}
                  </span>
                </div>
                <div className="library-grid-footer">
                  <span
                    className={`library-status-dot ${a.status}`}
                    title={outcomeLabel(a.status)}
                  />
                  <button
                    className="library-grid-name"
                    disabled={trash}
                    onClick={() => onEdit(a.id)}
                  >
                    {a.name}
                  </button>
                  {rowActions(a)}
                </div>
              </article>
            ))}
          </div>
        ) : rows.length ? (
          <div className="library-list-scroll">
            <table className="library-table">
              <thead>
                <tr>
                  <th className="library-select-cell">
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
                          e.target.checked ? rows.map((a) => a.id) : [],
                        )
                      }
                    />
                  </th>
                  <th
                    aria-sort={
                      sort === "name"
                        ? direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => sortBy("name")}>
                      Name{" "}
                      <span className="library-sort-arrows">
                        ▴<br />▾
                      </span>
                    </button>
                  </th>
                  <th
                    aria-sort={
                      sort === "runs"
                        ? direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => sortBy("runs")}>Runs</button>
                  </th>
                  <th
                    aria-sort={
                      sort === "sent"
                        ? direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => sortBy("sent")}>DMs accepted</button>
                  </th>
                  <th
                    aria-sort={
                      sort === "updated"
                        ? direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => sortBy("updated")}>
                      Modified{" "}
                      <span className="library-sort-arrows">
                        ▴<br />▾
                      </span>
                    </button>
                  </th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const live = publishedAutomation(a);
                  const enabled =
                    a.status === "active" && a.triggerEnabled !== false;
                  return (
                    <tr
                      key={a.id}
                      className={selected.includes(a.id) ? "is-selected" : ""}
                    >
                      <td className="library-select-cell">
                        <input
                          type="checkbox"
                          aria-label={`Select ${a.name}`}
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            toggleSelected(a.id, e.target.checked)
                          }
                        />
                      </td>
                      <td className="library-name-cell">
                        <div className="library-name-line">
                          <span className={`library-status-dot ${a.status}`} />
                          <span className={`library-status-label ${a.status}`}>
                            {outcomeLabel(a.status)}
                          </span>
                          <button disabled={trash} onClick={() => onEdit(a.id)}>
                            {a.name}
                          </button>
                        </div>
                        <div className="library-trigger-line">
                          <PlatformIcon platform={a.platform} />
                          <span title={live.keywords.join(", ")}>
                            User comments on{" "}
                            {live.postId
                              ? "a specific Post or Reel"
                              : "any Post or Reel"}
                            {live.trigger === "keywords" &&
                            live.keywords.length > 0
                              ? ` · ${live.keywords.join(", ")}`
                              : ""}
                          </span>
                          <span
                            className={`library-trigger-state ${enabled ? "is-on" : ""}`}
                          >
                            {enabled ? "On" : "Off"}
                          </span>
                        </div>
                      </td>
                      <td className="library-number">
                        {result?.metrics[a.id]?.runs || 0}
                        <small className="cell-detail">
                          {plural(
                            result?.metrics[a.id]?.uniqueContacts || 0,
                            "contact",
                          )}
                        </small>
                      </td>
                      <td className="library-number">
                        {result?.metrics[a.id]?.accepted || 0}
                      </td>
                      <td className="library-modified">
                        <time
                          dateTime={a.updatedAt}
                          title={`${formatDate(a.updatedAt, timezone)} (${timezone})`}
                        >
                          {relativeModified(a.updatedAt)}
                        </time>
                      </td>
                      <td className="library-actions-cell">{rowActions(a)}</td>
                    </tr>
                  );
                })}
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
            if (folder) {
              const { automation } = await api(
                operation("automationRecord", { id }),
              );
              await api(
                operation("moveAutomation", {
                  id,
                  folderId: folder,
                  expectedVersion: automation.draftVersion || 0,
                }),
              );
            }
            await refresh();
            setCatalog(false);
            onEdit(id);
          }}
        />
      )}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <p className="modal-description">
            {confirm.title.startsWith("Remove this folder") ? (
              "Automations and subfolders are kept, and delivery is unchanged."
            ) : (
              <>
                Pending sends will be cancelled.{" "}
                {trash
                  ? "Published revisions will be removed. Existing delivery records remain."
                  : "The automation will be paused and can be restored."}
              </>
            )}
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
                <Select
                  id="move-flow"
                  value={destination}
                  onValueChange={(value) => setDestination(value)}
                >
                  <SelectItem value="">All automations (root)</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {folderLabel(folders, f.id)}
                      {f.id === metadata.flow.folderId ? " (current)" : ""}
                    </SelectItem>
                  ))}
                </Select>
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
          onClose={() => {
            if (!busy) setFolderDialog(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              perform(async () => {
                await api(
                  operation("saveFolder", {
                    id: folderDialog.id || undefined,
                    name: folderName,
                    parentId: folderDialog.parentId || "",
                  }),
                );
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
            {error && (
              <p className="error-inline" role="alert">
                {error}
              </p>
            )}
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
                        "Remove this folder? Its contents will move to the parent folder.",
                      run: async () => {
                        await api(
                          operation("deleteFolder", {
                            id: parameter(`/api/folders?id=${id}`, "id"),
                          }),
                        );
                        if (folder === id)
                          window.history.pushState(
                            null,
                            "",
                            folderHref(folderDialog.parentId),
                          );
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

function relativeModified(value: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Not recorded";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "Just now";
  const [amount, unit] =
    seconds < 3600
      ? [Math.floor(seconds / 60), "minute"]
      : seconds < 86400
        ? [Math.floor(seconds / 3600), "hour"]
        : seconds < 2592000
          ? [Math.floor(seconds / 86400), "day"]
          : [Math.floor(seconds / 2592000), "month"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"} ago`;
}
