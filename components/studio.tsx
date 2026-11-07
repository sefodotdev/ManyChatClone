"use client";
import { useEffect, useState, useCallback } from "react";
import type { Automation, DashboardData, Platform, Channel } from "@/lib/types";
import { Icon, type IconName } from "./icons";
import Modal from "./modal";
import Editor from "./editor";
import Channels from "./channels";
import { api, Brand, PlatformIcon } from "./shared";
import WorkspaceLogin from "./workspace-login";
import { ConnectionDialog } from "./connection-dialog";
type View = "overview" | "automation" | "activity" | "channels" | "settings";
const navItems: { id: View; name: string; icon: IconName }[] = [
  { id: "overview", name: "Overview", icon: "home" },
  { id: "automation", name: "Automation", icon: "automation" },
  { id: "activity", name: "Activity", icon: "activity" },
  { id: "channels", name: "Channels", icon: "channels" },
];
const templateInfo = [
  {
    title: "Turn comments into DMs",
    label: "THE FAN FAVORITE",
    description:
      "Send a link, a little love, or your next big offer. All from a comment.",
    color: "pink",
    icon: "comment" as IconName,
    keyword: "LINK",
    dm: "Hey! Thanks for your interest. Here’s the link I promised. Enjoy!",
    name: "Comment to DM",
  },
  {
    title: "Share your next freebie",
    label: "GIVE A LITTLE. GROW A LOT.",
    description:
      "Deliver your guide, checklist, or free download in a personal DM.",
    color: "yellow",
    icon: "send" as IconName,
    keyword: "GUIDE",
    dm: "Hey! Your free guide is ready. I hope you love it!",
    name: "Free guide delivery",
  },
  {
    title: "Make every comment count",
    label: "NO COMMENT LEFT BEHIND",
    description:
      "Start a conversation with everyone who comments on your posts.",
    color: "lilac",
    icon: "users" as IconName,
    keyword: "",
    dm: "Hey! Thanks for joining the conversation. So glad you’re here!",
    name: "Reply to every comment",
  },
];
export default function Studio({ initial }: { initial: DashboardData }) {
  const [data, setData] = useState(initial),
    [view, setView] = useState<View>("overview"),
    [editing, setEditing] = useState<Automation | Partial<Automation> | null>(
      null,
    ),
    [editorSession, setEditorSession] = useState(0),
    [createOpen, setCreateOpen] = useState(false),
    [connect, setConnect] = useState<Platform | null>(null),
    [help, setHelp] = useState(false),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [layout, setLayout] = useState<"grid" | "list">("list"),
    [busy, setBusy] = useState(false),
    [mobile, setMobile] = useState(false),
    [menu, setMenu] = useState<string | null>(null),
    [remove, setRemove] = useState<Automation | null>(null);
  const refresh = useCallback(async () => {
    const [automations, channels, activity, stats] = await Promise.all([
      api<Automation[]>("/api/automations"),
      api<Channel[]>("/api/channels"),
      api<DashboardData["activity"]>("/api/activity"),
      api<DashboardData["stats"]>("/api/stats"),
    ]);
    setData((d) => ({ ...d, automations, channels, activity, stats }));
  }, []);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search),
      v = p.get("view");
    if (
      v &&
      ["overview", "automation", "activity", "channels", "settings"].includes(v)
    )
      setView(v as View);
    if (p.get("error")) setError(p.get("error")!);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!data.setup.authenticated) return;
    const interval = setInterval(() => {
      refresh().catch(() => {});
    }, 15000);
    return () => clearInterval(interval);
  }, [refresh, data.setup.authenticated]);
  function go(v: View) {
    if (
      editing &&
      !window.confirm("Leave the editor? Unsaved changes will be lost.")
    )
      return;
    setView(v);
    setEditing(null);
    setMobile(false);
    setError("");
    history.replaceState(null, "", `/?view=${v}`);
  }
  function create(index = 0, platform: Platform = "instagram") {
    const t = templateInfo[index];
    setEditorSession((n) => n + 1);
    setEditing({
      name: t.name,
      platform,
      trigger: t.keyword ? "keywords" : "any",
      keywords: t.keyword ? [t.keyword] : [],
      publicReply: "Just sent you a DM! Check your inbox.",
      dm: t.dm,
      link: "",
      status: "draft",
      postId: "",
      channelId: "",
    });
    setCreateOpen(false);
    setView("automation");
  }
  async function save(a: Partial<Automation>) {
    const saved = await api<Automation>("/api/automations", {
      method: "POST",
      body: JSON.stringify(a),
    });
    setData((d) => ({
      ...d,
      automations: [saved, ...d.automations.filter((x) => x.id !== saved.id)],
    }));
    setEditing(saved);
    setToast(
      saved.status === "active"
        ? "Your automation is live. Let the conversations begin!"
        : "Automation saved.",
    );
    refresh().catch(() =>
      setError(
        "Your automation was saved, but the workspace could not refresh.",
      ),
    );
    return saved;
  }
  async function changeStatus(a: Automation) {
    setBusy(true);
    try {
      await api("/api/automations", {
        method: "POST",
        body: JSON.stringify({
          ...a,
          status: a.status === "active" ? "paused" : "active",
        }),
      });
      await refresh();
      setToast(
        a.status === "active" ? "Automation paused." : "Automation is live.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setMenu(null);
    }
  }
  async function duplicate(a: Automation) {
    try {
      const { id, createdAt, updatedAt, ...copy } = a;
      void id;
      void createdAt;
      void updatedAt;
      await api("/api/automations", {
        method: "POST",
        body: JSON.stringify({
          ...copy,
          name: `${a.name.slice(0, 90)} (copy)`,
          status: "draft",
        }),
      });
      await refresh();
      setToast("Automation duplicated.");
    } catch (e) {
      setError((e as Error).message);
    }
    setMenu(null);
  }
  if (!data.setup.authenticated) return <WorkspaceLogin setup={data.setup} />;
  const dmCount = data.stats.sentDm,
    replyCount = data.stats.sentReply,
    active = data.automations.filter((a) => a.status === "active").length;
  const filtered = data.automations.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" || a.platform === filter || a.status === filter),
  );
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <button
          className="brand-button"
          onClick={() => go("overview")}
          aria-label="Manychat Studio home"
        >
          <Brand />
        </button>
        <div className="workspace">
          <span className="workspace-avatar">
            S<span />
          </span>
          <div>
            <strong>{data.setup.workspaceName || "My workspace"}</strong>
            <small>Comment to DM studio</small>
          </div>
          <span className="workspace-initial">01</span>
        </div>
        <span className="nav-caption">WORKSPACE</span>
        <nav>
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? "selected" : ""}`}
              onClick={() => go(item.id)}
            >
              <Icon
                name={item.icon}
                weight={view === item.id ? "fill" : "regular"}
              />
              <span>{item.name}</span>
              {item.id === "automation" && data.automations.length > 0 && (
                <span className="nav-count">{data.automations.length}</span>
              )}
              {view === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-connect">
          <Icon name="sparkle" size={24} />
          <h3>
            Your audience.
            <br />
            One connection away.
          </h3>
          <p>Connect your social account and let the good chats roll.</p>
          <button
            className="button dark small"
            onClick={() => setConnect("instagram")}
          >
            {data.channels.length ? "Manage connections" : "Connect an account"}
            <Icon name="external" size={16} />
          </button>
        </div>
        <div className="sidebar-bottom">
          <button
            className={`nav-item ${view === "settings" ? "selected" : ""}`}
            onClick={() => go("settings")}
          >
            <Icon name="settings" />
            Settings
          </button>
          <button className="nav-item" onClick={() => setHelp(true)}>
            <Icon name="help" />
            Help & getting started
            <Icon name="external" size={15} />
          </button>
          <div className="profile">
            <span className="profile-avatar">S</span>
            <div>
              <strong>Your workspace</strong>
              <small>Independent edition</small>
            </div>
            {data.setup.loginRequired && (
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={async () => {
                  await api("/api/session", { method: "DELETE" });
                  location.reload();
                }}
              >
                <Icon name="logout" size={18} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Toggle navigation"
              onClick={() => setMobile(!mobile)}
            >
              <Icon name="list" />
            </button>
            <span>{data.setup.workspaceName || "My workspace"}</span>
            <Icon name="right" size={13} />
            <strong>
              {editing
                ? "Automation builder"
                : view === "automation"
                  ? "Automation"
                  : view[0].toUpperCase() + view.slice(1)}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="edition-label">
              <span />
              COMMENT TO DM
            </span>
            <button
              className="icon-button"
              aria-label="Getting started"
              onClick={() => setHelp(true)}
            >
              <Icon name="help" />
            </button>
            <span className="avatar-small">S</span>
          </div>
        </header>
        <main className={editing ? "editor-main" : "main-content"}>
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
          {editing ? (
            <Editor
              key={editorSession}
              initial={editing}
              channels={data.channels}
              onSave={save}
              onBack={() => {
                if (
                  window.confirm(
                    "Return to automations? Unsaved changes will be lost.",
                  )
                ) {
                  setEditing(null);
                  setView("automation");
                }
              }}
              onConnect={setConnect}
            />
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="overline">
                    {view === "overview"
                      ? "LESS WORK. MORE CONVERSATION."
                      : view === "automation"
                        ? "LET YOUR COMMENTS DO THE TALKING."
                        : view === "channels"
                          ? "A LITTLE CONNECTION GOES A LONG WAY."
                          : view === "activity"
                            ? "EVERY CONVERSATION STARTS SOMEWHERE."
                            : "MAKE YOURSELF AT HOME."}
                  </div>
                  <h1>
                    {view === "overview"
                      ? "Hey, let’s get things growing."
                      : view === "automation"
                        ? "Your automations"
                        : view === "channels"
                          ? "Your social side, connected."
                          : view === "activity"
                            ? "The conversation log"
                            : "Workspace settings"}
                    <span className="heading-dot">.</span>
                  </h1>
                  <p>
                    {view === "overview"
                      ? "Good conversations don’t have to wait for you to be online."
                      : view === "automation"
                        ? "Turn a little engagement into your next big connection."
                        : view === "channels"
                          ? "Connect once. Keep the conversation going, automatically."
                          : view === "activity"
                            ? "A real-time look at the replies and DMs your automations send."
                            : "Everything your comment automation studio needs."}
                  </p>
                </div>
                {(view === "overview" || view === "automation") && (
                  <button
                    className="button primary"
                    onClick={() => setCreateOpen(true)}
                  >
                    <Icon name="plus" size={19} />
                    New automation
                  </button>
                )}
                {view === "activity" && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      refresh()
                        .then(() => setToast("Activity refreshed."))
                        .catch((e) => setError(e.message))
                    }
                  >
                    <Icon name="refresh" size={18} />
                    Refresh
                  </button>
                )}
              </div>
              {view === "overview" && (
                <>
                  <section className="hero-banner">
                    <div className="hero-content">
                      <span className="hero-pill">
                        <span />
                        YOUR NEXT GROWTH MOVE
                      </span>
                      <h2>
                        They comment.
                        <br />
                        You <span>connect.</span>
                      </h2>
                      <p>
                        Turn “send me the link” into a conversation.
                        <br /> Automatically. Instantly. Even while you’re
                        offline.
                      </p>
                      <button
                        className="button yellow"
                        onClick={() => create(0)}
                      >
                        Create your first automation
                        <Icon name="arrow" size={19} />
                      </button>
                      <span className="hero-footnote">
                        A small setup. A whole lot of possibility.
                      </span>
                    </div>
                    <div className="hero-art" aria-hidden="true">
                      <div className="orbit orbit-one" />
                      <div className="orbit orbit-two" />
                      <span className="art-star star-one">✳</span>
                      <span className="art-star star-two">✳</span>
                      <div className="floating-label">
                        <Icon name="instagram" size={21} />
                        From comments to connections
                      </div>
                      <div className="art-comment">
                        <span className="art-avatar">J</span>
                        <div>
                          <strong>jules.creates</strong>
                          <p>Love this! Can I get the LINK?</p>
                          <small>
                            Just now <span>Reply</span>
                          </small>
                        </div>
                        <Icon name="comment" size={21} />
                      </div>
                      <div className="flow-connector">
                        <span />
                        <Icon name="automation" weight="fill" size={21} />
                        <span />
                      </div>
                      <div className="art-dm">
                        <div>
                          <span className="art-dm-icon">
                            <Icon name="send" size={20} />
                          </span>
                          <strong>It’s in your DMs.</strong>
                          <span className="art-check">
                            <Icon name="check" size={15} />
                          </span>
                        </div>
                        <p>
                          Hey Jules! Here’s the link you asked for.
                          <br />A little something, just for you.
                        </p>
                        <div className="art-link">
                          Check it out
                          <Icon name="external" size={16} />
                        </div>
                      </div>
                      <div className="automation-badge">
                        <span />
                        Sent automatically
                        <Icon name="sparkle" size={14} />
                      </div>
                    </div>
                  </section>
                  <div className="section-heading">
                    <h2>Your workspace at a glance</h2>
                    <span className="muted small-text">All-time activity</span>
                  </div>
                  <div className="metrics">
                    {[
                      {
                        label: "Active automations",
                        value: active,
                        icon: "automation" as IconName,
                        detail: "Working behind the scenes",
                        color: "pink",
                      },
                      {
                        label: "Comments replied to",
                        value: replyCount,
                        icon: "comment" as IconName,
                        detail: "A little love in every reply",
                        color: "yellow",
                      },
                      {
                        label: "DMs delivered",
                        value: dmCount,
                        icon: "send" as IconName,
                        detail: "Conversations that go further",
                        color: "lilac",
                      },
                      {
                        label: "Connected accounts",
                        value: data.channels.length,
                        icon: "channels" as IconName,
                        detail: data.channels.length
                          ? "Ready for your next post"
                          : "Your next step starts here",
                        color: "mint",
                      },
                    ].map((m) => (
                      <div className="metric" key={m.label}>
                        <div>
                          <span>{m.label}</span>
                          <span className={`metric-icon ${m.color}`}>
                            <Icon name={m.icon} size={20} />
                          </span>
                        </div>
                        <strong>{m.value.toLocaleString()}</strong>
                        <small>{m.detail}</small>
                      </div>
                    ))}
                  </div>
                  <div className="section-heading templates-heading">
                    <div>
                      <h2>Small setup. Big energy.</h2>
                      <p>Start with a ready-to-go idea. Make it yours.</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => setCreateOpen(true)}
                    >
                      Explore templates
                      <Icon name="arrow" size={17} />
                    </button>
                  </div>
                  <div className="templates-grid">
                    {templateInfo.map((t, i) => (
                      <button
                        key={t.title}
                        className={`template-card ${t.color}`}
                        onClick={() => create(i)}
                      >
                        <div className={`template-art art-${i}`}>
                          <TemplateArt index={i} />
                          <span className="template-channel">
                            <Icon name="instagram" size={17} />
                            <Icon name="facebook" size={17} />
                          </span>
                        </div>
                        <div className="template-body">
                          <span className="tiny-label">{t.label}</span>
                          <h3>{t.title}</h3>
                          <p>{t.description}</p>
                          <span className="template-action">
                            Use this template
                            <Icon name="arrow" size={17} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="getting-started">
                    <span className="get-icon">
                      <Icon name="shield" size={25} />
                    </span>
                    <div>
                      <h3>Your accounts. Your conversations. Your control.</h3>
                      <p>
                        Connect securely through Meta. Pause any automation
                        whenever you want.
                      </p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => go("channels")}
                    >
                      Connect an account
                      <Icon name="arrow" size={17} />
                    </button>
                  </div>
                </>
              )}
              {view === "automation" && (
                <>
                  <div className="automation-toolbar">
                    <div className="tabs">
                      {["all", "instagram", "facebook", "active", "draft"].map(
                        (f) => (
                          <button
                            className={filter === f ? "active" : ""}
                            key={f}
                            onClick={() => setFilter(f)}
                          >
                            {f === "all"
                              ? "All automations"
                              : f[0].toUpperCase() + f.slice(1)}
                            {f === "all" && (
                              <span>{data.automations.length}</span>
                            )}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="filter-actions">
                      <label className="search-field">
                        <Icon name="search" size={18} />
                        <input
                          placeholder="Search automations"
                          aria-label="Search automations"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </label>
                      <div className="view-toggle">
                        <button
                          aria-label="List view"
                          aria-pressed={layout === "list"}
                          onClick={() => setLayout("list")}
                        >
                          <Icon name="list" size={18} />
                        </button>
                        <button
                          aria-label="Grid view"
                          aria-pressed={layout === "grid"}
                          onClick={() => setLayout("grid")}
                        >
                          <Icon name="grid" size={18} />
                        </button>
                      </div>
                    </div>
                  </div>
                  {filtered.length ? (
                    <div className={`automations-${layout}`}>
                      {layout === "list" && (
                        <div className="list-head">
                          <span>NAME</span>
                          <span>STATUS</span>
                          <span>TRIGGER</span>
                          <span>DMs SENT</span>
                          <span />
                        </div>
                      )}
                      {filtered.map((a) => (
                        <div className="automation-row" key={a.id}>
                          <button
                            className="automation-name"
                            onClick={() => setEditing(a)}
                          >
                            <span className="automation-tile">
                              <Icon name="comment" size={23} />
                              <span>
                                <Icon name={a.platform} size={12} />
                              </span>
                            </span>
                            <div>
                              <strong>{a.name}</strong>
                              <small>
                                {a.platform === "instagram"
                                  ? "Instagram"
                                  : "Facebook"}{" "}
                                · Comment to DM
                              </small>
                            </div>
                          </button>
                          <span className={`status ${a.status}`}>
                            <span />
                            {a.status[0].toUpperCase() + a.status.slice(1)}
                          </span>
                          <div className="keyword-summary">
                            {a.trigger === "any" ? (
                              <span>Any comment</span>
                            ) : (
                              a.keywords.slice(0, 2).map((k) => (
                                <span className="keyword" key={k}>
                                  {k}
                                </span>
                              ))
                            )}
                            {a.keywords.length > 2 && (
                              <small>+{a.keywords.length - 2}</small>
                            )}
                          </div>
                          <strong className="row-count">
                            {data.stats.byAutomation[a.id] || 0}
                          </strong>
                          <div className="row-menu">
                            <button
                              className="icon-button"
                              aria-label={`Actions for ${a.name}`}
                              aria-expanded={menu === a.id}
                              onClick={() =>
                                setMenu(menu === a.id ? null : a.id)
                              }
                            >
                              <Icon name="more" size={23} />
                            </button>
                            {menu === a.id && (
                              <div className="dropdown-menu">
                                <button
                                  onClick={() => {
                                    setEditing(a);
                                    setMenu(null);
                                  }}
                                >
                                  <Icon name="edit" size={16} />
                                  Edit automation
                                </button>
                                <button
                                  disabled={busy}
                                  onClick={() => changeStatus(a)}
                                >
                                  <Icon
                                    name={
                                      a.status === "active" ? "pause" : "play"
                                    }
                                    size={16}
                                  />
                                  {a.status === "active" ? "Pause" : "Activate"}
                                </button>
                                <button onClick={() => duplicate(a)}>
                                  <Icon name="copy" size={16} />
                                  Duplicate
                                </button>
                                <button
                                  className="danger-text"
                                  onClick={() => {
                                    setRemove(a);
                                    setMenu(null);
                                  }}
                                >
                                  <Icon name="trash" size={16} />
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state">
                      <div className="empty-illustration">
                        <span>
                          <Icon name="comment" size={32} />
                        </span>
                        <Icon name="arrow" size={24} />
                        <span>
                          <Icon name="send" size={32} />
                        </span>
                      </div>
                      <span className="tiny-label">
                        {search || filter !== "all"
                          ? "NOTHING HERE YET"
                          : "YOUR FIRST CONVERSATION IS WAITING"}
                      </span>
                      <h2>
                        {search || filter !== "all"
                          ? "No automations found."
                          : "Big things start with a comment."}
                      </h2>
                      <p>
                        {search || filter !== "all"
                          ? "Try another search or filter."
                          : "Set up your first comment-to-DM automation in a few simple steps."}
                      </p>
                      <button
                        className="button primary"
                        onClick={() => setCreateOpen(true)}
                      >
                        <Icon name="plus" size={18} />
                        Create an automation
                      </button>
                    </div>
                  )}
                  <div className="section-heading templates-heading">
                    <h2>A little inspiration to get you going</h2>
                  </div>
                  <div className="templates-grid compact">
                    {templateInfo.map((t, i) => (
                      <button
                        key={t.title}
                        className={`template-card ${t.color}`}
                        onClick={() => create(i)}
                      >
                        <div className={`template-art art-${i}`}>
                          <TemplateArt index={i} />
                        </div>
                        <div className="template-body">
                          <span className="tiny-label">{t.label}</span>
                          <h3>{t.title}</h3>
                          <span className="template-action">
                            Use this template
                            <Icon name="arrow" size={17} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {view === "channels" && (
                <Channels
                  channels={data.channels}
                  setup={data.setup}
                  connect={connect}
                  setConnect={setConnect}
                  refresh={refresh}
                  notify={setToast}
                />
              )}
              {view === "activity" && (
                <>
                  <div className="activity-summary">
                    <span>
                      <span className="live-dot" />
                      Automatically updates every 15 seconds
                    </span>
                    <span>{data.activity.length} recent deliveries</span>
                  </div>
                  {data.activity.length ? (
                    <div className="activity-table">
                      <div className="activity-table-head">
                        <span>CONVERSATION</span>
                        <span>AUTOMATION</span>
                        <span>DELIVERY</span>
                        <span>WHEN</span>
                      </div>
                      {data.activity.map((a) => (
                        <div className="activity-row" key={a.id}>
                          <div className="activity-person">
                            <PlatformIcon platform={a.platform} />
                            <div>
                              <strong>{a.username}</strong>
                              <p>{a.comment}</p>
                              <small>
                                {a.action === "dm"
                                  ? "Private message"
                                  : "Public reply"}
                              </small>
                            </div>
                          </div>
                          <span>{a.automationName}</span>
                          <div>
                            <span
                              className={`status ${a.status === "sent" ? "active" : a.status === "pending" ? "draft" : "paused"}`}
                            >
                              <span />
                              {a.status === "review"
                                ? "Needs review"
                                : a.status}
                            </span>
                            {a.error && (
                              <small className="delivery-error">
                                {a.error}
                              </small>
                            )}
                          </div>
                          <time>
                            {new Date(a.createdAt).toLocaleString("en-US", {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </time>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state">
                      <span className="empty-icon">
                        <Icon name="activity" size={38} />
                      </span>
                      <h2>Quiet now. Conversations soon.</h2>
                      <p>
                        Once your automation is live, its public replies and
                        private DMs will show up here. Test previews aren’t
                        counted as real deliveries.
                      </p>
                      <button
                        className="button dark"
                        onClick={() => go("automation")}
                      >
                        Go to automations
                        <Icon name="arrow" size={17} />
                      </button>
                    </div>
                  )}
                </>
              )}
              {view === "settings" && (
                <div className="settings-grid">
                  <section className="panel">
                    <span className="panel-icon pink">
                      <Icon name="settings" size={25} />
                    </span>
                    <h2>Made for your workspace</h2>
                    <p>
                      A private workspace for Instagram and Facebook comment
                      automations.
                    </p>
                    <dl>
                      <div>
                        <dt>Workspace</dt>
                        <dd>{data.setup.workspaceName || "My workspace"}</dd>
                      </div>
                      <div>
                        <dt>App address</dt>
                        <dd>{data.setup.appUrl}</dd>
                      </div>
                      <div>
                        <dt>Storage</dt>
                        <dd>Persistent SQLite database</dd>
                      </div>
                      <div>
                        <dt>Access</dt>
                        <dd>
                          {data.setup.loginRequired
                            ? "Password protected"
                            : "Local development"}
                        </dd>
                      </div>
                    </dl>
                  </section>
                  <section className="panel">
                    <span className="panel-icon lilac">
                      <Icon name="shield" size={25} />
                    </span>
                    <h2>Ready to connect to Meta?</h2>
                    <p>
                      Your credentials stay on the server. Set them in
                      .env.local and restart the app.
                    </p>
                    {data.setup.configured ? (
                      <div className="success-note">
                        <Icon name="success" />
                        All required settings are present.
                      </div>
                    ) : (
                      <div className="config-list">
                        {data.setup.missing.map((key) => (
                          <div key={key}>
                            <Icon name="warning" size={16} />
                            <code>{key}</code>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      className="button secondary"
                      onClick={() => setHelp(true)}
                    >
                      View setup guide
                      <Icon name="arrow" size={17} />
                    </button>
                  </section>
                  <section className="panel full-width">
                    <h2>A healthy conversation has boundaries.</h2>
                    <p>
                      This version sends one initial private DM per qualifying
                      comment, within Meta’s seven-day reply window. It handles
                      top-level comments on posts and reels; live broadcasts and
                      paid ads are outside this release. Multiple active
                      automations cannot cover the same posts on the same
                      account.
                    </p>
                    <a
                      className="text-button"
                      href="https://developers.facebook.com/documentation/instagram-platform/private-replies"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Read Meta’s private reply documentation
                      <Icon name="external" size={16} />
                    </a>
                  </section>
                </div>
              )}
              <footer className="footer">
                <span>
                  <Brand />
                  <span className="studio-label">STUDIO</span>
                </span>
                <small>Good conversations. On autopilot.</small>
                <small>Independent build · Not affiliated with Manychat</small>
              </footer>
            </>
          )}
        </main>
      </div>
      {createOpen && (
        <Modal
          title="Let’s start a good conversation."
          subtitle="Pick a starting point. You can customize every detail."
          wide
          onClose={() => setCreateOpen(false)}
        >
          <div className="choose-templates">
            {templateInfo.map((t, i) => (
              <button
                className={`choose-template ${t.color}`}
                key={t.title}
                onClick={() => create(i)}
              >
                <span className="choose-icon">
                  <Icon name={t.icon} size={28} />
                </span>
                <div>
                  <h3>{t.title}</h3>
                  <p>{t.description}</p>
                </div>
                <Icon name="arrow" />
              </button>
            ))}
          </div>
          <div className="modal-note">
            <Icon name="instagram" size={18} />
            <Icon name="facebook" size={18} />
            <span>Every template works with Instagram and Facebook.</span>
          </div>
        </Modal>
      )}
      {connect && view !== "channels" && (
        <ConnectionDialog
          platform={connect}
          setup={data.setup}
          onClose={() => setConnect(null)}
        />
      )}
      {remove && (
        <Modal
          title="Delete this automation?"
          subtitle={`“${remove.name}” will stop running and be permanently removed.`}
          onClose={() => setRemove(null)}
        >
          <div className="modal-buttons">
            <button
              className="button secondary"
              onClick={() => setRemove(null)}
            >
              Keep automation
            </button>
            <button
              className="button danger"
              onClick={async () => {
                try {
                  await api(`/api/automations?id=${remove.id}`, {
                    method: "DELETE",
                  });
                  await refresh();
                  setRemove(null);
                  setToast("Automation deleted.");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <Icon name="trash" size={17} />
              Delete automation
            </button>
          </div>
        </Modal>
      )}
      {help && (
        <Modal
          title="From comment to conversation."
          subtitle="A few steps, and you’re ready to go."
          onClose={() => setHelp(false)}
        >
          <div className="help-steps">
            {[
              {
                title: "Make it yours",
                text: "Create an automation. Choose any comment or add keywords, write a public reply, then add your private message and link.",
              },
              {
                title: "Connect through Meta",
                text: "Configure your Meta app using README.md, then connect an Instagram professional account linked to a Facebook Page, or connect a Facebook Page.",
              },
              {
                title: "Choose your posts and go live",
                text: "Pick a connected account and posts. Preview a comment, save your work, and click Go live. New qualifying comments will trigger your reply and DM.",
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
          <div className="info-note">
            <Icon name="info" size={20} />
            <p>
              Meta app credentials, webhook configuration, and approved
              permissions are required for real accounts. You can build and
              preview automations before connecting.
            </p>
          </div>
          <button
            className="button primary"
            onClick={() => {
              setHelp(false);
              setCreateOpen(true);
            }}
          >
            Create an automation
            <Icon name="arrow" size={17} />
          </button>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name="success" size={21} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
function TemplateArt({ index }: { index: number }) {
  return (
    <>
      {index === 0 ? (
        <div className="mini-flow">
          <span className="mini-comment">
            <Icon name="comment" size={23} />
            <span>Send me the link!</span>
            <span className="mini-heart">♡</span>
          </span>
          <span className="mini-flow-line" />
          <span className="mini-message">
            <Icon name="send" size={23} />
            <span>
              Check your DMs <Icon name="check" size={14} />
            </span>
          </span>
          <span className="art-spark">✳</span>
        </div>
      ) : index === 1 ? (
        <div className="guide-art">
          <div className="guide-sheet">
            <span>THE GOOD STUFF</span>
            <Icon name="sparkle" size={40} />
            <strong>
              A little
              <br />
              inspiration.
            </strong>
            <span className="guide-lines" />
          </div>
          <span className="download-circle">
            <Icon name="arrow" size={25} />
          </span>
          <span className="art-spark">✳</span>
        </div>
      ) : (
        <div className="conversation-art">
          <span className="comment-one">
            <span>A</span>Love this! <Icon name="comment" size={16} />
          </span>
          <span className="comment-two">
            <span>M</span>Tell me more <Icon name="comment" size={16} />
          </span>
          <span className="comment-three">
            <Icon name="send" size={19} />
            Let’s chat.
            <Icon name="check" size={15} />
          </span>
          <span className="art-spark">✳</span>
        </div>
      )}
    </>
  );
}
