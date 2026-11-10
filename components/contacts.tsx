"use client";
import { formatDate } from "@/lib/format";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import type { Contact } from "@/lib/types";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
import Modal from "./modal";
import { messageVariables } from "@/lib/message-variables";
type Tag = { id: string; name: string; usage: number };
export default function Contacts({
  id,
  timezone,
}: {
  id?: string;
  timezone: string;
}) {
  const router = useRouter(),
    q = useSearchParams(),
    search = q.get("search") || "",
    tag = q.get("tag") || "",
    page = Math.max(1, Number(q.get("page")) || 1);
  const [data, setData] = useState<{
      items: Contact[];
      total: number;
      page: number;
    } | null>(null),
    [tags, setTags] = useState<Tag[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [tagOpen, setTagOpen] = useState(false),
    [tagName, setTagName] = useState(""),
    [busy, setBusy] = useState(false),
    [runs, setRuns] = useState<
      {
        id: string;
        automationId: string;
        revisionId: string;
        created: string;
      }[]
    >([]),
    [detail, setDetail] = useState<Contact | null>(null);
  function filter(patch: Record<string, string>) {
    const p = new URLSearchParams(q.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) p.set(key, value);
      else p.delete(key);
    }
    router.replace(`/contacts?${p}`);
  }
  async function refresh() {
    const [list, allTags] = await Promise.all([
      api<typeof data>(
        `/api/contacts?search=${encodeURIComponent(search)}&page=${page}&tag=${encodeURIComponent(tag)}`,
      ),
      api<Tag[]>("/api/tags"),
    ]);
    setData(list);
    setTags(allTags);
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      api<typeof data>(
        `/api/contacts?search=${encodeURIComponent(search)}&page=${page}&tag=${encodeURIComponent(tag)}`,
      ),
      api<Tag[]>("/api/tags"),
    ])
      .then(([list, allTags]) => {
        if (active) {
          setData(list);
          setTags(allTags);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, page, tag]);
  useEffect(() => {
    if (!id) {
      setDetail(null);
      return;
    }
    let active = true;
    setError("");
    api<{ contact: Contact; runs: typeof runs }>(
      `/api/contacts?id=${encodeURIComponent(id)}`,
    )
      .then((r) => {
        if (active) {
          setDetail(r.contact);
          setRuns(r.runs);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  async function tagContact(contact: Contact, tagId: string, remove: boolean) {
    setBusy(true);
    try {
      await api("/api/contacts", {
        method: "POST",
        body: JSON.stringify({ id: contact.id, tagId, remove }),
      });
      const r = await api<{ contact: Contact }>(
        `/api/contacts?id=${contact.id}`,
      );
      setDetail(r.contact);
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
      <aside className="module-nav">
        <h2>Contacts</h2>
        <Link href="/contacts" className={!tag ? "selected" : ""}>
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
        <div className="page-heading">
          <div>
            <h1>Contacts</h1>
            <p>
              People identified in matching comments. Subscription permission
              remains unknown.
            </p>
          </div>
          <div className="row-actions">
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
        </div>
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
          <span className="muted">{data?.total ?? "…"} contacts</span>
        </div>
        {loading ? (
          <div className="empty-state" role="status">
            Loading contacts…
          </div>
        ) : data?.items.length ? (
          <div className="table-scroll">
            <table>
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
                        <strong>{c.name}</strong>
                      </Link>
                    </td>
                    <td>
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
              {search || tag ? "No matching contacts" : "No contacts yet"}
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
          <span>25 per page</span>
          <button
            className="button secondary small"
            disabled={page === 1}
            onClick={() => filter({ page: String(page - 1) })}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            className="button secondary small"
            disabled={!data || page * 25 >= data.total}
            onClick={() => filter({ page: String(page + 1) })}
          >
            Next
          </button>
        </div>
        <p className="field-hint">
          Identities remain separate across accounts and platforms. No email,
          phone, gender or messaging consent is inferred.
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
    </div>
  );
}
