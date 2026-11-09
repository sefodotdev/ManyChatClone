"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { formatDate, plural } from "@/lib/format";
import type { WorkspaceReadiness } from "@/lib/readiness";
import { DeliveryEvidence } from "./readiness";
import { useRouter, useSearchParams } from "next/navigation";
import type { Automation, Channel, Setup, Platform } from "@/lib/types";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
import Modal from "./modal";
import { ConnectionDetails } from "./connection-dialog";
export default function Channels({
  channels,
  automations,
  setup,
  refresh,
  notify,
  onboarding,
  readiness,
  timezone,
}: {
  channels: Channel[];
  automations: Automation[];
  setup: Setup;
  refresh: () => Promise<void>;
  notify: (s: string) => void;
  onboarding?: Platform;
  readiness?: WorkspaceReadiness;
  timezone: string;
}) {
  const router = useRouter(),
    q = useSearchParams();
  const [error, setError] = useState(""),
    [pages, setPages] = useState<{
      platform: Platform;
      pages: {
        id: string;
        name: string;
        instagram?: { id: string; username?: string };
      }[];
    } | null>(null),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false),
    [disconnect, setDisconnect] = useState<Channel | null>(null),
    [connectionAction, setConnectionAction] = useState<"remove" | "disable">(
      "remove",
    );
  useEffect(() => {
    let active = true;
    if (q.get("choose"))
      api<NonNullable<typeof pages>>("/api/meta/pages")
        .then((r) => {
          if (active) setPages(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    if (q.get("error")) setError(q.get("error")!);
    return () => {
      active = false;
    };
  }, [q]);
  function affected(c: Channel) {
    return automations.filter(
      (a) =>
        !a.deletedAt &&
        (a.channelId === c.id || a.published?.channelId === c.id),
    );
  }
  async function change(c: Channel, action: string) {
    setBusy(true);
    setError("");
    try {
      await api("/api/channels", {
        method: "POST",
        body: JSON.stringify({ id: c.id, action }),
      });
      await refresh();
      notify(
        action === "disable"
          ? "Channel disabled. Associated automations paused."
          : action === "enable"
            ? "Channel enabled. Resume automations individually."
            : "Connection check recorded.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="module-content">
      <div className="page-heading">
        <div>
          {onboarding && (
            <Link className="back-link" href="/settings/channels">
              <Icon name="back" size={16} />
              Channels
            </Link>
          )}
          <h1>
            {onboarding
              ? `Connect ${onboarding === "instagram" ? "Instagram" : "Facebook Messenger"}`
              : "Channels"}
          </h1>
          <p>
            {onboarding
              ? "Authorize with Meta, select your account, then return to your workspace."
              : "Account identity, connection checks and delivery controls."}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="error-inline">
          {error}
        </p>
      )}
      <div className="readiness-note">
        <Icon name="info" />
        <div>
          <strong>Workspace access and Meta access are separate</strong>
          <p>
            Your workspace is available. Independent Meta accounts still require
            eligible app access or approved permissions. Live mode alone does
            not grant approval.
          </p>
        </div>
      </div>
      {onboarding ? (
        <div className="onboarding-panel">
          <ConnectionDetails platform={onboarding} setup={setup} />
        </div>
      ) : (
        <div className="channels-grid">
          {(["instagram", "facebook"] as const).map((platform) => (
            <article className="channel-card" key={platform}>
              <div className="channel-card-body">
                <div className="channel-card-title">
                  <PlatformIcon platform={platform} size={28} />
                  <h2>
                    {platform === "instagram"
                      ? "Instagram"
                      : "Facebook Messenger"}
                  </h2>
                </div>
                <p>
                  {platform === "instagram"
                    ? "Professional accounts linked through a Facebook Page."
                    : "Page comment replies and initial private messages."}
                </p>
                {channels
                  .filter((c) => c.platform === platform)
                  .map((c) => (
                    <div className="connection-record" key={c.id}>
                      <div className="connected-account">
                        <span className="avatar-small">{c.name[0]}</span>
                        <div>
                          <strong>{c.name}</strong>
                          <small>
                            {c.username} · Account {c.accountId}
                          </small>
                        </div>
                        <span
                          className={`status ${c.enabled === false ? "paused" : c.health === "error" ? "failed" : "draft"}`}
                        >
                          {c.enabled === false
                            ? "Disabled"
                            : c.health === "healthy"
                              ? "Identity verified"
                              : c.health === "error"
                                ? "Needs attention"
                                : "Not checked"}
                        </span>
                      </div>
                      <p className="field-hint">
                        {c.healthMessage ||
                          "Credentials are saved. Check identity access and inspect delivery evidence below."}
                      </p>
                      {c.checkedAt && (
                        <small className="muted">
                          Identity checked {formatDate(c.checkedAt, timezone)} (
                          {timezone})
                        </small>
                      )}
                      <div className="connection-evidence">
                        <p className="field-hint">
                          {c.subscription
                            ? `Webhook subscription saved ${formatDate(c.subscription.checkedAt, timezone)} (${timezone}): ${c.subscription.fields.join(", ")}. This records the authorization response, not a current provider check.`
                            : "Webhook subscription: not recorded for this connection. Refresh permissions to record a new subscription result."}
                        </p>
                        <p className="field-hint">
                          Messaging permission: not independently verified by an
                          identity read.
                        </p>
                        {readiness?.channels
                          .filter((r) => r.channelId === c.id)
                          .map((r) => (
                            <div key={r.channelId}>
                              <p className="field-hint">
                                {plural(r.contacts, "identified contact")}
                              </p>
                              <DeliveryEvidence
                                evidence={r.evidence}
                                timezone={timezone}
                              />
                            </div>
                          ))}
                      </div>
                      <p className="field-hint">
                        {affected(c).length} associated automation
                        {affected(c).length === 1 ? "" : "s"}
                      </p>
                      <div className="row-actions">
                        <button
                          className="button secondary small"
                          disabled={busy}
                          onClick={() => change(c, "check")}
                        >
                          Check connection
                        </button>
                        <a
                          className="button secondary small"
                          href={`/api/meta/connect?platform=${platform}`}
                        >
                          Refresh permissions
                        </a>
                        <button
                          className="button secondary small"
                          disabled={busy}
                          onClick={() =>
                            c.enabled === false
                              ? change(c, "enable")
                              : (setConnectionAction("disable"),
                                setDisconnect(c))
                          }
                        >
                          {c.enabled === false ? "Enable" : "Disable"}
                        </button>
                        <button
                          className="text-button danger-text"
                          disabled={busy}
                          onClick={() => {
                            setConnectionAction("remove");
                            setDisconnect(c);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                <Link
                  className="button primary"
                  href={`/settings/channels/connect/${platform}`}
                >
                  <Icon name="plus" size={17} />
                  Connect{" "}
                  {channels.some((c) => c.platform === platform)
                    ? "another account"
                    : platform === "instagram"
                      ? "Instagram"
                      : "Facebook"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {pages && (
        <Modal
          title="Choose an authorized account"
          subtitle="Only authorized eligible accounts appear here."
          onClose={() => {
            setPages(null);
            router.replace("/settings/channels");
          }}
        >
          <div className="page-options">
            {pages.pages.map((p) => (
              <button
                className={`page-option ${selected === p.id ? "chosen" : ""}`}
                aria-pressed={selected === p.id}
                key={p.id}
                onClick={() => setSelected(p.id)}
              >
                <PlatformIcon platform={pages.platform} />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {pages.platform === "instagram"
                      ? p.instagram?.username || p.instagram?.id
                      : "Facebook Page"}
                  </small>
                </span>
                <span className="radio-dot" />
              </button>
            ))}
          </div>
          {!pages.pages.length && (
            <p className="info-note">
              No eligible accounts remain. Restart authorization and grant
              access to a Page you manage.
            </p>
          )}
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <button
            className="button primary full"
            disabled={!selected || busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api("/api/meta/pages", {
                  method: "POST",
                  body: JSON.stringify({ pageId: selected }),
                });
                await refresh();
                setPages(null);
                router.replace("/settings/channels?connected=1");
                notify(
                  "Account connected. Configure and publish an automation to start.",
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Connecting…" : "Connect selected account"}
          </button>
        </Modal>
      )}
      {q.get("connected") && (
        <div className="success-note" role="status">
          Account connected. Connection is separate from a verified live message
          delivery.{" "}
          <Link href="/automation/new" className="text-button">
            Create automation
            <Icon name="arrow" size={16} />
          </Link>
        </div>
      )}
      {disconnect && (
        <Modal
          title={`${connectionAction === "remove" ? "Remove" : "Disable"} ${disconnect.name}?`}
          subtitle="Associated automations will pause and pending jobs will be cancelled."
          onClose={() => setDisconnect(null)}
        >
          <p className="modal-description">
            {connectionAction === "remove"
              ? "This removes the locally stored credential. Contacts and retained outcomes are preserved. Revoke provider authorization separately in Meta Business Integrations if needed."
              : "Credentials are retained. Associated published automations pause and pending deliveries stop. Enabling this channel later will not resume automations."}{" "}
            In-flight provider requests may complete.
          </p>
          <h3>Affected automations</h3>
          <ul className="affected-list">
            {affected(disconnect).map((a) => (
              <li key={a.id}>{a.name}</li>
            ))}
          </ul>
          {!affected(disconnect).length && (
            <p className="muted">No associated automations.</p>
          )}
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <div className="modal-buttons">
            <button
              className="button secondary"
              onClick={() => setDisconnect(null)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  if (connectionAction === "remove")
                    await api(
                      `/api/channels?id=${encodeURIComponent(disconnect.id)}`,
                      { method: "DELETE" },
                    );
                  else
                    await api("/api/channels", {
                      method: "POST",
                      body: JSON.stringify({
                        id: disconnect.id,
                        action: "disable",
                      }),
                    });
                  await refresh();
                  setDisconnect(null);
                  notify(
                    `Channel ${connectionAction === "remove" ? "removed" : "disabled"}. Associated automations are paused.`,
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {connectionAction === "remove"
                ? "Remove channel"
                : "Disable channel"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
