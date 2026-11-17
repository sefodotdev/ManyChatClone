"use client";
import { publishedAutomation } from "@/lib/automation-document";
import PageHeading from "./page-heading";
import Link from "next/link";
import type { DashboardData } from "@/lib/types";
import { Icon } from "./icons";
import { PlatformIcon } from "./shared";
import { ReadinessSummary } from "./readiness";
import { plural } from "@/lib/format";
export default function Home({
  data,
  contactCount,
  statsState,
  automationsState,
  timezone,
}: {
  data: DashboardData;
  statsState: "ready" | "loading" | "error";
  automationsState: "ready" | "loading" | "error";
  contactCount: number | null;
  timezone: string;
}) {
  const automations = data.automations.filter((a) => !a.deletedAt),
    active = automations.filter(
      (a) =>
        a.status === "active" &&
        a.triggerEnabled !== false &&
        data.channels.some(
          (c) =>
            c.id === publishedAutomation(a).channelId &&
            c.enabled !== false &&
            c.health !== "error",
        ),
    ).length;
  return (
    <section className="module-content home-content">
      <PageHeading>
        <div>
          <h1>Welcome {data.setup.workspaceName?.trim().split(/\s+/)[0]}</h1>
          <p>Automate comments and messages for this workspace's account.</p>
        </div>
        <Link className="button primary" href="/automation/new">
          <Icon name="plus" size={17} />
          New automation
        </Link>
      </PageHeading>
      <section className="onboarding-summary panel">
        <div>
          <span className="eyebrow">
            {active ? "Next actions" : "Getting started"}
          </span>
          <h2>
            {active
              ? "Monitor your published automations"
              : "Publish your first comment automation"}
          </h2>
          <p>
            Workspaces and local previews are ready. Real delivery requires an
            eligible Meta account and a published rule.
          </p>
          <Link
            className="button primary"
            href={
              active
                ? "/activity"
                : data.channels.length
                  ? "/automation/new"
                  : "/settings/channels"
            }
          >
            {active
              ? "Inspect outcomes"
              : data.channels.length
                ? "Configure automation"
                : "Connect an account"}
            <Icon name="arrow" size={17} />
          </Link>
        </div>
        <ol className="checklist">
          <li>
            <Icon name="success" />
            <span>
              Account workspace
              <small>Contacts and automations stay with this account.</small>
            </span>
          </li>
          <li>
            <Icon name={data.channels.length ? "success" : "channels"} />
            <span>
              Workspace account
              <small>
                {data.channels.length
                  ? `${data.channels[0].name}. Manage its connection in Settings → Account.`
                  : "Reconnect the account to this workspace from Manage Accounts."}
              </small>
            </span>
          </li>
          <li>
            <Icon name={active ? "success" : "automation"} />
            <span>
              Publish a comment rule
              <small>
                {active
                  ? `${plural(active, "enabled automation")}. Saved drafts remain separate.`
                  : "Test the draft, then publish explicitly."}
              </small>
            </span>
          </li>
        </ol>
      </section>
      <div className="section-heading">
        <h2>Workspace totals</h2>
        <span className="muted">Retained history · previews excluded</span>
      </div>
      <dl className="metrics">
        {[
          [
            "Enabled live automations",
            automationsState === "ready"
              ? active
              : automationsState === "error"
                ? "Unavailable"
                : "Loading…",
          ],
          [
            "Public sends accepted",
            statsState === "ready"
              ? data.stats.sentReply
              : statsState === "error"
                ? "Unavailable"
                : "Loading…",
          ],
          [
            "Private sends accepted",
            statsState === "ready"
              ? data.stats.sentDm
              : statsState === "error"
                ? "Unavailable"
                : "Loading…",
          ],
          ["Identified contacts", contactCount ?? "Unavailable"],
        ].map(([label, value]) => (
          <div className="metric" key={label}>
            <dt>{label}</dt>
            <dd>
              {typeof value === "number" ? value.toLocaleString() : value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="field-hint">
        Accepted sends confirm Meta accepted a request. Delivery, opens, clicks,
        revenue and time saved are not measured. Contacts are tracked from this
        release.
      </p>
      <div className="home-columns">
        <section className="panel">
          <div className="section-heading">
            <h2>Workspace account</h2>
            <Link className="text-button" href="/settings/channels">
              Manage
              <Icon name="arrow" size={15} />
            </Link>
          </div>
          {data.channels.length ? (
            data.channels.map((c) => (
              <div key={c.id} className="home-channel">
                <PlatformIcon platform={c.platform} />
                <div>
                  <strong>{c.name}</strong>
                  <small>{c.username}</small>
                </div>
                <span className="status draft">
                  {c.enabled === false
                    ? "Disabled"
                    : c.health === "error"
                      ? "Needs attention"
                      : "Saved connection"}
                </span>
              </div>
            ))
          ) : (
            <div className="empty-state compact">
              <Icon name="channels" size={28} />
              <p>This workspace's account is disconnected.</p>
              <Link href="/account" className="text-button">
                Manage Accounts
              </Link>
            </div>
          )}
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>Comment recipes</h2>
          </div>
          <p className="muted">
            Independently authored starting points for the supported comment
            engine.
          </p>
          {[
            {
              id: "link",
              name: "Share a link",
              text: "Match LINK and send a private reply.",
            },
            {
              id: "guide",
              name: "Deliver a guide",
              text: "Match GUIDE with an optional public response.",
            },
            {
              id: "any",
              name: "Respond to comments",
              text: "Start from any new first-level comment.",
            },
          ].map((t) => (
            <Link
              key={t.id}
              className="recipe-row"
              href={`/automation/new?recipe=${t.id}`}
            >
              <span className="recipe-icon">
                <Icon name="comment" size={20} />
              </span>
              <span>
                <strong>{t.name}</strong>
                <small>{t.text}</small>
              </span>
              <Icon name="right" size={17} />
            </Link>
          ))}
        </section>
      </div>
      <ReadinessSummary readiness={data.readiness} timezone={timezone} />
    </section>
  );
}
