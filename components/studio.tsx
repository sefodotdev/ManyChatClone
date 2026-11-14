"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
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
const Editor = dynamic(() => import("./editor"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
import AppHeader, { AppBrand } from "./app-header";
import ReconnectBanner from "./reconnect-banner";
import { reconnectNotice } from "@/lib/meta-connection";
const Channels = dynamic(() => import("./channels"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
import Home from "./home";
const Library = dynamic(() => import("./library"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
const Contacts = dynamic(() => import("./contacts"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
const Operations = dynamic(() => import("./operations"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
const InstalledTemplates = dynamic(() => import("./installed-templates"), {
  loading: () => (
    <p className="screen-loading" role="status">
      Loading…
    </p>
  ),
});
import WorkspaceSwitcher from "./workspace-switcher";
import ProfileMenu from "./profile-menu";
import ChannelAvatar from "./channel-avatar";
import { SettingsNav, GeneralSettings, WorkspaceAccess } from "./settings";
import { useApi, useCachedQuery } from "./data-cache";
import { LIVE_REFRESH_MS } from "@/lib/client-cache";
import AccountSignOut from "./account-sign-out";
import WorkspaceLogin from "./workspace-login";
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
  const api = useApi();
  const [collapsed, setCollapsed] = useState(initialSettings.collapsedNav),
    [mobile, setMobile] = useState(false),
    [navigationReady, setNavigationReady] = useState(false),
    [help, setHelp] = useState(false),
    [switcher, setSwitcher] = useState(false),
    [resolvedFlowId, setResolvedFlowId] = useState<string | null>(null),
    [toast, setToast] = useState(""),
    [error, setError] = useState("");
  const workspaceDisclosure = useRef<HTMLDivElement>(null),
    workspaceTrigger = useRef<HTMLButtonElement>(null),
    dirty = useRef(false),
    newlySavedFlow = useRef<string | null>(null),
    currentHistory = useRef<DraftHistory | null>(null),
    savedHistory = useRef<DraftHistory | null>(null),
    route = pathname.split("/").filter(Boolean),
    module = route[0] || "home",
    flowId = module === "automation" ? route[1] : undefined,
    settingsTab = module === "settings" ? route[1] || "general" : "",
    onboarding = route[2] === "connect" ? (route[3] as Platform) : undefined;
  const authenticated = initial.setup.authenticated;
  const automationsQuery = useCachedQuery<Automation[]>(
    authenticated &&
      (module === "home" ||
        module === "automation" ||
        (module === "settings" && settingsTab === "channels"))
      ? "/api/automations"
      : null,
    module === "home" || (module === "automation" && !flowId)
      ? LIVE_REFRESH_MS
      : 0,
  );
  const channelsQuery = useCachedQuery<Channel[]>(
    authenticated ? "/api/channels" : null,
    LIVE_REFRESH_MS,
  );
  const settingsQuery = useCachedQuery<WorkspaceSettings>(
    authenticated ? "/api/settings" : null,
  );
  const readinessQuery = useCachedQuery<DashboardData["readiness"]>(
    authenticated &&
      (module === "home" ||
        (module === "settings" && ["channels", "access"].includes(settingsTab)))
      ? "/api/readiness"
      : null,
    module === "home" ||
      (module === "settings" && ["channels", "access"].includes(settingsTab))
      ? LIVE_REFRESH_MS
      : 0,
  );
  const statsQuery = useCachedQuery<DashboardData["stats"]>(
    authenticated && module === "home" ? "/api/stats" : null,
    LIVE_REFRESH_MS,
  );
  const activityQuery = useCachedQuery<DashboardData["activity"]>(
    authenticated && module === "home" ? "/api/activity" : null,
    LIVE_REFRESH_MS,
  );
  const contactCountQuery = useCachedQuery<{ total: number }>(
    authenticated && module === "home" ? "/api/contacts?count=1" : null,
    LIVE_REFRESH_MS,
  );
  const queryError =
    automationsQuery.error ||
    channelsQuery.error ||
    settingsQuery.error ||
    readinessQuery.error ||
    statsQuery.error ||
    activityQuery.error ||
    contactCountQuery.error;
  useEffect(() => {
    if (queryError) setError(queryError.message);
  }, [queryError]);
  const data: DashboardData = {
    ...initial,
    automations: automationsQuery.data ?? initial.automations,
    channels: channelsQuery.data ?? initial.channels,
    readiness: readinessQuery.data ?? initial.readiness,
    stats: statsQuery.data ?? initial.stats,
    activity: activityQuery.data ?? initial.activity,
  };
  const settings = settingsQuery.data ?? initialSettings;
  const contactCount = contactCountQuery.data?.total ?? initialContactCount;
  const draft =
    flowId && flowId !== "new"
      ? data.automations.find(
          (automation) => automation.id === flowId && !automation.deletedAt,
        )
      : undefined;
  const loadingFlow =
    !!authenticated &&
    !!flowId &&
    flowId !== "new" &&
    !draft &&
    resolvedFlowId !== flowId;
  useEffect(() => {
    if (!loadingFlow || !flowId) return;
    let active = true;
    // History restoration can reuse a server-rendered list from before this draft
    // existed. Resolve the record through its authorized API before calling it missing.
    api<{ automation: Automation }>(
      `/api/automations?id=${encodeURIComponent(flowId)}&record=1`,
    )
      .then(({ automation }) => {
        if (active)
          void automationsQuery.mutate(
            (current = []) => [
              automation,
              ...current.filter((item) => item.id !== automation.id),
            ],
            { revalidate: false },
          );
      })
      .catch(() => {
        /* The existing unavailable state handles missing or inaccessible records. */
      })
      .finally(() => {
        if (active) setResolvedFlowId(flowId);
      });
    return () => {
      active = false;
    };
  }, [flowId, loadingFlow, api, automationsQuery.mutate]);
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
    // Writes already invalidate their dependents; this only resolves the shared
    // account and automation data required by the action's next screen.
    await Promise.all([
      api<Automation[]>("/api/automations"),
      api<Channel[]>("/api/channels"),
    ]);
  }, [api]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    // First-save history only bridges /new to its saved URL. Once that editor
    // is left, returning must initialize from the latest cached saved draft.
    if (flowId !== newlySavedFlow.current) {
      newlySavedFlow.current = null;
      savedHistory.current = null;
    }
  }, [flowId]);
  useEffect(() => {
    setMobile(false);
    setSwitcher(false);
    setNavigationReady(true);
  }, [pathname]);
  useEffect(() => {
    if (!switcher) return;
    const outside = (event: Event) => {
      if (!workspaceDisclosure.current?.contains(event.target as Node))
        setSwitcher(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSwitcher(false);
        workspaceTrigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [switcher]);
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
    quiet = false,
  ) {
    const result = await api<Automation>("/api/automations", {
      method: "POST",
      body: JSON.stringify({ ...a, intent, revisionId }),
    });
    await automationsQuery.mutate(
      (current = []) => [result, ...current.filter((x) => x.id !== result.id)],
      { revalidate: false },
    );
    if (flowId === "new" && window.location.pathname === "/automation/new") {
      newlySavedFlow.current = result.id;
      savedHistory.current = currentHistory.current
        ? { ...currentHistory.current, present: result }
        : null;
      dirty.current = false;
      // The first autosave must update the address without remounting the editor:
      // a server navigation could replace edits made while that save was in flight.
      if (quiet)
        window.history.replaceState(null, "", `/automation/${result.id}`);
      else router.replace(`/automation/${result.id}`);
    }
    if (!quiet)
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
  const template = recipeDraft(q.get("recipe"));
  const editingAutomation = !!flowId && (flowId === "new" || !!draft);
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
    <div
      className={`app-shell ${collapsed ? "is-collapsed" : ""} ${editingAutomation ? "is-editing-automation" : ""}`}
    >
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <aside
        className={`sidebar ${mobile ? "mobile-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <AppBrand className="brand-button" />
        <div className="workspace-disclosure" ref={workspaceDisclosure}>
          <button
            ref={workspaceTrigger}
            className="workspace-selector"
            disabled={!navigationReady}
            aria-expanded={
              data.setup.authProvider === "clerk" ? switcher : undefined
            }
            aria-controls={
              data.setup.authProvider === "clerk"
                ? "workspace-dropdown"
                : undefined
            }
            onClick={() =>
              data.setup.authProvider === "clerk"
                ? setSwitcher((open) => !open)
                : go("/settings/access")
            }
            title={`Workspace: ${settings.name}`}
          >
            {data.channels.length === 1 ? (
              <ChannelAvatar
                name={data.channels[0].name}
                platform={data.channels[0].platform}
                pictureUrl={data.channels[0].pictureUrl}
                compact
              />
            ) : (
              <span className="workspace-avatar">
                {settings.name[0]?.toUpperCase() || "W"}
              </span>
            )}
            <span className="workspace-selector-label">
              <strong>
                {data.channels.length === 1
                  ? data.channels[0].name
                  : settings.name}
              </strong>
              <small>
                {data.channels.length === 1
                  ? data.channels[0].platform === "instagram"
                    ? "Instagram"
                    : "Facebook Messenger"
                  : "Workspace account"}
              </small>
            </span>
            <Icon name="down" size={14} />
          </button>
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
              onClose={() => {
                setSwitcher(false);
                workspaceTrigger.current?.focus();
              }}
            />
          )}
        </div>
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
              setSwitcher(false);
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
          {data.setup.authProvider === "clerk" && (
            <ProfileMenu
              slug={data.setup.workspaceSlug}
              beforeLeave={() =>
                !dirty.current ||
                window.confirm("Sign out and discard unsaved changes?")
              }
              onError={setError}
            />
          )}
          <button
            className="nav-item"
            title="Help"
            aria-label="Help"
            onClick={() => setHelp(true)}
          >
            <Icon name="help" />
            <span>Help</span>
          </button>
          {data.setup.authProvider !== "clerk" && (
            <AccountSignOut
              provider={data.setup.authProvider}
              slug={data.setup.workspaceSlug}
              beforeSignOut={() =>
                !dirty.current ||
                window.confirm("Sign out and discard unsaved changes?")
              }
              onError={setError}
            />
          )}
        </div>
      </aside>
      <div className="main-shell">
        {authenticated && (
          <ReconnectBanner
            channel={
              data.channels[0]
                ? {
                    ...data.channels[0],
                    notice:
                      data.channels[0].reconnect !== undefined
                        ? data.channels[0].reconnect
                        : reconnectNotice(data.channels[0]),
                  }
                : undefined
            }
            accountLevel={data.setup.authProvider === "clerk"}
          />
        )}
        {!editingAutomation && (
          <AppHeader
            title={heading}
            className="topbar"
            onToggleNavigation={() => setMobile(!mobile)}
            navigationOpen={mobile}
            navigationReady={navigationReady}
          />
        )}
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
              statsState={
                statsQuery.data
                  ? "ready"
                  : statsQuery.error
                    ? "error"
                    : "loading"
              }
              automationsState={
                automationsQuery.data
                  ? "ready"
                  : automationsQuery.error
                    ? "error"
                    : "loading"
              }
              contactCount={contactCount}
              timezone={settings.timezone}
            />
          )}
          {module === "automation" && !flowId && (
            <Library
              preferenceKey={`comment-studio:${data.setup.workspaceSlug}`}
              channels={data.channels}
              timezone={settings.timezone}
              refresh={refresh}
              notify={notify}
              onEdit={(id) =>
                go(
                  `/automation/${id}${id === "new" && q.get("folder") ? `?folder=${encodeURIComponent(q.get("folder")!)}` : ""}`,
                )
              }
            />
          )}
          {module === "automation" && flowId && (flowId === "new" || draft) ? (
            <Editor
              key={flowId === newlySavedFlow.current ? "new" : flowId}
              initialHistory={
                flowId === newlySavedFlow.current ? savedHistory.current : null
              }
              onHistoryChange={rememberHistory}
              initial={
                flowId === "new"
                  ? { ...template, folderId: q.get("folder") || "" }
                  : draft!
              }
              channels={data.channels}
              onSave={save}
              onBack={() => go("/automation")}
              onToggleNavigation={() => setMobile(!mobile)}
              navigationOpen={mobile}
              onManage={async (id, action) => {
                const result = await api<Automation>(
                  action === "delete"
                    ? `/api/automations?id=${id}`
                    : "/api/automations",
                  {
                    method: action === "delete" ? "DELETE" : "PATCH",
                    ...(action === "duplicate"
                      ? { body: JSON.stringify({ id, action }) }
                      : {}),
                  },
                );
                dirty.current = false;
                try {
                  sessionStorage.removeItem(
                    `comment-studio:${data.setup.workspaceSlug}:${id}`,
                  );
                } catch {}
                await refresh();
                go(
                  action === "duplicate"
                    ? `/automation/${result.id}`
                    : "/automation",
                );
                notify(
                  action === "duplicate"
                    ? "Automation duplicated as a draft."
                    : "Automation moved to Trash.",
                );
              }}
              draftStorageKey={`comment-studio:${data.setup.workspaceSlug}:${flowId}`}
              timezone={settings.timezone}
              onDirty={markDirty}
            />
          ) : module === "automation" && flowId && loadingFlow ? (
            <section className="empty-state" aria-live="polite">
              <p>Loading automation…</p>
            </section>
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
          {module === "activity" && (
            <Operations
              timezone={settings.timezone}
              channel={
                data.channels.length === 1 ? data.channels[0] : undefined
              }
            />
          )}
          {module === "settings" && (
            <div className="module-layout">
              <SettingsNav tab={settingsTab} />
              {settingsTab === "general" && (
                <GeneralSettings
                  settings={settings}
                  onSaved={(s) => {
                    void settingsQuery.mutate(s, { revalidate: false });
                    setCollapsed(s.collapsedNav);
                    try {
                      localStorage.setItem(
                        `comment-studio:${data.setup.workspaceSlug}:collapsed`,
                        JSON.stringify(s.collapsedNav),
                      );
                    } catch {}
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
                <Operations
                  timezone={settings.timezone}
                  logsOnly
                  channel={
                    data.channels.length === 1 ? data.channels[0] : undefined
                  }
                />
              )}
            </div>
          )}
        </main>
      </div>
      {help && (
        <Modal title="Getting started" onClose={() => setHelp(false)}>
          <ol className="connection-instructions">
            <li>
              <strong>Open the account's workspace</strong>
              <p>
                Use My Profile → Manage Accounts to open an account. Add another
                account with New Account.
              </p>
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
