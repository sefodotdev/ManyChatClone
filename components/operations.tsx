"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Activity } from "@/lib/types";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
import Modal from "./modal";
type Operations = {
  worker: { lastSeen: string | null; healthy: boolean };
  logs: { action: string; resource: string; created: string }[];
  queue: { status: string; count: number; oldest: string }[];
  activity: Activity[];
  page: number;
};
export default function Operations({
  timezone,
  logsOnly = false,
}: {
  timezone: string;
  logsOnly?: boolean;
}) {
  const [data, setData] = useState<Operations | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("all"),
    [selected, setSelected] = useState<Activity | null>(null),
    [note, setNote] = useState(""),
    [outcome, setOutcome] = useState("cancelled"),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(1);
  async function refresh() {
    setData(await api<Operations>(`/api/operations?page=${page}`));
  }
  useEffect(() => {
    let active = true;
    api<Operations>(`/api/operations?page=${page}`)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [page]);
  const rows = data?.activity.filter(
    (a) =>
      (status === "all" || a.status === status) &&
      `${a.automationName} ${a.username} ${a.comment} ${a.error}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const date = (s: string) =>
    new Date(s).toLocaleString("en", { timeZone: timezone });
  return (
    <section className="module-content">
      <div className="page-heading">
        <div>
          <h1>{logsOnly ? "Operational logs" : "Delivery activity"}</h1>
          <p>
            {logsOnly
              ? "Workspace configuration and delivery-review audit trail."
              : "Public replies and private messages have independent outcomes."}
          </p>
        </div>
        <button
          className="button secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Icon name="refresh" size={17} />
          Refresh
        </button>
      </div>
      {error && (
        <p className="error-inline" role="alert">
          {error}
        </p>
      )}
      {data && (
        <div className="info-note">
          <Icon name={data.worker.healthy ? "success" : "warning"} />
          <p>
            Delivery worker:{" "}
            {data.worker.healthy ? "recent heartbeat" : "no recent heartbeat"}.
            {data.worker.lastSeen
              ? ` Last completed cycle: ${date(data.worker.lastSeen)}.`
              : " No worker heartbeat has been recorded."}{" "}
            Queue counts below are scoped to this workspace.
          </p>
        </div>
      )}
      {!data ? (
        <div className="empty-state" role="status">
          Loading operational records…
        </div>
      ) : logsOnly ? (
        <>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Resource</th>
                  <th>Time ({timezone})</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((r, i) => (
                  <tr key={i}>
                    <td>{r.action}</td>
                    <td className="id-cell">{r.resource}</td>
                    <td>{date(r.created)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.logs.length && (
              <div className="empty-state">
                <h2>No audit records on this page</h2>
              </div>
            )}
          </div>
          <div className="pagination">
            <button
              className="button secondary small"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              className="button secondary small"
              disabled={data.logs.length < 50}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="queue-summary">
            {data.queue.map((q) => (
              <span className={`status ${q.status}`} key={q.status}>
                {q.status === "sent" ? "Accepted" : q.status}: {q.count}
              </span>
            ))}
          </div>
          <div className="table-toolbar">
            <label className="search-field">
              <Icon name="search" size={18} />
              <input
                value={search}
                placeholder="Search recent deliveries"
                aria-label="Search recent deliveries"
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Delivery status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All outcomes</option>
              {[
                "pending",
                "processing",
                "sent",
                "failed",
                "review",
                "cancelled",
              ].map((s) => (
                <option value={s} key={s}>
                  {s === "sent" ? "Accepted by Meta" : s}
                </option>
              ))}
            </select>
            <small className="muted">Latest 100 delivery records</small>
          </div>
          {rows?.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Automation</th>
                    <th>Comment author</th>
                    <th>Action</th>
                    <th>Outcome</th>
                    <th>Created ({timezone})</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link
                          className="text-button"
                          href={`/automation/${a.automationId}`}
                        >
                          {a.automationName}
                        </Link>
                      </td>
                      <td>
                        <PlatformIcon platform={a.platform} /> {a.username}
                      </td>
                      <td>
                        {a.action === "reply" ? "Public reply" : "Private DM"}
                      </td>
                      <td>
                        <span className={`status ${a.status}`}>
                          {a.status === "sent" ? "Accepted by Meta" : a.status}
                        </span>
                      </td>
                      <td>{date(a.createdAt)}</td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => {
                            setSelected(a);
                            setNote("");
                            setOutcome("cancelled");
                          }}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <Icon name="activity" size={32} />
              <h2>
                {data.activity.length
                  ? "No matching delivery records"
                  : "No delivery jobs yet"}
              </h2>
              <p>
                Only real webhook-triggered jobs appear here. Local previews do
                not create activity.
              </p>
            </div>
          )}
          <p className="field-hint">
            “Accepted by Meta” confirms a successful send request, including
            explicitly verified review outcomes. It does not confirm delivery or
            reading. No automatic replay is available for uncertain sends.
          </p>
        </>
      )}
      {selected && (
        <Modal
          wide
          title="Delivery details"
          subtitle={
            selected.action === "reply"
              ? "Public comment response"
              : "Initial private reply"
          }
          onClose={() => setSelected(null)}
        >
          <dl className="detail-grid">
            <dt>Outcome</dt>
            <dd>
              {selected.status === "sent"
                ? "Accepted by Meta"
                : selected.status}
            </dd>
            <dt>Automation</dt>
            <dd>{selected.automationName}</dd>
            <dt>Published revision</dt>
            <dd className="id-cell">
              {selected.revisionId || "Legacy job: revision not recorded"}
            </dd>
            <dt>Comment</dt>
            <dd>{selected.comment}</dd>
            <dt>Persisted message</dt>
            <dd>{selected.text || "Unavailable for legacy record"}</dd>
            <dt>Attempts</dt>
            <dd>{selected.attempts}</dd>
            <dt>Error / review note</dt>
            <dd>{selected.error || "None"}</dd>
          </dl>
          {selected.status === "review" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await api("/api/operations", {
                    method: "POST",
                    body: JSON.stringify({ id: selected.id, note, outcome }),
                  });
                  await refresh();
                  setSelected(null);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="info-note">
                <Icon name="warning" />
                <p>
                  Check the recipient conversation in Meta before recording an
                  outcome. This action records your verification and sends no
                  message.
                </p>
              </div>
              <label className="field-label" htmlFor="review-outcome">
                Verified outcome
              </label>
              <select
                id="review-outcome"
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
              >
                <option value="cancelled">Close without counting a send</option>
                <option value="sent">Confirmed sent in Meta</option>
              </select>
              <label className="field-label" htmlFor="review-note">
                Review evidence (exclude credentials)
              </label>
              <textarea
                id="review-note"
                required
                maxLength={500}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {error && (
                <p className="error-inline" role="alert">
                  {error}
                </p>
              )}
              <div className="modal-buttons">
                <button
                  className="button primary"
                  disabled={busy || !note.trim()}
                >
                  Record verified outcome
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
