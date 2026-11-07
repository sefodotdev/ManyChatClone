"use client";
import { useState } from "react";
import type { Platform, Setup } from "@/lib/types";
import Modal from "./modal";
import { Icon } from "./icons";
export function ConnectionDialog({
  platform,
  setup,
  onClose,
}: {
  platform: Platform;
  setup: Setup;
  onClose: () => void;
}) {
  const [config, setConfig] = useState(false);
  if (config) return <SetupDialog setup={setup} onClose={onClose} />;
  return (
    <Modal
      title={`Connect your ${platform === "instagram" ? "Instagram" : "Facebook"}.`}
      subtitle="Your audience is just a few clicks away."
      onClose={onClose}
    >
      <div className={`connect-platform-hero ${platform}`}>
        <Icon name={platform} size={48} />
        <Icon name="link" size={24} />
        <span className="connection-app-icon">
          <Icon name="automation" size={32} weight="fill" />
        </span>
      </div>
      <div className="help-steps compact-steps">
        <div>
          <span>1</span>
          <div>
            <h3>Continue to Facebook</h3>
            <p>
              Meta handles your sign-in securely. This app never sees your
              Facebook password.
            </p>
          </div>
        </div>
        <div>
          <span>2</span>
          <div>
            <h3>Allow access to your Pages</h3>
            <p>
              {platform === "instagram"
                ? "Your Instagram account must be a professional account linked to a Facebook Page you manage."
                : "You need a Facebook Page you manage, with permission to send messages and manage comments."}
            </p>
          </div>
        </div>
        <div>
          <span>3</span>
          <div>
            <h3>Choose an account to connect</h3>
            <p>
              You’ll return here to select your account and finish the
              connection.
            </p>
          </div>
        </div>
      </div>
      {setup.configured ? (
        <a
          className="button meta-button full"
          href={`/api/meta/connect?platform=${platform}`}
        >
          <Icon name="facebook" size={21} weight="fill" />
          Continue with Facebook
          <Icon name="external" size={18} />
        </a>
      ) : (
        <>
          <div className="info-note">
            <Icon name="info" size={20} />
            <p>
              Meta app setup is still needed. Add your app credentials first to
              start the real authorization flow.
            </p>
          </div>
          <button className="button dark full" onClick={() => setConfig(true)}>
            View connection setup
            <Icon name="arrow" size={18} />
          </button>
        </>
      )}
      <div className="modal-note">
        <Icon name="shield" size={17} />
        You stay in control. Disconnect at any time.
      </div>
    </Modal>
  );
}
export function SetupDialog({
  setup,
  onClose,
}: {
  setup: Setup;
  onClose: () => void;
}) {
  return (
    <Modal
      title="A little setup. Then you’re social."
      subtitle="Connect this app to your own Meta developer app."
      wide
      onClose={onClose}
    >
      <div className="setup-details">
        <ol>
          <li>
            <strong>Create a Meta developer app</strong>
            <p>
              Enable Facebook Login for Business, Instagram API with Facebook
              Login, and Messenger for the channels you want.
            </p>
          </li>
          <li>
            <strong>Set the callback and webhook</strong>
            <p>Use a public HTTPS address for Meta.</p>
            <label>
              OAuth redirect URI<code>{setup.appUrl}/api/meta/callback</code>
            </label>
            <label>
              Webhook callback URL<code>{setup.appUrl}/api/meta/webhook</code>
            </label>
          </li>
          <li>
            <strong>Set your server environment</strong>
            <p>
              Copy .env.example to .env.local, fill in your credentials and
              security settings, and restart. README.md has the complete
              permission and webhook checklist.
            </p>
            {setup.missing.length > 0 && (
              <div className="config-list">
                {setup.missing.map((m) => (
                  <code key={m}>{m}</code>
                ))}
              </div>
            )}
          </li>
          <li>
            <strong>Subscribe and approve permissions</strong>
            <p>
              Subscribe the Instagram object to comments and the Page object to
              feed. Instagram comment webhooks require Advanced Access and a
              Live app. Complete Meta’s review and business verification for
              production access.
            </p>
          </li>
        </ol>
        <a
          className="text-button"
          href="https://developers.facebook.com/apps/"
          target="_blank"
          rel="noreferrer"
        >
          Open Meta for Developers
          <Icon name="external" size={17} />
        </a>
      </div>
    </Modal>
  );
}
