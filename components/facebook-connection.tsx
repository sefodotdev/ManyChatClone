"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Platform } from "@/lib/types";
import type { AccountCatalog, AccountChannel } from "@/lib/account-types";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import { AppBrand } from "./app-header";
import ChannelAvatar from "./channel-avatar";
import { useApi, useCachedQuery } from "./data-cache";
import { Icon } from "./icons";

function MessengerArtwork() {
  return (
    <div className="facebook-connect-art" aria-hidden="true">
      <span className="facebook-connect-messenger">
        <Icon name="messenger" size={146} weight="fill" />
      </span>
      <svg viewBox="0 0 216 208" fill="none">
        <circle cx="31" cy="106" r="29" fill="#4235D9" />
        <circle cx="104" cy="166" r="39" fill="#4235D9" />
        <path d="M45 80h104v104H45z" fill="#F5F5F5" />
        <path
          d="M45 80a26 26 0 0 1 26 26H45zm52 0h26v26H97zm26 26h26v26h-26zM71 158h26v26H71zm52 0a26 26 0 0 1 20 26h-20z"
          fill="#C58B00"
        />
        <path
          d="M45 106h26v26H45zm52 0h26v26H97zm26-26h26v26h-26zM71 158a26 26 0 0 1 26-26v26zm26 0h26v26H97z"
          fill="#D5B4E1"
        />
        <path
          d="M45 80h104v104H45zM71 80v104m26-104v104m26-104v104M45 106h104M45 132h104M45 158h104"
          stroke="#343434"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

export function FacebookConnectionIntro({
  reconnect = false,
  platform = "facebook",
}: {
  reconnect?: boolean;
  platform?: Platform;
}) {
  return (
    <section
      className="facebook-connect-intro"
      aria-labelledby="facebook-connect-title"
    >
      <AppBrand href="/account" className="facebook-connect-brand" />
      <div className="facebook-connect-identity">
        {platform === "instagram" ? (
          <div className="instagram-connect-art" aria-hidden="true">
            <span className="instagram-connect-art-accent" />
            <span className="instagram-connect-art-camera">
              <Icon name="instagram" size={108} weight="bold" />
            </span>
          </div>
        ) : (
          <MessengerArtwork />
        )}
        <h1 id="facebook-connect-title">
          {reconnect ? "Reconnect" : "Connect"} <br />
          {platform === "instagram" ? "Instagram" : "Facebook Page"}
        </h1>
        <p>
          {platform === "instagram"
            ? "Choose an Instagram account to connect to Comment Studio."
            : reconnect
              ? "Refresh your Page’s access. Your workspace, contacts and automations stay in place."
              : "Follow the instructions to create your first Messenger automation."}
        </p>
      </div>
      <Link href="/account/new" className="facebook-connect-back">
        <Icon name="back" size={18} />
        Choose Another Channel
      </Link>
    </section>
  );
}

export function FacebookPageSkeleton({
  label = "Facebook Pages",
}: {
  label?: string;
}) {
  return (
    <div className="facebook-connect-skeleton" role="status">
      <span className="sr-only">Loading your {label}…</span>
      <div aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div className="facebook-connect-skeleton-row" key={row}>
            <span className="facebook-connect-skeleton-avatar" />
            <span className="facebook-connect-skeleton-name" />
            <span className="facebook-connect-skeleton-button" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function FacebookConnectionLoading({
  reconnect = false,
}: {
  reconnect?: boolean;
}) {
  return (
    <main className="facebook-connect">
      <FacebookConnectionIntro reconnect={reconnect} />
      <section
        className="facebook-connect-main is-loading"
        aria-label="Facebook Pages"
        aria-busy="true"
      >
        <div className="facebook-connect-pages">
          <FacebookPageSkeleton />
        </div>
      </section>
    </main>
  );
}

export default function FacebookConnection({
  configured,
  platform = "facebook",
}: {
  configured: boolean;
  platform?: Platform;
}) {
  const q = useSearchParams();
  const reconnect = q.get("reconnect");
  const instagram = platform === "instagram";
  const label = instagram ? "Instagram accounts" : "Facebook Pages";
  const provider = instagram ? "Instagram" : "Facebook";
  const authorization = `/api/meta/connect?account=1&platform=${platform}${instagram ? "&method=facebook" : ""}${reconnect ? `&reconnect=${encodeURIComponent(reconnect)}` : ""}`;
  const api = useApi();
  const catalogQuery = useCachedQuery<AccountCatalog>(
    "/api/account/channels",
    LIVE_REFRESH_MS,
  );
  const pages = (catalogQuery.data?.items ?? []).filter(
    (item) =>
      item.platform === platform && (!reconnect || item.id === reconnect),
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const loading = catalogQuery.isLoading || refreshing;
  const feedback = error || catalogQuery.error?.message || q.get("error");

  async function refreshList() {
    if (refreshPending.current || busy || catalogQuery.isLoading) return;
    refreshPending.current = true;
    setRefreshing(true);
    setError("");
    try {
      await catalogQuery.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      refreshPending.current = false;
      setRefreshing(false);
    }
  }

  async function connect(page: AccountChannel) {
    if (busy) return;
    setBusy(page.id);
    setError("");
    try {
      if (page.connected && page.workspace)
        await api("/api/workspaces", {
          method: "POST",
          body: JSON.stringify({ action: "switch", id: page.workspace.id }),
        });
      else if (page.assetId)
        await api("/api/account/channels", {
          method: "POST",
          body: JSON.stringify({ assetId: page.assetId }),
        });
      else throw new Error("Update Meta permissions to connect this account.");
      window.location.assign("/");
    } catch (err) {
      setError((err as Error).message);
      setBusy("");
    }
  }

  return (
    <main className="facebook-connect">
      <FacebookConnectionIntro reconnect={!!reconnect} platform={platform} />
      <section
        className={`facebook-connect-main${loading ? " is-loading" : ""}`}
        aria-labelledby="facebook-pages-heading"
      >
        <div className="facebook-connect-heading">
          <h2 id="facebook-pages-heading">
            {loading
              ? `Finding your ${label}…`
              : reconnect
                ? `Reconnect your ${instagram ? "Instagram account" : "Facebook Page"}.`
                : pages.length
                  ? `We found ${pages.length} ${instagram ? "Instagram account" : "Facebook Page"}${pages.length === 1 ? "" : "s"} ${instagram ? "available through Meta Business Suite" : "managed by you"}.`
                  : `Connect your ${instagram ? "Instagram account" : "Facebook Page"}.`}
          </h2>
          {feedback && (
            <p role="alert" className="facebook-connect-error">
              {feedback}
            </p>
          )}
          {q.get("notice") && (
            <p role="status" className="facebook-connect-notice">
              {q.get("notice")}
            </p>
          )}
          {(!configured || q.get("setup")) && (
            <p role="status" className="facebook-connect-error">
              Meta connection settings need to be completed. Please try again
              once setup is ready.
            </p>
          )}
        </div>
        <div
          className="facebook-connect-pages"
          role="region"
          aria-label={label}
          tabIndex={0}
          aria-busy={loading || !!busy}
        >
          {loading ? (
            <FacebookPageSkeleton label={label} />
          ) : pages.length > 0 ? (
            <ul>
              {pages.map((page) => {
                const needsAccess = !page.assetId && !page.connected;
                const reauthorize = !!reconnect || !!page.reconnect;
                const unavailable =
                  needsAccess ||
                  (!configured && (reauthorize || !page.connected));
                const action = reauthorize
                  ? "Reconnect"
                  : page.connected
                    ? "Open workspace"
                    : "Connect";
                return (
                  <li className="facebook-connect-page" key={page.id}>
                    <ChannelAvatar
                      name={page.name}
                      platform={platform}
                      pictureUrl={page.pictureUrl}
                    />
                    <span className="facebook-connect-page-name">
                      {page.name}
                    </span>
                    {reauthorize && configured ? (
                      <a
                        href={`/api/meta/connect?account=1&platform=${platform}${instagram ? "&method=facebook" : ""}&reconnect=${encodeURIComponent(page.id)}`}
                        className="button primary facebook-connect-page-action"
                        aria-label={`Reconnect ${page.name} on ${provider}`}
                      >
                        Reconnect
                      </a>
                    ) : (
                      <button
                        className="button primary facebook-connect-page-action"
                        disabled={!!busy || unavailable}
                        onClick={() => connect(page)}
                        aria-label={`${action} ${page.name} on ${provider}`}
                        aria-describedby={
                          unavailable
                            ? `page-help-${page.accountId}`
                            : undefined
                        }
                      >
                        {busy === page.id
                          ? page.connected
                            ? "Opening…"
                            : "Connecting…"
                          : action}
                        {unavailable && <Icon name="help" size={21} />}
                      </button>
                    )}
                    {unavailable && (
                      <span
                        className="sr-only"
                        id={`page-help-${page.accountId}`}
                      >
                        {configured
                          ? "Update Meta permissions to manage this account."
                          : "Meta connection is being configured."}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="facebook-connect-empty">
              <Icon name={platform} size={36} weight="fill" />
              <h3>
                {catalogQuery.isLoading
                  ? `Loading your ${label}…`
                  : instagram
                    ? "Choose your Instagram account with Meta"
                    : "Choose your Page with Facebook"}
              </h3>
              <p>
                {instagram
                  ? "Log in with Facebook and share the Pages linked to the Instagram accounts you want to connect."
                  : "Log in with Facebook and choose the Pages you want to connect."}
              </p>
              {configured && !catalogQuery.isLoading && (
                <a href={authorization} className="button primary">
                  {reconnect
                    ? "Reconnect with Facebook"
                    : "Continue with Facebook"}
                </a>
              )}
            </div>
          )}
        </div>
        <footer className="facebook-connect-footer">
          <details className="facebook-connect-help">
            <summary>
              {instagram
                ? "I can’t see the Instagram account I want"
                : "I can’t see the Page I want"}
            </summary>
            <div className="facebook-connect-help-body">
              <p>
                {instagram
                  ? "Use the Facebook profile that manages the linked Page. Update Meta permissions, select the Page and Instagram account, and allow the requested access."
                  : "Make sure you’re logged into the Facebook account that manages your Page. Update Meta permissions, select the missing Page and allow the requested access."}
              </p>
              {configured && (
                <a href={authorization}>Update Meta permissions</a>
              )}
            </div>
          </details>
          {!instagram && (
            <a
              href="https://www.facebook.com/pages/creation/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Create new Page
            </a>
          )}
          <button
            type="button"
            onClick={refreshList}
            disabled={loading || !!busy}
          >
            {instagram ? "Refresh account list" : "Refresh Page list"}
          </button>
        </footer>
      </section>
    </main>
  );
}
