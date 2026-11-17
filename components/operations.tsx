"use client";
import type { DeliveryDetail } from "@/lib/backend-types";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import {
  dayBoundary,
  formatDate,
  nextDay,
  outcomeLabel,
  plural,
} from "@/lib/format";
import { messageSendModeLabel } from "@/lib/message-content";
import { operation, parameter, queryInput } from "@/lib/operation-client";
import type { Activity, Channel } from "@/lib/types";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCursorNavigation } from "./cursor-navigation";
import { useApi, useCachedQuery } from "./data-cache";
import { Icon } from "./icons";
import Modal from "./modal";
import PageHeading from "./page-heading";
import Select, { SelectItem } from "./select";
import { PlatformIcon } from "./shared";
type Detail = DeliveryDetail;
function deliveryLabel(row: Activity) {
  return row.action === "reply"
    ? "Public reply"
    : messageSendModeLabel({
        id: row.nodeId || "private-reply",
        sendMode: row.sendMode,
      });
}
export default function Operations({
  timezone,
  logsOnly = false,
  channel,
}: {
  timezone: string;
  logsOnly?: boolean;
  channel?: Channel;
}) {
  const api = useApi();
  const q = useSearchParams(),
    pathname = usePathname();
  const query = new URLSearchParams(q.toString());
  if (channel) query.delete("platform");
  query.set("browse", "1");
  query.set("view", logsOnly ? "logs" : "deliveries");
  const queryString = query.toString();
  const pages = useCursorNavigation();
  const history = useCachedQuery(
    operation("operations", queryInput(`/api/operations?${queryString}`)),
    LIVE_REFRESH_MS,
  );
  const [filterError, setError] = useState("");
  const data = history.data,
    error = filterError || history.error?.message;
  const [detailError, setDetailError] = useState(""),
    [detail, setDetail] = useState<Detail | null>(null),
    [note, setNote] = useState(""),
    [outcome, setOutcome] = useState<"sent" | "cancelled">("cancelled"),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [cancel, setCancel] = useState<string[] | null>(null);
  const loading = !data && history.isLoading;
  const detailRequest = useRef(0);
  const date = (s: string | null | undefined) => formatDate(s, timezone);
  function filter(patch: Record<string, string>) {
    setError("");
    const params = new URLSearchParams(q.toString());
    params.delete("page");
    params.delete("cursor");
    for (const [key, value] of Object.entries(patch))
      value ? params.set(key, value) : params.delete(key);
    window.history.pushState(null, "", `${pathname}?${params}`);
  }
  useEffect(() => {
    setSelected([]);
  }, [queryString]);
  async function inspect(row: Activity) {
    const request = ++detailRequest.current;
    setDetail({ delivery: row, attempts: [], reviews: [] });
    setDetailError("");
    setNote("");
    setOutcome("cancelled");
    try {
      const d = await api(
        operation("deliveryDetail", {
          id: parameter(
            `/api/operations?id=${encodeURIComponent(row.id)}`,
            "id",
          ),
        }),
      );
      if (request === detailRequest.current) setDetail(d);
    } catch (e) {
      if (request === detailRequest.current)
        setDetailError((e as Error).message);
    }
  }
  const rows = data?.activity || [],
    pending = rows.filter((r) => r.status === "pending").map((r) => r.id);
  const pagination = data && (
    <div className="pagination">
      <button
        className="button secondary small"
        disabled={loading || !pages.canPrevious}
        onClick={pages.previous}
      >
        Previous
      </button>
      <span>
        {plural(data.logs.length + data.activity.length, "record")} on this page
      </span>
      <button
        className="button secondary small"
        disabled={loading || data.isDone}
        onClick={() => pages.next(data.cursor)}
      >
        Next
      </button>
    </div>
  );
  return (
    <section className="module-content">
      <PageHeading>
        <div>
          <h1>{logsOnly ? "Activity logs" : "Delivery activity"}</h1>
          <p>
            {logsOnly
              ? "Track changes to your workspace."
              : "Track your public replies and private messages."}
          </p>
        </div>
        <button
          className="button secondary"
          disabled={loading || busy}
          onClick={() => void history.refresh()}
        >
          <Icon name="refresh" size={17} />
          Refresh
        </button>
      </PageHeading>
      {error && (
        <p className="error-inline" role="alert">
          {error}
        </p>
      )}
      {data?.queueError && (
        <p className="error-inline" role="status">
          {data.queueError}
        </p>
      )}
      {!logsOnly &&
        data &&
        !data.worker.healthy &&
        data.queue.some(
          (item) =>
            (item.status === "pending" || item.status === "processing") &&
            item.count > 0,
        ) && (
          <div className="info-note" role="status">
            <Icon name="warning" />
            <div>
              <strong>Message sending may be delayed</strong>
              <p>If messages remain pending, contact support.</p>
            </div>
          </div>
        )}
      {!logsOnly && data && (
        <div className="queue-summary">
          {data.queue.map((item) => (
            <span className={`status ${item.status}`} key={String(item.status)}>
              {outcomeLabel(String(item.status))}:{" "}
              {Number(item.count).toLocaleString("en")}
              {item.status === "pending"
                ? ` · oldest ${date(String(item.oldest))}`
                : ""}
            </span>
          ))}
        </div>
      )}
      <form
        className="table-toolbar"
        key={`${queryString}:${timezone}`}
        onSubmit={(event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          try {
            const from = String(f.get("fromDay") || ""),
              to = String(f.get("toDay") || "");
            filter({
              search: String(f.get("search") || "").trim(),
              status: String(f.get("status") || ""),
              platform: String(f.get("platform") || ""),
              automation: String(f.get("automation") || ""),
              action: String(f.get("action") || ""),
              fromDay: from,
              toDay: to,
              from: from ? dayBoundary(from, timezone) : "",
              to: to ? dayBoundary(nextDay(to), timezone) : "",
            });
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <label className="search-field">
          <Icon name="search" size={18} />
          <input
            name="search"
            maxLength={200}
            defaultValue={q.get("search") || ""}
            placeholder={
              logsOnly
                ? "Search actions on this page"
                : "Search messages on this page"
            }
            aria-label="Search this page"
          />
        </label>
        {!logsOnly && (
          <>
            <Select
              name="status"
              aria-label="Delivery outcome"
              defaultValue={q.get("status") || "all"}
            >
              <SelectItem value="all">All outcomes</SelectItem>
              {[
                "pending",
                "processing",
                "sent",
                "failed",
                "review",
                "cancelled",
              ].map((s) => (
                <SelectItem key={s} value={s}>
                  {outcomeLabel(s)}
                </SelectItem>
              ))}
            </Select>
            {!channel && (
              <Select
                name="platform"
                aria-label="Channel"
                defaultValue={q.get("platform") || "all"}
              >
                <SelectItem value="all">All channels</SelectItem>
                <SelectItem value="instagram">Instagram</SelectItem>
                <SelectItem value="facebook">Facebook</SelectItem>
              </Select>
            )}
            <input
              name="automation"
              aria-label="Automation ID"
              placeholder="Automation ID (optional)"
              defaultValue={q.get("automation") || ""}
            />
          </>
        )}
        {logsOnly && (
          <input
            name="action"
            aria-label="Exact audit action"
            placeholder="Exact action (optional)"
            defaultValue={q.get("action") || ""}
          />
        )}
        <label>
          From ({timezone})
          <input
            name="fromDay"
            type="date"
            defaultValue={q.get("fromDay") || ""}
          />
        </label>
        <label>
          Through ({timezone})
          <input name="toDay" type="date" defaultValue={q.get("toDay") || ""} />
        </label>
        <button className="button secondary" type="submit">
          Apply filters
        </button>
        <Link className="text-button" href={pathname}>
          Clear filters
        </Link>
      </form>
      {loading ? (
        <p role="status">Loading matching history…</p>
      ) : (
        data && (
          <>
            {!logsOnly && selected.length > 0 && (
              <div className="bulk-bar">
                <strong>
                  {plural(selected.length, "pending delivery")} selected on this
                  page
                </strong>
                <button
                  className="button danger small"
                  onClick={() => setCancel(selected)}
                >
                  Cancel selected
                </button>
              </div>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  {logsOnly ? (
                    <tr>
                      <th>Action</th>
                      <th>Resource</th>
                      <th>Time ({timezone})</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          aria-label="Select pending deliveries on this page"
                          checked={
                            pending.length > 0 &&
                            pending.every((id) => selected.includes(id))
                          }
                          ref={(element) => {
                            if (element)
                              element.indeterminate =
                                selected.length > 0 &&
                                !pending.every((id) => selected.includes(id));
                          }}
                          disabled={!pending.length}
                          onChange={(e) =>
                            setSelected(e.target.checked ? pending : [])
                          }
                        />
                      </th>
                      <th>Automation</th>
                      <th>Account / author</th>
                      <th>Action</th>
                      <th>Outcome</th>
                      <th>Created ({timezone})</th>
                      <th>Details</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {logsOnly
                    ? data.logs.map((r) => (
                        <tr key={String(r.id)}>
                          <td>{String(r.action)}</td>
                          <td className="id-cell">{String(r.resource)}</td>
                          <td>{date(String(r.created))}</td>
                        </tr>
                      ))
                    : rows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Select pending ${deliveryLabel(row)} for ${row.automationName}`}
                              disabled={row.status !== "pending"}
                              checked={selected.includes(row.id)}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? [...selected, row.id]
                                    : selected.filter((id) => id !== row.id),
                                )
                              }
                            />
                          </td>
                          <td>
                            <Link
                              className="text-button"
                              href={`/automation/${row.automationId}`}
                            >
                              {row.automationName}
                            </Link>
                          </td>
                          <td>
                            <PlatformIcon platform={row.platform} />{" "}
                            {row.username}
                            <small className="field-hint">
                              Account {row.accountId || "not recorded"}
                            </small>
                          </td>
                          <td>{deliveryLabel(row)}</td>
                          <td>
                            <span className={`status ${row.status}`}>
                              {outcomeLabel(row.status)}
                            </span>
                            {row.error && (
                              <small className="field-hint">{row.error}</small>
                            )}
                          </td>
                          <td>{date(row.createdAt)}</td>
                          <td>
                            <button
                              className="text-button"
                              onClick={() => inspect(row)}
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
            {data.logs.length + data.activity.length === 0 && (
              <div className="empty-state">
                <Icon name="activity" size={32} />
                <h2>No matching records</h2>
                <p>Try clearing filters or viewing the next page.</p>
              </div>
            )}
            {pagination}
          </>
        )
      )}
      {detail && (
        <Modal
          wide
          title="Delivery details"
          subtitle={deliveryLabel(detail.delivery)}
          onClose={() => {
            if (!busy) {
              detailRequest.current++;
              setDetail(null);
            }
          }}
        >
          <dl className="detail-grid">
            <dt>Outcome</dt>
            <dd>{outcomeLabel(detail.delivery.status)}</dd>
            <dt>Automation</dt>
            <dd>{detail.delivery.automationName}</dd>
            <dt>Channel / account</dt>
            <dd>
              {detail.delivery.platform} /{" "}
              {detail.delivery.accountId || "Not recorded"}
            </dd>
            <dt>Node</dt>
            <dd>{detail.delivery.nodeId || "Not recorded"}</dd>
            <dt>Published revision</dt>
            <dd className="id-cell">
              {detail.delivery.revisionId || "Not recorded"}
            </dd>
            <dt>Created ({timezone})</dt>
            <dd>{date(detail.delivery.createdAt)}</dd>
            {detail.delivery.dueAt && (
              <>
                <dt>Next eligible attempt</dt>
                <dd>{date(detail.delivery.dueAt)}</dd>
              </>
            )}
            <dt>Comment</dt>
            <dd>{detail.delivery.comment}</dd>
            <dt>Message</dt>
            <dd>{detail.delivery.text || "Not recorded"}</dd>
            <dt>Original / latest error</dt>
            <dd>{detail.delivery.error || "None"}</dd>
          </dl>
          <h3>Attempt history</h3>
          {detail.attempts.length ? (
            <ol className="affected-list">
              {detail.attempts.map((a) => (
                <li key={Number(a.attempt)}>
                  <strong>
                    Attempt {Number(a.attempt)} ·{" "}
                    {outcomeLabel(String(a.outcome))}
                  </strong>
                  <p>
                    {date(String(a.started))} →{" "}
                    {date(a.finished as string | null)}
                  </p>
                  {a.error ? <p>{String(a.error)}</p> : null}
                  {a.providerId ? (
                    <p className="id-cell">
                      Provider ID: {String(a.providerId)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No attempt details available.</p>
          )}
          {detail.reviews.length > 0 && (
            <>
              <h3>Review history</h3>
              <ol className="affected-list">
                {detail.reviews.map((r, i) => (
                  <li key={i}>
                    <strong>
                      {outcomeLabel(String(r.outcome))} ·{" "}
                      {date(String(r.created))}
                    </strong>
                    <p>Reviewer: {String(r.actor)}</p>
                    <p>Original uncertainty: {String(r.reason)}</p>
                    <p>Evidence: {String(r.note)}</p>
                  </li>
                ))}
              </ol>
            </>
          )}
          {detailError && (
            <p role="alert" className="error-inline">
              {detailError}
            </p>
          )}
          {detail.delivery.status === "pending" && (
            <button
              className="button danger"
              disabled={busy}
              onClick={() => setCancel([detail.delivery.id])}
            >
              Cancel pending delivery
            </button>
          )}
          {detail.delivery.status === "review" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setDetailError("");
                try {
                  await api(
                    operation("resolveDelivery", {
                      id: detail.delivery.id,
                      note,
                      outcome,
                    }),
                  );
                  await inspect(detail.delivery);
                } catch (e) {
                  setDetailError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="info-note">
                <Icon name="warning" />
                <p>
                  Check the recipient conversation in Meta, then record the
                  evidence. Recording a review sends no message.
                </p>
              </div>
              <label className="field-label" htmlFor="review-outcome">
                Verified outcome
              </label>
              <Select
                id="review-outcome"
                value={outcome}
                onValueChange={(value) =>
                  setOutcome(value === "sent" ? "sent" : "cancelled")
                }
              >
                <SelectItem value="cancelled">
                  Close without counting a send
                </SelectItem>
                <SelectItem value="sent">Confirmed sent in Meta</SelectItem>
              </Select>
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
      {cancel && (
        <Modal
          title={`Cancel ${plural(cancel.length, "pending delivery")}?`}
          onClose={() => {
            if (!busy) setCancel(null);
          }}
        >
          <p className="modal-description">
            This stops only pending work. In-flight requests can complete.
            Cancelled work will not be replayed.
          </p>
          {detailError && (
            <p className="error-inline" role="alert">
              {detailError}
            </p>
          )}
          <div className="modal-buttons">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setCancel(null)}
            >
              Keep pending
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setDetailError("");
                try {
                  await api(operation("cancelDelivery", { ids: cancel }));
                  setCancel(null);
                  setDetail(null);
                  setSelected([]);
                } catch (e) {
                  setDetailError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Cancel deliveries
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
