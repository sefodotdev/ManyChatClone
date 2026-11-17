"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppBrand } from "./app-header";
import { Icon } from "./icons";

export default function InstagramConnection({
  configured,
  unifiedConfigured,
}: {
  configured: boolean;
  unifiedConfigured: boolean;
}) {
  const q = useSearchParams();
  const reconnect = q.get("reconnect");
  const authorization = `/api/meta/connect?account=1&platform=instagram${reconnect ? `&reconnect=${encodeURIComponent(reconnect)}` : ""}`;
  const error = q.get("error");
  return (
    <main className="instagram-connect">
      <section
        className="instagram-connect-intro"
        aria-labelledby="instagram-connect-title"
      >
        <AppBrand href="/account" className="instagram-connect-brand" />
        <div className="instagram-connect-identity">
          <div className="instagram-connect-art" aria-hidden="true">
            <span className="instagram-connect-art-accent" />
            <span className="instagram-connect-art-camera">
              <Icon name="instagram" size={108} weight="bold" />
            </span>
          </div>
          <h1 id="instagram-connect-title">
            {reconnect ? "Reconnect Instagram" : "Connect Instagram"}
          </h1>
          <p>Use your Instagram account to connect to Comment Studio.</p>
        </div>
        <Link href="/account/new" className="instagram-connect-back">
          <Icon name="back" size={18} />
          Choose Another Channel
        </Link>
      </section>
      <section
        className="instagram-connect-main"
        aria-labelledby="instagram-connect-steps"
      >
        <div className="instagram-connect-actions">
          <h2 id="instagram-connect-steps">A few steps in</h2>
          <p>
            We’ll take you to Meta to connect. Set your permissions and your
            Instagram account will be linked to Comment Studio.
          </p>
          {reconnect && (
            <p className="instagram-connect-context">
              Your workspace, contacts and automations stay in place.
            </p>
          )}
          {(error || q.get("setup")) && (
            <p className="instagram-connect-feedback" role="alert">
              {error ||
                "Connection settings need to be completed. Please try again once setup is ready."}
            </p>
          )}
          {q.get("notice") && (
            <p className="instagram-connect-context" role="status">
              {q.get("notice")}
            </p>
          )}
          {configured && unifiedConfigured ? (
            <a
              className="button primary instagram-connect-primary"
              href={`${authorization}&method=instagram_unified`}
            >
              {reconnect ? "Reconnect Via Meta" : "Connect Via Meta"}
            </a>
          ) : (
            <button
              className="button primary instagram-connect-primary"
              disabled
            >
              Connect Via Meta
            </button>
          )}
          {(!configured || !unifiedConfigured) && (
            <p className="instagram-connect-context" role="status">
              Instagram connection is temporarily unavailable. Please try again
              shortly.
            </p>
          )}
          <div className="instagram-connect-security">
            <Icon name="shield" size={30} />
            <div>
              <strong>Secure login with Meta</strong>
              <p>Your password stays with Instagram or Facebook.</p>
            </div>
          </div>
          <details className="instagram-connect-options">
            <summary>
              See More Options
              <Icon name="down" size={15} />
            </summary>
            <div className="instagram-connect-options-body">
              <button
                className="button secondary"
                disabled
                aria-describedby="instagram-login-help"
              >
                Connect Via Instagram
              </button>
              <p id="instagram-login-help">
                Direct Instagram login is unavailable for this app. Use Connect
                Via Meta and choose Continue with Instagram, or use Meta
                Business Suite for an account linked to a Facebook Page.
              </p>
              {configured ? (
                <a
                  className="button secondary"
                  href={`${authorization}&method=facebook`}
                >
                  Meta Business Suite
                </a>
              ) : (
                <button className="button secondary" disabled>
                  Meta Business Suite
                </button>
              )}
              <p>Connect an Instagram account linked to a Facebook Page.</p>
            </div>
          </details>
        </div>
      </section>
    </main>
  );
}
