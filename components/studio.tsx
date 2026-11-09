"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type {
  Automation,
  DashboardData,
  Platform,
  Channel,
  WorkspaceSettings,
} from "@/lib/types";
import { Icon, type IconName } from "./icons";
import Modal from "./modal";
import Editor from "./editor";
import Channels from "./channels";
import Home from "./home";
import Library from "./library";
import Contacts from "./contacts";
import Operations from "./operations";
import InstalledTemplates from "./installed-templates";
import WorkspaceSwitcher from "./workspace-switcher";
import { SettingsNav, GeneralSettings, WorkspaceAccess } from "./settings";
import { api } from "./shared";
import AccountSignOut from "./account-sign-out";
import WorkspaceLogin from "./workspace-login";
import { ConnectionDialog } from "./connection-dialog";
import { recipeDraft } from "@/lib/templates";
import type { DraftHistory } from "@/lib/draft-history";
const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/contacts", label: "Contacts", icon: "users" },
  { href: "/automation", label: "Automation", icon: "automation" },
  { href: "/activity", label: "Delivery activity", icon: "activity" },
  { href: "/settings/general", label: "Settings", icon: "settings" },
];
export default function Studio({
  initial,
  initialSettings,
  initialContactCount,
}: {
  initial: DashboardData;
  initialSettings: WorkspaceSettings;
  initialContactCount: number | null;
}) {
  const pathname = usePathname(),
    router = useRouter(),
    q = useSearchParams();
  const [data, setData] = useState(initial),
    [settings, setSettings] = useState(initialSettings),
    [contactCount, setContactCount] = useState(initialContactCount),
    [collapsed, setCollapsed] = useState(initialSettings.collapsedNav),
    [mobile, setMobile] = useState(false),
    [connect, setConnect] = useState<Platform | null>(null),
    [help, setHelp] = useState(false),
    [switcher, setSwitcher] = useState(false),
    [toast, setToast] = useState(""),
    [error, setError] = useState("");
  const dirty = useRef(false),
    newlySavedFlow = useRef<string | null>(null),
    currentHistory = useRef<DraftHistory | null>(null),
    savedHistory = useRef<DraftHistory | null>(null),
    route = pathname.split("/").filter(Boolean),
    module = route[0] || "home",
    flowId = module === "automation" ? route[1] : undefined,
    settingsTab = module === "settings" ? route[1] || "general" : "",
    onboarding = route[2] === "connect" ? (route[3] as Platform) : undefined;
  useEffect(() => {
    try {
      const stored = localStorage.getItem(
        `comment-studio:${data.setup.workspaceSlug}:collapsed`,
      );
      if (stored === "true" || stored === "false")
        setCollapsed(stored === "true");
    } catch {}
  }, [data.setup.workspaceSlug]);
  const markDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const rememberHistory = useCallback((history: DraftHistory) => {
    currentHistory.current = history;
  }, []);
  const notify = useCallback((message: string) => setToast(message), []);
  const refresh = useCallback(async () => {
    const [automations, channels, activity, stats, readiness] =
      await Promise.all([
        api<Automation[]>("/api/automations"),
        api<Channel[]>("/api/channels"),
        api<DashboardData["activity"]>("/api/activity"),
        api<DashboardData["stats"]>("/api/stats"),
        api<DashboardData["readiness"]>("/api/readiness"),
      ]);
    setData((d) => ({
      ...d,
      automations,
      channels,
      activity,
      stats,
      readiness,
    }));
    const contacts = await api<{ total: number }>("/api/contacts");
    setContactCount(contacts.total);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!data.setup.authenticated) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible")
        refresh()
          .then(() =>
            setError((e) =>
              e.startsWith("Workspace refresh failed.") ? "" : e,
            ),
          )
          .catch(() =>
            setError(
              "Workspace refresh failed. Your saved data is retained. Refresh the page or sign in again.",
            ),
          );
    }, 15000);
    return () => clearInterval(interval);
  }, [data.setup.authenticated, refresh]);
  useEffect(() => {
    setMobile(false);
  }, [pathname]);
  // Confirm in-app link navigation while preserving native Link and history behavior.
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const target = event.target as Element;
      const link = target.closest?.("a");
      if (
        dirty.current &&
        link?.href &&
        new URL(link.href).origin === location.origin &&
        new URL(link.href).pathname !== location.pathname &&
        !window.confirm("Leave the editor and discard unsaved changes?")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  function go(href: string) {
    if (
      dirty.current &&
      !window.confirm("Leave the editor and discard unsaved changes?")
    )
      return;
    dirty.current = false;
    router.push(href);
  }
  async function save(
    a: Partial<Automation>,
    intent: string,
    revisionId?: string,
  ) {
    const result = await api<Automation>("/api/automations", {
      method: "POST",
      body: JSON.stringify({ ...a, intent, revisionId }),
    });
    setData((d) => ({
      ...d,
      automations: [result, ...d.automations.filter((x) => x.id !== result.id)],
    }));
    if (flowId === "new") {
      newlySavedFlow.current = result.id;
      savedHistory.current = currentHistory.current
        ? { ...currentHistory.current, present: result }
        : null;
      dirty.current = false;
      router.replace(`/automation/${result.id}`);
    }
    notify(
      intent === "publish"
        ? "Published revision is live."
        : intent === "pause"
          ? "Automation paused."
          : intent === "revision"
            ? "Revision restored as a draft."
            : "Saved.",
    );
    return result;
  }
  if (!data.setup.authenticated) return <WorkspaceLogin setup={data.setup} />;
  const draft =
    flowId && flowId !== "new"
      ? data.automations.find((a) => a.id === flowId && !a.deletedAt)
      : undefined;
  const template = recipeDraft(q.get("recipe"));
  const heading = flowId
    ? "Automation editor"
    : module === "home"
      ? "Home"
      : module === "contacts"
        ? "Contacts"
        : module === "automation"
          ? "Automation"
          : module === "settings"
            ? "Settings"
            : "Delivery activity";
  return (
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <aside
        className={`sidebar ${mobile ? "mobile-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <Link
          className="brand-button"
          href="/"
          aria-label="Comment Studio home"
        >
          <span className="studio-mark">
            <Icon name="comment" size={25} weight="fill" />
          </span>
          <strong>Comment Studio</strong>
        </Link>
        <button
          className="workspace-selector"
          onClick={() =>
            data.setup.authProvider === "clerk"
              ? setSwitcher(true)
              : go("/settings/access")
          }
          title={`Workspace: ${settings.name}`}
        >
          <span className="workspace-avatar">
            {settings.name[0]?.toUpperCase() || "W"}
          </span>
          <span>
            <strong>{settings.name}</strong>
            <small>Workspace account</small>
          </span>
        </button>
        <nav aria-label="Main navigation">
          {navigation.map((item) => {
            const selected =
              item.href === "/"
                ? module === "home"
                : item.href.split("/")[1] === module;
            return (
              <Link
                href={item.href}
                key={item.href}
                title={item.label}
                aria-label={item.label}
                aria-current={selected ? "page" : undefined}
                className={`nav-item ${selected ? "selected" : ""}`}
              >
                <Icon
                  name={item.icon}
                  size={23}
                  weight={selected ? "fill" : "regular"}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <button
            className="nav-item"
            title={collapsed ? "Expand navigation" : "Collapse navigation"}
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            onClick={() => {
              setCollapsed(!collapsed);
              try {
                localStorage.setItem(
                  `comment-studio:${data.setup.workspaceSlug}:collapsed`,
                  JSON.stringify(!collapsed),
                );
              } catch {}
            }}
          >
            <Icon name="list" />
            <span>
              {collapsed ? "Expand navigation" : "Collapse navigation"}
            </span>
          </button>
          <button
            className="nav-item"
            title="Help"
            aria-label="Help"
            onClick={() => setHelp(true)}
          >
            <Icon name="help" />
            <span>Help</span>
          </button>
          <AccountSignOut
            provider={data.setup.authProvider}
            slug={data.setup.workspaceSlug}
            beforeSignOut={() =>
              !dirty.current ||
              window.confirm("Sign out and discard unsaved changes?")
            }
            onError={setError}
          />
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Toggle navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(!mobile)}
            >
              <Icon name="list" />
            </button>
            <Link href="/">{settings.name}</Link>
            <Icon name="right" size={13} />
            <strong>{heading}</strong>
          </div>
          <div className="topbar-actions">
            <span className="edition-label">Development workspace</span>
            <Link
              href="/settings/access"
              title="Workspace access"
              className="avatar-small"
            >
              {settings.name[0]?.toUpperCase() || "W"}
            </Link>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="main-content">
          {error && (
            <div className="error-banner" role="alert">
              <Icon name="warning" />
              <span>{error}</span>
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => setError("")}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
          )}
          {module === "home" && (
            <Home
              data={{
                ...data,
                setup: { ...data.setup, workspaceName: settings.name },
              }}
              contactCount={contactCount}
              timezone={settings.timezone}
            />
          )}
          {module === "automation" && !flowId && (
            <Library
              automations={data.automations}
              counts={data.stats.byAutomation}
              preferenceKey={`comment-studio:${data.setup.workspaceSlug}`}
              channels={data.channels}
              timezone={settings.timezone}
              refresh={refresh}
              notify={notify}
              onEdit={(id) => go(`/automation/${id}`)}
            />
          )}
          {module === "automation" && flowId && (flowId === "new" || draft) ? (
            <Editor
              key={flowId}
              initialHistory={
                flowId === newlySavedFlow.current ? savedHistory.current : null
              }
              onHistoryChange={rememberHistory}
              initial={flowId === "new" ? template : draft!}
              channels={data.channels}
              onSave={save}
              onBack={() => go("/automation")}
              onConnect={setConnect}
              draftStorageKey={`comment-studio:${data.setup.workspaceSlug}:${flowId}`}
              timezone={settings.timezone}
              onDirty={markDirty}
            />
          ) : module === "automation" && flowId ? (
            <section className="empty-state">
              <h1>Automation unavailable</h1>
              <p>
                This automation is missing, in Trash, or belongs to another
                workspace.
              </p>
              <Link href="/automation" className="button secondary">
                Return to automations
              </Link>
            </section>
          ) : null}
          {module === "contacts" && (
            <Contacts id={route[1]} timezone={settings.timezone} />
          )}
          {module === "activity" && <Operations timezone={settings.timezone} />}
          {module === "settings" && (
            <div className="module-layout">
              <SettingsNav tab={settingsTab} />
              {settingsTab === "general" && (
                <GeneralSettings
                  settings={settings}
                  onSaved={(s) => {
                    setSettings(s);
                    setCollapsed(s.collapsedNav);
                    try {
                      localStorage.setItem(
                        `comment-studio:${data.setup.workspaceSlug}:collapsed`,
                        JSON.stringify(s.collapsedNav),
                      );
                    } catch {}
                    setData((d) => ({
                      ...d,
                      setup: { ...d.setup, workspaceName: s.name },
                    }));
                  }}
                />
              )}
              {settingsTab === "templates" && (
                <InstalledTemplates timezone={settings.timezone} />
              )}
              {settingsTab === "access" && (
                <WorkspaceAccess
                  setup={{ ...data.setup, workspaceName: settings.name }}
                  readiness={data.readiness}
                  timezone={settings.timezone}
                />
              )}
              {settingsTab === "channels" && (
                <Channels
                  channels={data.channels}
                  automations={data.automations}
                  setup={data.setup}
                  refresh={refresh}
                  notify={notify}
                  onboarding={onboarding}
                  readiness={data.readiness}
                  timezone={settings.timezone}
                />
              )}
              {settingsTab === "logs" && (
                <Operations timezone={settings.timezone} logsOnly />
              )}
            </div>
          )}
        </main>
      </div>
      {switcher && (
        <WorkspaceSwitcher
          destination={
            module === "automation"
              ? "/automation"
              : module === "contacts"
                ? "/contacts"
                : module === "activity"
                  ? "/activity"
                  : module === "settings"
                    ? `/settings/${settingsTab}`
                    : "/"
          }
          beforeSwitch={() =>
            !dirty.current ||
            window.confirm(
              "Switch workspaces and leave unsaved edits? If browser storage is available, this tab retains a separate draft for recovery.",
            )
          }
          onClose={() => setSwitcher(false)}
        />
      )}
      {connect && (
        <ConnectionDialog
          platform={connect}
          setup={data.setup}
          onClose={() => setConnect(null)}
        />
      )}{" "}
      {help && (
        <Modal title="Getting started" onClose={() => setHelp(false)}>
          <ol className="connection-instructions">
            <li>
              <strong>Connect an eligible account</strong>
              <p>Open Settings → Channels and authorize with Meta.</p>
            </li>
            <li>
              <strong>Create and test a draft</strong>
              <p>
                Select a publication, included/excluded words, public responses
                and a private reply. Local previews send nothing.
              </p>
            </li>
            <li>
              <strong>Publish explicitly</strong>
              <p>
                Draft saves do not modify the live revision. Pause or disable
                triggers to cancel pending sends.
              </p>
            </li>
            <li>
              <strong>Inspect real outcomes</strong>
              <p>
                Delivery activity records public and private outcomes
                separately. Review uncertain sends in Meta; this app never
                automatically repeats them.
              </p>
            </li>
          </ol>
          <div className="info-note">
            <Icon name="info" />
            <p>
              Meta approval and real-account end-to-end tests remain external
              dependencies. Inbox, campaigns, AI and additional channels are not
              implemented.
            </p>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name="success" size={19} />
          {toast}
        </div>
      )}
    </div>
  );
}
