"use client";
import { formatDate, plural } from "@/lib/format";
import { reconnectHref } from "@/lib/meta-connection";
import { operation } from "@/lib/operations";
import type { WorkspaceReadiness } from "@/lib/readiness";
import type { Automation, Channel, Platform, Setup } from "@/lib/types";
import Link from "next/link";
import { useState } from "react";
import ChannelAvatar from "./channel-avatar";
import { useApi } from "./data-cache";
import { Icon } from "./icons";
import Modal from "./modal";
import PageHeading from "./page-heading";
import { ReadinessSummary } from "./readiness";

export default function Channels({
  channels,
  automations,
  setup,
  refresh,
  notify,
  readiness,
  timezone,
}: {
  channels: Channel[];
  automations: Automation[];
  setup: Setup;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  onboarding?: Platform;
  readiness?: WorkspaceReadiness;
  timezone: string;
}) {
  const api = useApi();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{
    channel: Channel;
    action: "remove" | "disable";
  } | null>(null);
  function affected(channel: Channel) {
    return automations.filter(
      (a) =>
        !a.deletedAt &&
        (a.channelId === channel.id || a.published?.channelId === channel.id),
    ).length;
  }
  async function change(
    channel: Channel,
    action: "check" | "enable" | "disable" | "remove",
  ) {
    setBusy(true);
    setError("");
    try {
      if (action === "remove")
        await api(operation("disconnectChannel", { id: channel.id }));
      else if (action === "check")
        await api(operation("checkChannel", { id: channel.id }));
      else
        await api(
          operation("setChannelEnabled", {
            id: channel.id,
            enabled: action === "enable",
          }),
        );
      await refresh();
      setConfirm(null);
      notify(
        action === "remove"
          ? "Account disconnected. Your workspace and saved work are retained."
          : action === "disable"
            ? "Account disabled. Associated automations paused."
            : action === "enable"
              ? "Account enabled. Resume automations individually."
              : "Connection check recorded.",
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="module-content">
      <PageHeading>
        <div>
          <h1>Account settings</h1>
          <p>Manage the account connected to this workspace.</p>
        </div>
      </PageHeading>
      {error && (
        <p className="error-inline" role="alert">
          {error}
        </p>
      )}
      <ReadinessSummary readiness={readiness} />
      {!channels.length ? (
        <div className="panel empty-state">
          <Icon name="channels" size={32} />
          <h2>Account disconnected</h2>
          <p>
            Your workspace, contacts and automations are retained. Reconnect the
            same account from Manage Accounts.
          </p>
          <Link href="/account" className="button primary">
            Manage Accounts
          </Link>
        </div>
      ) : (
        channels.map((channel) => (
          <article
            className="panel workspace-account-settings"
            key={channel.id}
          >
            <div className="connected-account">
              <ChannelAvatar
                name={channel.name}
                platform={channel.platform}
                pictureUrl={channel.pictureUrl}
              />
              <div>
                <strong>{channel.name}</strong>
                <small>
                  {channel.platform === "instagram"
                    ? "Instagram"
                    : "Facebook Messenger"}{" "}
                  · Account {channel.accountId}
                </small>
              </div>
              <span
                className={`status ${channel.enabled === false ? "paused" : channel.health === "error" ? "failed" : "draft"}`}
              >
                {channel.enabled === false
                  ? "Disabled"
                  : channel.health === "healthy"
                    ? "Connected"
                    : channel.health === "error"
                      ? "Needs attention"
                      : "Not checked"}
              </span>
            </div>
            {channel.health === "error" && channel.healthMessage && (
              <p className="field-hint">{channel.healthMessage}</p>
            )}
            {channel.checkedAt && (
              <small className="muted">
                Last checked {formatDate(channel.checkedAt, timezone)} (
                {timezone})
              </small>
            )}
            <div className="row-actions">
              <button
                className="button secondary small"
                disabled={busy}
                onClick={() => change(channel, "check")}
              >
                Check connection
              </button>
              <a
                className="button secondary small"
                href={reconnectHref(channel, setup.authProvider === "clerk")}
              >
                Reconnect account
              </a>
              <button
                className="button secondary small"
                disabled={busy}
                onClick={() =>
                  channel.enabled === false
                    ? change(channel, "enable")
                    : setConfirm({ channel, action: "disable" })
                }
              >
                {channel.enabled === false
                  ? "Enable account"
                  : "Disable account"}
              </button>
              <button
                className="text-button danger-text"
                disabled={busy}
                onClick={() => setConfirm({ channel, action: "remove" })}
              >
                Disconnect account
              </button>
            </div>
            <div className="connection-evidence">
              {!channel.subscription && (
                <p className="field-hint">
                  Reconnect this account to receive new comments and messages.
                </p>
              )}
              <p className="field-hint">
                {plural(affected(channel), "associated automation")}
              </p>
            </div>
          </article>
        ))
      )}
      <p className="field-hint">
        To manage another Page or Instagram account, open its workspace from{" "}
        <Link className="text-button" href="/account">
          Manage Accounts
        </Link>
        .
      </p>
      {confirm && (
        <Modal
          title={
            confirm.action === "remove"
              ? "Disconnect this account?"
              : "Disable this account?"
          }
          onClose={() => {
            if (!busy) setConfirm(null);
          }}
        >
          <p>
            {confirm.channel.name}:{" "}
            {plural(affected(confirm.channel), "associated automation")} will
            pause and pending deliveries will stop. Your workspace and saved
            history stay available.
          </p>
          <p className="field-hint">
            Enabling or reconnecting the account will not automatically resume
            paused automations.
          </p>
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <div className="modal-buttons">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() => change(confirm.channel, confirm.action)}
            >
              {busy
                ? "Updating…"
                : confirm.action === "remove"
                  ? "Disconnect account"
                  : "Disable account"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
