"use client";
import { useEffect, useState } from "react";
import type { Channel, Setup, Platform } from "@/lib/types";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
import Modal from "./modal";
import { ConnectionDialog, SetupDialog } from "./connection-dialog";
export default function Channels({
  channels,
  setup,
  connect,
  setConnect,
  refresh,
  notify,
}: {
  channels: Channel[];
  setup: Setup;
  connect: Platform | null;
  setConnect: (p: Platform | null) => void;
  refresh: () => Promise<void>;
  notify: (s: string) => void;
}) {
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
    [config, setConfig] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("choose"))
      api<typeof pages>("/api/meta/pages")
        .then(setPages)
        .catch((e) => setError(e.message));
    if (q.get("setup")) setConfig(true);
  }, []);
  return (
    <>
      <div className="channels-grid">
        {(["instagram", "facebook"] as const).map((p) => {
          const list = channels.filter((c) => c.platform === p);
          return (
            <section className="channel-card" key={p}>
              <div className={`channel-cover ${p}`}>
                <Icon name={p} size={48} />
                <span className="cover-decoration">✳</span>
              </div>
              <div className="channel-card-body">
                <div className="channel-card-title">
                  <h2>
                    {p === "instagram" ? "Instagram" : "Facebook Messenger"}
                  </h2>
                  <span
                    className={`status ${list.length ? "active" : "draft"}`}
                  >
                    <span />
                    {list.length ? "Connected" : "Not connected"}
                  </span>
                </div>
                <p>
                  {p === "instagram"
                    ? "Turn comments on your posts and reels into personal DMs."
                    : "Keep the conversation going from your Page to Messenger."}
                </p>
                {list.map((c) => (
                  <div className="connected-account" key={c.id}>
                    <PlatformIcon platform={p} />
                    <div>
                      <strong>{c.name}</strong>
                      <small>
                        {p === "instagram" ? "@" : ""}
                        {c.username}
                      </small>
                    </div>
                    <button
                      className="icon-button danger-text"
                      aria-label={`Disconnect ${c.name}`}
                      onClick={() => setDisconnect(c)}
                    >
                      <Icon name="logout" size={18} />
                    </button>
                  </div>
                ))}
                <button
                  className={`button ${p === "instagram" ? "primary" : "dark"} full`}
                  onClick={() => setConnect(p)}
                >
                  <Icon name="plus" size={18} />
                  {list.length
                    ? "Connect another account"
                    : `Connect ${p === "instagram" ? "Instagram" : "Facebook"}`}
                  <Icon name="external" size={17} />
                </button>
                <small className="channel-secure">
                  <Icon name="shield" size={14} />
                  Secure connection powered by Meta
                </small>
              </div>
            </section>
          );
        })}
      </div>
      <div className="connection-explainer">
        <div>
          <span className="tiny-label">THREE STEPS. ONE GOOD CONNECTION.</span>
          <h2>Less setup. More social.</h2>
          <p>
            Your accounts connect directly through Meta’s official authorization
            flow.
          </p>
        </div>
        <div className="connection-steps">
          {[
            {
              icon: "shield" as const,
              title: "Authorize with Meta",
              text: "Sign in to Facebook and choose which Pages this app can access.",
            },
            {
              icon: "click" as const,
              title: "Pick your account",
              text: "Choose a Facebook Page or its linked professional Instagram account.",
            },
            {
              icon: "automation" as const,
              title: "Let your comments work",
              text: "Choose your trigger, write your messages, and switch your automation on.",
            },
          ].map((s, i) => (
            <div key={s.title}>
              <span>{i + 1}</span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      {!setup.configured && (
        <div className="setup-banner">
          <Icon name="info" size={23} />
          <div>
            <strong>A quick setup before your first connection</strong>
            <p>
              Add your Meta app credentials to enable secure account
              connections.
            </p>
          </div>
          <button
            className="button secondary small"
            onClick={() => setConfig(true)}
          >
            View setup
            <Icon name="arrow" size={16} />
          </button>
        </div>
      )}
      {error && (
        <div className="error-inline" role="alert">
          {error}
        </div>
      )}
      {connect && (
        <ConnectionDialog
          platform={connect}
          setup={setup}
          onClose={() => {
            setConnect(null);
            setError("");
          }}
        />
      )}
      {config && <SetupDialog setup={setup} onClose={() => setConfig(false)} />}
      {pages && (
        <Modal
          title="Choose your account."
          subtitle="These are the accounts you authorized through Meta."
          onClose={() => {
            setPages(null);
            history.replaceState(null, "", "/?view=channels");
          }}
        >
          <div className="page-options">
            {pages.pages.map((p) => (
              <button
                className={`page-option ${selected === p.id ? "chosen" : ""}`}
                key={p.id}
                onClick={() => setSelected(p.id)}
              >
                <PlatformIcon platform={pages.platform} size={25} />
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {pages.platform === "instagram"
                      ? `@${p.instagram?.username || p.instagram?.id}`
                      : "Facebook Page"}
                  </small>
                </div>
                <span className="radio-dot" />
              </button>
            ))}
          </div>
          {error && (
            <p role="alert" className="error-inline">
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
                history.replaceState(null, "", "/?view=channels");
                notify("Account connected. Let’s start a conversation!");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Connecting…" : "Connect selected account"}
            <Icon name="arrow" size={18} />
          </button>
        </Modal>
      )}
      {disconnect && (
        <Modal
          title="Disconnect this account?"
          subtitle={`Automations connected to ${disconnect.name} will be paused and pending sends cancelled.`}
          onClose={() => setDisconnect(null)}
        >
          <p className="modal-description">
            This removes the token stored in this app. You can also revoke the
            app in Facebook’s Business Integrations settings.
          </p>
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
              Keep connected
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api(
                    `/api/channels?id=${encodeURIComponent(disconnect.id)}`,
                    { method: "DELETE" },
                  );
                  await refresh();
                  setDisconnect(null);
                  notify(
                    "Account disconnected. Associated automations are paused.",
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Disconnect account
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
