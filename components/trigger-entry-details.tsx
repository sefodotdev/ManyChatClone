"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Channel } from "@/lib/types";
import {
  entryTriggerSchema,
  referralUrl,
  type EntryTrigger,
} from "@/lib/triggers";
import { qrCodeImage, qrLogo } from "@/lib/qr-code";
import { Icon } from "./icons";

export function ReferralDetails({
  trigger: t,
  channel,
  onChange,
}: {
  trigger: EntryTrigger;
  channel?: Channel;
  onChange: (next: EntryTrigger) => void;
}) {
  const link = referralUrl(t, channel),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setCopied(false);
    setError("");
  }, [link]);
  return (
    <div className="trigger-reference-form">
      <label className="field-label">
        Your {t.type.startsWith("facebook") ? "Messenger" : "Instagram"} Ref URL
      </label>
      {link ? (
        <div className="trigger-url-card">
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            aria-label="Open referral link"
          >
            {link} <Icon name="external" size={16} />
          </a>
          <input
            className="sr-only"
            aria-label="Referral link"
            readOnly
            value={link}
            tabIndex={-1}
          />
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setError("");
              } catch {
                setError(
                  "Copy is unavailable. Select the URL above to copy it.",
                );
              }
            }}
          >
            {copied ? "Copied" : "Copy URL to Clipboard"}
          </button>
        </div>
      ) : (
        <p className="error-inline">
          Reconnect the account to generate its link. Instagram requires the
          account username.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <label className="field-label">
        Custom Ref parameter
        <input
          value={t.customRef || ""}
          aria-label="Custom Ref parameter"
          maxLength={150}
          onChange={(e) => onChange({ ...t, customRef: e.target.value })}
        />
        <small>
          Leave blank to use this trigger’s generated Ref. Changing it replaces
          the link.
        </small>
      </label>
      <label className="field-label">
        Save Payload to a Custom User Field
        <input
          value={t.payloadField || ""}
          aria-label="Save Payload to a Custom User Field"
          maxLength={60}
          placeholder="Choose or enter a field key"
          onChange={(e) => onChange({ ...t, payloadField: e.target.value })}
        />
        <small>
          Optional. Saves the Ref parameter confirmed by Meta. Use a lowercase
          field key, such as referral_source.
        </small>
      </label>
      <p className="field-hint">
        The automation starts after Meta confirms the referral. New contacts may
        first need to tap Get Started or send a message.
      </p>
    </div>
  );
}

export function QrDetails({
  trigger: t,
  channel,
  onChange,
}: {
  trigger: EntryTrigger;
  channel?: Channel;
  onChange: (next: EntryTrigger) => void;
}) {
  const options =
    t.qr || entryTriggerSchema.parse({ id: t.id, type: t.type }).qr;
  const serialized = JSON.stringify(options),
    link = referralUrl(t, channel),
    uploadId = useId();
  const latest = useRef(t);
  latest.current = t;
  const [sizeInput, setSizeInput] = useState(String(options.size));
  useEffect(() => setSizeInput(String(options.size)), [options.size]);
  const [png, setPng] = useState(""),
    [error, setError] = useState(""),
    [uploadError, setUploadError] = useState(""),
    [uploading, setUploading] = useState(false);
  const set = (patch: Partial<EntryTrigger["qr"]>) =>
    onChange({
      ...latest.current,
      qr: { ...options, ...latest.current.qr, ...patch },
    });
  useEffect(() => {
    let active = true;
    setPng("");
    setError("");
    if (link)
      void qrCodeImage(link, JSON.parse(serialized))
        .then((result) => {
          if (active) setPng(result);
        })
        .catch(() => {
          if (active)
            setError(
              "Could not generate this QR code. Check the image and settings.",
            );
        });
    return () => {
      active = false;
    };
  }, [link, serialized]);
  return (
    <div className="trigger-reference-form trigger-qr-settings">
      <div className="trigger-setting-tab">QR Code</div>
      <label className="field-label">
        Image size (100–2000px)
        <input
          type="number"
          min={100}
          max={2000}
          step={1}
          value={sizeInput}
          onChange={(e) => {
            const size = e.currentTarget.valueAsNumber;
            setSizeInput(e.target.value);
            if (Number.isInteger(size) && size >= 100 && size <= 2000)
              set({ size });
          }}
          onBlur={() => {
            const size = Math.max(
              100,
              Math.min(2000, Math.round(Number(sizeInput) || options.size)),
            );
            setSizeInput(String(size));
            set({ size });
          }}
        />
      </label>
      <div className="field-label">
        <label htmlFor={uploadId}>Logo</label>
        <label className="trigger-logo-upload" htmlFor={uploadId}>
          {options.logo ? (
            <img src={options.logo} alt="QR logo" width={64} height={64} />
          ) : (
            <Icon name="image" size={36} />
          )}
          <span>
            {uploading
              ? "Reading logo…"
              : options.logo
                ? "Replace logo"
                : "Upload logo"}
          </span>
        </label>
        <input
          id={uploadId}
          type="file"
          className="trigger-logo-input sr-only"
          accept="image/png,image/jpeg,image/webp"
          disabled={uploading}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setUploadError("");
            setUploading(true);
            try {
              const logo = await qrLogo(file);
              set({ logo });
            } catch (err) {
              setUploadError((err as Error).message);
            } finally {
              setUploading(false);
            }
          }}
        />
        {options.logo && (
          <button
            type="button"
            className="text-button"
            onClick={() => set({ logo: "" })}
          >
            Remove logo
          </button>
        )}
        {uploadError && (
          <p role="alert" className="error-inline">
            {uploadError}
          </p>
        )}
      </div>
      <label className="trigger-switch-row">
        <input
          type="checkbox"
          role="switch"
          checked={options.removeBackground}
          onChange={(e) => set({ removeBackground: e.target.checked })}
        />
        <span>Remove Background Behind Logo</span>
      </label>
      <div className="field-label">Colors</div>
      <div className="trigger-color-row">
        <label>
          <input
            type="color"
            value={options.background}
            onChange={(e) => set({ background: e.target.value })}
          />
          <span>Background Color</span>
        </label>
        <label>
          <input
            type="color"
            value={options.foreground}
            onChange={(e) => set({ foreground: e.target.value })}
          />
          <span>Foreground Color</span>
        </label>
      </div>
      <div className="trigger-qr" aria-busy={!!link && !png && !error}>
        {png && (
          <>
            <img
              src={png}
              alt="QR code for this Messenger referral link"
              width={options.size}
              height={options.size}
            />
            <a
              className="button primary full"
              download="messenger-trigger.png"
              href={png}
            >
              Download Code Image
            </a>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {!link && (
          <p className="error-inline">
            Reconnect the Page to generate its QR code.
          </p>
        )}
      </div>
      <div className="trigger-activation">
        <span>
          {t.enabled ? "Enabled in this draft" : "Inactive in this draft"}
        </span>
        <button
          type="button"
          className="button primary"
          onClick={() => onChange({ ...t, enabled: !t.enabled })}
        >
          {t.enabled ? "Deactivate" : "Activate"}
        </button>
      </div>
      <p className="field-hint">
        Publish the automation to apply activation changes. Test the downloaded
        code before printing.
      </p>
    </div>
  );
}

export function AdDetails({
  trigger: t,
  onChange,
}: {
  trigger: EntryTrigger;
  onChange: (next: EntryTrigger) => void;
}) {
  const platform = t.type.startsWith("facebook") ? "Facebook" : "Instagram";
  return (
    <div className="trigger-reference-form trigger-ad-guide">
      <h3>Message will be sent to customers when they click on your ads</h3>
      <ol>
        <li>Save this trigger.</li>
        <li>
          Add the content customers will receive. Add a button or Quick Reply to
          the first message so they can continue the conversation.
        </li>
        <li>
          Set your automation live with Publish. Keep this Ads trigger enabled.
        </li>
        <li>
          Create a click-to-message ad in{" "}
          <a
            href="https://adsmanager.facebook.com/"
            target="_blank"
            rel="noreferrer"
          >
            Ads Manager
          </a>{" "}
          for this connected{" "}
          {platform === "Facebook" ? "Page and Messenger" : "Instagram account"}
          . Meta must deliver a messaging ad referral to start the automation.
        </li>
      </ol>
      <p className="field-hint">
        Use the optional Ad ID below to limit this trigger to one ad. This
        integration receives messaging ad referrals; it does not list
        automations as partner flows in Ads Manager.
      </p>
      <label className="field-label">
        Ad ID (optional)
        <input
          value={t.resourceId}
          maxLength={100}
          placeholder="Leave empty to match any messaging ad"
          onChange={(e) => onChange({ ...t, resourceId: e.target.value })}
        />
      </label>
      <a
        href="https://www.facebook.com/business/ads/click-to-message-ads"
        target="_blank"
        rel="noreferrer"
      >
        Learn more
      </a>
    </div>
  );
}
