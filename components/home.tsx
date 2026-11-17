"use client";
import { useUser } from "@clerk/nextjs";
import { accountProfile } from "@/lib/account-profile";
import { publishedAutomation } from "@/lib/automation-document";
import PageHeading from "./page-heading";
import Link from "next/link";
import type { DashboardData } from "@/lib/types";
import { Icon } from "./icons";
import { PlatformIcon } from "./shared";
import { ReadinessSummary } from "./readiness";
import { plural } from "@/lib/format";

function AccountGreeting() {
  const { user } = useUser();
  return <h1>Welcome{user ? ` ${accountProfile(user).name}` : ""}</h1>;
}

export default function Home({
  data,
  contactCount,
  statsState,
  automationsState,
}: {
  data: DashboardData;
  statsState: "ready" | "loading" | "error";
  automationsState: "ready" | "loading" | "error";
  contactCount: number | null;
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
          {data.setup.authProvider === "clerk" ? (
            <AccountGreeting />
          ) : (
            <h1>Welcome</h1>
          )}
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
            {active
              ? "View recent replies and manage your automations."
              : "Connect your account, create an automation, and publish it when you’re ready."}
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
              Publish an automation
              <small>
                {active
                  ? plural(active, "active automation")
                  : "Preview your messages, then publish."}
              </small>
            </span>
          </li>
        </ol>
      </section>
      <div className="section-heading">
        <h2>Workspace totals</h2>
      </div>
      <dl className="metrics">
        {[
          [
            "Active automations",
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
          ["Contacts", contactCount ?? "Unavailable"],
        ].map(([label, value]) => (
          <div className="metric" key={label}>
            <dt>{label}</dt>
            <dd>
              {typeof value === "number" ? value.toLocaleString() : value}
            </dd>
          </div>
        ))}
      </dl>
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
                      : "Connected"}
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
      <ReadinessSummary readiness={data.readiness} />
    </section>
  );
}
