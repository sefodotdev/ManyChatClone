"use client";
import { operation } from "@/lib/operation-client";
import type { WorkspaceReadiness } from "@/lib/readiness";
import type { Setup, WorkspaceSettings } from "@/lib/types";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "./data-cache";
import { Icon, type IconName } from "./icons";
import PageHeading from "./page-heading";
import { ReadinessSummary } from "./readiness";
export function SettingsNav({ tab }: { tab: string }) {
  return (
    <aside className="module-nav" aria-label="Settings navigation">
      <h2>Settings</h2>
      {[
        { id: "general", label: "General", icon: "settings" },
        { id: "channels", label: "Account", icon: "channels" },
        { id: "templates", label: "Installed templates", icon: "grid" },
        { id: "logs", label: "Logs", icon: "activity" },
        { id: "access", label: "Workspace access", icon: "shield" },
      ].map((x) => (
        <Link
          key={x.id}
          className={tab === x.id ? "selected" : ""}
          href={`/settings/${x.id}`}
        >
          <Icon name={x.icon as IconName} size={19} />
          {x.label}
        </Link>
      ))}
    </aside>
  );
}
export function GeneralSettings({
  settings,
  onSaved,
}: {
  settings: WorkspaceSettings;
  onSaved: (s: WorkspaceSettings) => void;
}) {
  const api = useApi();
  const [form, setForm] = useState(settings),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  return (
    <section className="module-content">
      <PageHeading>
        <div>
          <h1>General settings</h1>
          <p>Workspace identity and display preferences.</p>
        </div>
      </PageHeading>
      <form
        className="settings-form panel"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setSaved(false);
          try {
            const s = await api(operation("saveSettings", form));
            onSaved(s);
            setSaved(true);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field-label" htmlFor="workspace-name">
          Workspace name
        </label>
        <input
          id="workspace-name"
          required
          maxLength={100}
          value={form.name}
          onChange={(e) => {
            setForm({ ...form, name: e.target.value });
            setSaved(false);
          }}
        />
        <label className="field-label" htmlFor="timezone">
          Timezone
        </label>
        <input
          id="timezone"
          list="timezones"
          required
          value={form.timezone}
          onChange={(e) => {
            setForm({ ...form, timezone: e.target.value });
            setSaved(false);
          }}
        />
        <datalist id="timezones">
          {Intl.supportedValuesOf("timeZone").map((z) => (
            <option key={z} value={z} />
          ))}
          <option value="UTC" />
        </datalist>
        <p className="field-hint">
          Used for dates and times throughout your workspace. For example,
          Africa/Cairo or UTC.
        </p>
        <label className="check-field">
          <input
            type="checkbox"
            checked={form.collapsedNav}
            onChange={(e) => {
              setForm({ ...form, collapsedNav: e.target.checked });
              setSaved(false);
            }}
          />
          Start with compact navigation
        </label>
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="success-note" role="status">
            Workspace settings saved.
          </p>
        )}
        <div className="modal-buttons">
          <button className="button primary" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </button>
        </div>
      </form>
    </section>
  );
}
export function WorkspaceAccess({
  setup,
  readiness,
}: {
  setup: Setup;
  readiness?: WorkspaceReadiness;
}) {
  return (
    <section className="module-content">
      <PageHeading>
        <div>
          <h1>Workspace access</h1>
          <p>This workspace's access and delivery status.</p>
        </div>
      </PageHeading>
      <ReadinessSummary readiness={readiness} />
      <div className="panel">
        <dl className="detail-grid">
          <dt>Workspace</dt>
          <dd>{setup.workspaceName}</dd>
          <dt>Workspace identifier</dt>
          <dd>{setup.workspaceSlug}</dd>
          <dt>Sign-in method</dt>
          <dd>
            {setup.authProvider === "clerk" ? (
              <>Email or Facebook</>
            ) : (
              <>Workspace password</>
            )}
          </dd>
        </dl>
      </div>
    </section>
  );
}
