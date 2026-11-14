"use client";
import PageHeading from "./page-heading";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { accountProfile } from "@/lib/account-profile";
import type { AccountCatalog, AccountChannel } from "@/lib/account-types";
import type { Platform } from "@/lib/types";
import { Icon } from "./icons";
import ChannelAvatar from "./channel-avatar";
import ProfileMenu from "./profile-menu";
import AppHeader from "./app-header";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import { useApi, useCachedQuery } from "./data-cache";
import InstagramConnection from "./instagram-connection";
import FacebookConnection from "./facebook-connection";

type AccountManagerProps = {
  creating: boolean;
  configured: boolean;
  instagramUnifiedConfigured?: boolean;
};

export default function AccountManager(props: AccountManagerProps) {
  const q = useSearchParams();
  if (
    props.creating &&
    q.get("platform") === "instagram" &&
    q.get("method") === "facebook"
  )
    return (
      <FacebookConnection configured={props.configured} platform="instagram" />
    );
  if (props.creating && q.get("platform") === "facebook")
    return <FacebookConnection configured={props.configured} />;
  if (props.creating && q.get("platform") === "instagram")
    return (
      <InstagramConnection
        configured={props.configured}
        unifiedConfigured={!!props.instagramUnifiedConfigured}
      />
    );
  return <AccountCatalogManager {...props} />;
}

function AccountCatalogManager({
  creating,
  configured,
  instagramUnifiedConfigured = false,
}: AccountManagerProps) {
  const api = useApi();
  const { user } = useUser(),
    q = useSearchParams();
  const platform: Platform | null =
    q.get("platform") === "instagram"
      ? "instagram"
      : q.get("platform") === "facebook"
        ? "facebook"
        : null;
  const [search, setSearch] = useState(""),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const catalogQuery = useCachedQuery<AccountCatalog>(
    "/api/account/channels",
    LIVE_REFRESH_MS,
  );
  const catalog = catalogQuery.data ?? {
    items: [],
    workspaces: [],
    active: null,
  };
  const rows = catalog.items.filter(
    (item) =>
      (creating ? platform === item.platform : item.connected) &&
      (!creating || !q.get("reconnect") || item.id === q.get("reconnect")) &&
      `${item.name} ${item.username}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  async function open(item: AccountChannel) {
    if (creating && q.get("reconnect")) {
      window.location.assign(authorization);
      return;
    }
    setBusy(item.id);
    setError("");
    try {
      if (!creating && item.connected && item.workspace)
        await api("/api/workspaces", {
          method: "POST",
          body: JSON.stringify({ action: "switch", id: item.workspace.id }),
        });
      else if (item.assetId)
        await api("/api/account/channels", {
          method: "POST",
          body: JSON.stringify({ assetId: item.assetId }),
        });
      else throw new Error("Authorize this account with Meta first.");
      window.location.assign("/");
    } catch (err) {
      setError((err as Error).message);
      setBusy("");
    }
  }
  const authorization = `/api/meta/connect?account=1&platform=${platform || "instagram"}${q.get("reconnect") ? `&reconnect=${encodeURIComponent(q.get("reconnect")!)}` : ""}`;
  return (
    <div
      className={`account-shell ${creating && !platform ? "account-chooser-shell" : ""}`}
    >
      <AppHeader
        title="Accounts"
        className="account-header"
        brandHref="/account"
      >
        <div className="account-header-profile">
          <span>{accountProfile(user).name}</span>
          <ProfileMenu beforeLeave={() => true} onError={setError} />
        </div>
      </AppHeader>
      {(error || catalogQuery.error || q.get("error")) && (
        <div className="account-global-feedback">
          <p role="alert" className="error-inline">
            {error || catalogQuery.error?.message || q.get("error")}
          </p>
        </div>
      )}
      {creating && !platform ? (
        <main className="account-chooser">
          <div className="account-chooser-intro">
            <span className="account-chooser-art">
              <Icon name="channels" size={62} weight="bold" />
            </span>
            <h1>
              Where would you <br />
              like to start?
            </h1>
            <p>Choose a channel. Each account gets its own workspace.</p>
            <Link href="/account" className="text-button">
              <Icon name="back" size={17} />
              Back to accounts
            </Link>
          </div>
          <div className="channel-choices" aria-label="Choose a channel">
            {(["instagram", "facebook"] as const).map((p) => (
              <Link
                className="channel-choice"
                key={p}
                href={`/account/new?platform=${p}`}
              >
                <span className={`channel-choice-icon ${p}`}>
                  <Icon name={p} size={30} weight="fill" />
                </span>
                <span>
                  <h2>
                    {p === "instagram" ? "Instagram" : "Facebook Messenger"}
                  </h2>
                  <p>
                    {p === "instagram"
                      ? "Connect a professional account and manage your Instagram conversations."
                      : "Connect a Facebook Page and manage its comments and messages."}
                  </p>
                </span>
                <Icon name="right" size={19} />
              </Link>
            ))}
          </div>
        </main>
      ) : (
        <main className="account-content">
          <PageHeading>
            <div>
              {creating && (
                <Link className="back-link" href="/account/new">
                  <Icon name="back" size={16} />
                  Choose a channel
                </Link>
              )}
              <h1>
                {creating
                  ? `${q.get("reconnect") ? "Reconnect" : "Connect"} ${platform === "instagram" ? "Instagram" : "Facebook Messenger"}`
                  : "Manage Accounts"}
              </h1>
              <p>
                {creating
                  ? q.get("reconnect")
                    ? "Refresh access for this account. Your workspace, contacts and automations stay in place."
                    : "Connect an account to create its workspace. Its contacts and automations stay together."
                  : "Your connected accounts. Open a workspace to manage that channel."}
              </p>
            </div>
            {!creating && (
              <Link className="button primary" href="/account/new">
                <Icon name="plus" size={18} />
                New Account
              </Link>
            )}
          </PageHeading>
          {q.get("notice") && (
            <p role="status" className="info-note">
              {q.get("notice")}
            </p>
          )}
          {creating && (
            <div className="account-authorize">
              <div>
                <strong>
                  {q.get("reconnect")
                    ? "Refresh this workspace’s Meta access"
                    : rows.length
                      ? "Looking for another account?"
                      : "Find your accounts with Meta"}
                </strong>
                <p>
                  {q.get("reconnect")
                    ? "Approve access to this Page or Instagram account in Meta. We’ll update its connection and return you to the same workspace."
                    : platform === "instagram" && instagramUnifiedConfigured
                      ? "Log in with Instagram or Facebook, then share your professional Instagram accounts from your business portfolio. No linked Facebook Page is needed."
                      : platform === "facebook"
                        ? "Log in with Facebook and choose the Pages you want to connect."
                        : "Log in with Facebook to find the professional Instagram accounts linked to your Pages."}
                </p>
              </div>
              {configured ? (
                <a href={authorization} className="button secondary">
                  <Icon
                    name={platform === "instagram" ? "instagram" : "facebook"}
                    size={18}
                  />
                  {q.get("reconnect")
                    ? "Reconnect with Meta"
                    : rows.length
                      ? "Refresh Meta access"
                      : platform === "instagram" && instagramUnifiedConfigured
                        ? "Connect via Meta"
                        : "Continue with Facebook"}
                </a>
              ) : (
                <p role="status" className="error-inline">
                  Meta connection settings need to be completed by the service
                  operator.
                </p>
              )}
            </div>
          )}
          {creating &&
            platform === "instagram" &&
            instagramUnifiedConfigured &&
            configured && (
              <details className="account-connection-options">
                <summary>More connection options</summary>
                <p>
                  Already use a linked Facebook Page? You can connect through
                  that Page instead.
                </p>
                <a
                  href={`${authorization}&method=facebook`}
                  className="button secondary"
                >
                  <Icon name="facebook" size={18} />
                  Connect through Facebook Page
                </a>
              </details>
            )}
          <div className="account-list-toolbar">
            <label className="account-search">
              <Icon name="search" size={19} />
              <input
                aria-label="Search accounts"
                placeholder="Search accounts"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <span>
              {rows.length} account{rows.length === 1 ? "" : "s"}
            </span>
          </div>
          <div
            className="account-list"
            role="table"
            aria-label={creating ? "Available accounts" : "Connected accounts"}
          >
            <div className="account-list-head" role="row">
              <span role="columnheader">Name</span>
              <span role="columnheader">Channel</span>
              <span role="columnheader">Workspace</span>
              <span role="columnheader" className="account-action-heading">
                Action
              </span>
            </div>
            {rows.map((item) => (
              <div className="account-list-row" role="row" key={item.id}>
                <div className="account-name-cell" role="cell">
                  <ChannelAvatar
                    name={item.name}
                    platform={item.platform}
                    pictureUrl={item.pictureUrl}
                  />
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.platform === "instagram"
                        ? item.username
                          ? `@${item.username}`
                          : "Instagram account"
                        : "Facebook Page"}
                    </small>
                  </span>
                </div>
                <span className="account-platform-cell" role="cell">
                  {item.platform === "instagram"
                    ? "Instagram"
                    : "Facebook Messenger"}
                </span>
                <span className="account-workspace-cell" role="cell">
                  {item.connected
                    ? item.workspace?.name
                    : item.workspace
                      ? "Reconnect to saved workspace"
                      : "New workspace"}
                </span>
                <div role="cell" className="account-row-action">
                  <button
                    className={`button ${item.connected ? "secondary" : "primary"} small`}
                    disabled={
                      !!busy ||
                      (creating && !item.assetId && !q.get("reconnect"))
                    }
                    onClick={() => open(item)}
                    aria-label={`${item.connected ? (creating ? "Reconnect" : "Open workspace for") : "Connect"} ${item.name} on ${item.platform === "instagram" ? "Instagram" : "Facebook"}`}
                  >
                    {busy === item.id
                      ? item.connected && !creating
                        ? "Opening…"
                        : "Connecting…"
                      : item.connected
                        ? creating
                          ? "Reconnect"
                          : "Open workspace"
                        : "Connect"}
                    {!busy && <Icon name="arrow" size={16} />}
                  </button>
                </div>
              </div>
            ))}
            {!rows.length && (
              <div className="account-empty">
                <Icon name={creating ? platform! : "channels"} size={34} />
                <h2>
                  {search
                    ? "No accounts found"
                    : creating
                      ? "Your accounts will appear here"
                      : "No connected accounts yet"}
                </h2>
                <p>
                  {search
                    ? "Try another name."
                    : creating
                      ? "Continue with Meta to choose an account you can manage."
                      : "Add your first account to create its workspace."}
                </p>
                {!creating && !search && (
                  <Link className="button primary" href="/account/new">
                    <Icon name="plus" size={17} />
                    New Account
                  </Link>
                )}
              </div>
            )}
          </div>
          {!creating && catalog.workspaces.length > 0 && (
            <details className="previous-workspaces">
              <summary>Previous workspaces without a connected channel</summary>
              <p>Your saved work is still available.</p>
              {catalog.workspaces.map((w) => (
                <button
                  key={w.id}
                  className="text-button"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy(w.id);
                    try {
                      await api("/api/workspaces", {
                        method: "POST",
                        body: JSON.stringify({ action: "switch", id: w.id }),
                      });
                      window.location.assign("/");
                    } catch (err) {
                      setError((err as Error).message);
                      setBusy("");
                    }
                  }}
                >
                  {w.name}
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </details>
          )}
          <footer className="account-footer">
            <span>
              <Icon name="shield" size={16} />
              Each workspace manages one Facebook Page or Instagram account.
            </span>
            <Link href="/onboarding?legacy=1" className="text-button">
              Link a previous workspace
            </Link>
          </footer>
        </main>
      )}
    </div>
  );
}
