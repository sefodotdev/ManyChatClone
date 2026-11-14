"use client";
import PageHeading from "./page-heading";
import { formatDate } from "@/lib/format";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useCursorNavigation } from "./cursor-navigation";
import type { ContactsPage } from "@/lib/backend-types";
import type { Contact } from "@/lib/types";
import { PlatformIcon } from "./shared";
import { useApi, useCachedQuery } from "./data-cache";
import { Icon } from "./icons";
import Modal from "./modal";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import { messageVariables } from "@/lib/message-variables";
import {
  ContactEventControls,
  SequenceManager,
} from "./contact-event-controls";
type Tag = { id: string; name: string; usage: number };
export default function Contacts({
  id,
  timezone,
}: {
  id?: string;
  timezone: string;
}) {
  const api = useApi();
  const router = useRouter(),
    q = useSearchParams(),
    search = q.get("search") || "",
    tag = q.get("tag") || "";
  const pagination = useCursorNavigation();
  const listUrl = `/api/contacts?browse=1&search=${encodeURIComponent(search)}&cursor=${encodeURIComponent(pagination.cursor)}&tag=${encodeURIComponent(tag)}`;
  const listQuery = useCachedQuery<ContactsPage>(listUrl, LIVE_REFRESH_MS);
  const tagsQuery = useCachedQuery<Tag[]>("/api/tags");
  const detailQuery = useCachedQuery<{
    contact: Contact;
    runs: {
      id: string;
      automationId: string;
      revisionId: string;
      created: string;
      outcome?: string;
      reason?: string;
      triggerType?: string;
    }[];
  }>(id ? `/api/contacts?id=${encodeURIComponent(id)}` : null, LIVE_REFRESH_MS);
  const data = listQuery.data,
    tags = tagsQuery.data ?? [],
    runs = detailQuery.data?.runs ?? [],
    detail = detailQuery.data?.contact ?? null,
    loading = !data && listQuery.isLoading;
  const [actionError, setError] = useState(""),
    [sequencesOpen, setSequencesOpen] = useState(false),
    [tagOpen, setTagOpen] = useState(false),
    [tagName, setTagName] = useState(""),
    [busy, setBusy] = useState(false);
  const error =
    actionError ||
    listQuery.error?.message ||
    tagsQuery.error?.message ||
    detailQuery.error?.message;
  function filter(patch: Record<string, string>) {
    const p = new URLSearchParams(q.toString());
    p.delete("cursor");
    for (const [key, value] of Object.entries(patch)) {
      if (value) p.set(key, value);
      else p.delete(key);
    }
    window.history.replaceState(null, "", `/contacts?${p}`);
  }
  async function refresh() {
    await Promise.all([api(listUrl), api("/api/tags")]);
  }
  async function tagContact(contact: Contact, tagId: string, remove: boolean) {
    setBusy(true);
    try {
      await api("/api/contacts", {
        method: "POST",
        body: JSON.stringify({ id: contact.id, tagId, remove }),
      });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const date = (s: string) => formatDate(s, timezone);
  return (
    <div className="module-layout">
      <aside className="module-nav" aria-label="Contact navigation">
        <Link href="/contacts" className={!tag ? "selected" : ""}>
          <Icon name="users" size={19} />
          All contacts
        </Link>
        <div className="module-nav-label">
          Tags
          <button
            className="icon-button"
            aria-label="Create tag"
            onClick={() => setTagOpen(true)}
          >
            <Icon name="plus" size={16} />
          </button>
        </div>
        {tags.map((t) => (
          <button
            key={t.id}
            className={tag === t.id ? "selected" : ""}
            onClick={() => filter({ tag: t.id, page: "" })}
          >
            {t.name}
            <span>{t.usage}</span>
          </button>
        ))}
      </aside>
      <section className="module-content">
        <PageHeading>
          <div>
            <h1>Contacts</h1>
            <p>
              People who interact with this account. Manage their fields, tags,
              sequences and automation history.
            </p>
          </div>
          <div className="row-actions">
            <button
              className="button secondary"
              onClick={() => setSequencesOpen(true)}
            >
              Manage sequences
            </button>
            <a
              href="/api/contacts?format=csv"
              className="button secondary"
              download="contacts.csv"
            >
              Export workspace CSV
            </a>
            <button
              className="button secondary"
              onClick={() => setTagOpen(true)}
            >
              <Icon name="plus" size={17} />
              Create tag
            </button>
          </div>
        </PageHeading>
        {error && (
          <p role="alert" className="error-inline">
            {error}
          </p>
        )}
        <div className="table-toolbar">
          <form
            className="search-field"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              filter({ search: String(form.get("search") || ""), page: "" });
            }}
          >
            <Icon name="search" size={18} />
            <input
              name="search"
              key={search}
              defaultValue={search}
              maxLength={100}
              placeholder="Search contacts"
              aria-label="Search contacts"
            />
            <button className="text-button">Search</button>
          </form>
          {(search || tag) && (
            <Link className="text-button" href="/contacts">
              Clear filters
            </Link>
          )}
          <span className="muted">
            {data
              ? `${data.items.length} contacts on this page`
              : "Loading contacts…"}
          </span>
        </div>
        {loading ? (
          <div className="empty-state" role="status">
            Loading contacts…
          </div>
        ) : data?.items.length ? (
          <div className="table-scroll">
            <table className="contacts-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Channel</th>
                  <th>Subscription</th>
                  <th>Tags</th>
                  <th>First observed</th>
                  <th>Last observed</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link className="table-name" href={`/contacts/${c.id}`}>
                        <span className="avatar-small">{c.name[0]}</span>
                        <span>
                          <strong>{c.name}</strong>
                          <small className="contact-mobile-meta">
                            {c.platform} · {c.subscription}
                          </small>
                        </span>
                      </Link>
                    </td>
                    <td className="contact-platform">
                      <PlatformIcon platform={c.platform} /> {c.platform}
                    </td>
                    <td>
                      <span className="status draft">{c.subscription}</span>
                    </td>
                    <td>
                      {c.tags.map((t) => (
                        <span className="keyword" key={t.id}>
                          {t.name}
                        </span>
                      ))}
                    </td>
                    <td>{date(c.createdAt)}</td>
                    <td>{date(c.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <Icon name="users" size={34} />
            <h2>
              {pagination.cursor || !data?.isDone
                ? "No contacts match on this page"
                : search || tag
                  ? "No matching contacts"
                  : "No contacts yet"}
            </h2>
            <p>
              New matching comments with a provider author ID create
              channel-scoped contact records. Previews create no contacts.
            </p>
            <Link className="button primary" href="/automation">
              Go to automations
            </Link>
          </div>
        )}
        <div className="pagination">
          <span>
            {search
              ? "Search scans up to 250 contacts per page"
              : "Up to 25 contacts per page"}
          </span>
          <button
            className="button secondary small"
            disabled={!pagination.canPrevious}
            onClick={pagination.previous}
          >
            Previous
          </button>
          <button
            className="button secondary small"
            disabled={!data || data.isDone}
            onClick={() => data && pagination.next(data.cursor)}
          >
            Next
          </button>
        </div>
        <p className="field-hint">
          Search and tag filters apply to each page; continue with Next until
          the end. Identities remain separate across accounts and platforms. No
          email, phone, gender or messaging consent is inferred.
        </p>
      </section>
      {detail && (
        <Modal
          wide
          title={detail.name}
          subtitle="Contact identity and acquisition history"
          onClose={() => router.push("/contacts")}
        >
          <dl className="detail-grid">
            <dt>Channel</dt>
            <dd>{detail.platform}</dd>
            <dt>Channel account ID</dt>
            <dd>{detail.accountId}</dd>
            <dt>Person ID</dt>
            <dd>{detail.authorId}</dd>
            <dt>Subscription</dt>
            <dd>
              {detail.subscription} — comments do not establish permission for
              campaigns.
            </dd>
            <dt>First observed</dt>
            <dd>{date(detail.createdAt)}</dd>
          </dl>
          <h3>Contact fields</h3>
          <dl className="detail-grid">
            {messageVariables.map((v) => (
              <Fragment key={v.key}>
                <dt>{v.label}</dt>
                <dd>
                  {v.key === "contact_id"
                    ? detail.id
                    : v.key === "subscription_status"
                      ? detail.subscription
                      : detail.fields?.[v.key] || "Not collected"}
                </dd>
              </Fragment>
            ))}
          </dl>
          <ContactEventControls contact={detail} />
          <h3>Tags</h3>
          <div className="tag-controls">
            {tags.map((t) => (
              <button
                disabled={busy}
                key={t.id}
                className={`button small ${detail.tags.some((x) => x.id === t.id) ? "primary" : "secondary"}`}
                onClick={() =>
                  tagContact(
                    detail,
                    t.id,
                    detail.tags.some((x) => x.id === t.id),
                  )
                }
              >
                {t.name}
                {detail.tags.some((x) => x.id === t.id) && (
                  <Icon name="check" size={14} />
                )}
              </button>
            ))}
            {!tags.length && (
              <p className="muted">
                Create a tag from the contact list to organize contacts.
              </p>
            )}
          </div>
          <h3>Automation runs</h3>
          <div className="history-list">
            {runs.map((r) => (
              <Link key={r.id} href={`/automation/${r.automationId}`}>
                <Icon name="automation" size={16} />
                <span>
                  View automation <small>{date(r.created)}</small>
                  {r.triggerType && (
                    <small>
                      {r.triggerType.replaceAll("-", " ")} ·{" "}
                      {r.outcome || "started"}
                    </small>
                  )}
                  {r.reason && <small>{r.reason}</small>}
                </span>
                <Icon name="external" size={15} />
              </Link>
            ))}
            {!runs.length && <p>No retained runs.</p>}
          </div>
          {error && (
            <p role="alert" className="error-inline">
              {error}
            </p>
          )}
        </Modal>
      )}
      {tagOpen && (
        <Modal title="Create tag" onClose={() => setTagOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api("/api/tags", {
                  method: "POST",
                  body: JSON.stringify({ name: tagName }),
                });
                await refresh();
                setTagOpen(false);
                setTagName("");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field-label" htmlFor="tag-name">
              Tag name
            </label>
            <input
              id="tag-name"
              required
              autoFocus
              maxLength={60}
              value={tagName}
              onChange={(e) => setTagName(e.target.value)}
            />
            {error && (
              <p className="error-inline" role="alert">
                {error}
              </p>
            )}
            <div className="modal-buttons">
              <button className="button primary" disabled={busy}>
                Create tag
              </button>
            </div>
          </form>
        </Modal>
      )}
      {sequencesOpen && (
        <SequenceManager onClose={() => setSequencesOpen(false)} />
      )}
    </div>
  );
}
