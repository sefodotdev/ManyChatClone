// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  META_CONNECTION_REVISION,
  requiredMetaPermissions,
  requiredPageSubscriptions,
  type ReconnectNotice,
} from "../lib/meta-connection";
import type { Channel, DashboardData, Setup } from "../lib/types";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: null }) }));
vi.mock("../components/data-cache", () => ({ useApi: () => mocks.api }));

import Home from "../components/home";
import Channels from "../components/channels";
import ReconnectBanner from "../components/reconnect-banner";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  mocks.api.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const setup: Setup = {
  configured: true,
  missing: [],
  appUrl: "http://localhost",
  authenticated: true,
  loginRequired: false,
  production: false,
};
function channel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: "facebook:123",
    platform: "facebook",
    accountId: "123",
    pageId: "123",
    name: "Studio account",
    username: "studio",
    connectedAt: "2026-11-14T01:00:00Z",
    connection: {
      revision: META_CONNECTION_REVISION,
      permissions: requiredMetaPermissions("facebook"),
    },
    subscription: {
      fields: requiredPageSubscriptions("facebook"),
      checkedAt: "2026-11-14T01:00:00Z",
    },
    ...overrides,
  };
}
async function renderPages(account: Channel) {
  const data: DashboardData = {
    channels: [account],
    automations: [],
    stats: { sentDm: 0, sentReply: 0 },
    activity: [],
    setup,
  };
  await act(async () =>
    root.render(
      <>
        <Home
          data={data}
          contactCount={0}
          statsState="ready"
          automationsState="ready"
        />
        <Channels
          channels={[account]}
          automations={[]}
          setup={setup}
          refresh={async () => {}}
          notify={() => {}}
          timezone="UTC"
        />
      </>,
    ),
  );
}

it.each<{ state: string; fields: Partial<Channel>; label: string }>([
  { state: "unchecked", fields: {}, label: "Not checked" },
  {
    state: "explicitly unknown",
    fields: { health: "unknown" },
    label: "Not checked",
  },
  { state: "healthy", fields: { health: "healthy" }, label: "Check passed" },
  {
    state: "failed check",
    fields: { health: "error", healthMessage: "Identity lookup failed." },
    label: "Needs attention",
  },
  {
    state: "disabled",
    fields: { enabled: false, health: "healthy" },
    label: "Disabled",
  },
  {
    state: "authorization renewal",
    fields: { reauthorizationRequired: true, health: "healthy" },
    label: "Reconnect required",
  },
])(
  "shows the same $state account status on Home and Settings",
  async ({ fields, label }) => {
    await renderPages(channel(fields));
    const home = host.querySelector(".home-channel .status");
    const settings = host.querySelector(".connected-account .status");
    expect(home?.textContent).toBe(label);
    expect(settings?.textContent).toBe(label);
    expect(home?.className).toBe(settings?.className);
    expect(home?.getAttribute("title")).toBe(settings?.getAttribute("title"));
    expect(mocks.api).not.toHaveBeenCalled();
  },
);

it("keeps a successful identity check separate from saved authorization, event updates and sending", async () => {
  await renderPages(
    channel({
      health: "healthy",
      subscription: undefined,
      checkedAt: "2026-11-14T01:00:00Z",
    }),
  );
  expect(host.querySelector(".home-channel .status")?.textContent).toBe(
    "Check passed",
  );
  expect(host.querySelector(".home-channel .status")?.className).toBe(
    "status draft",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).toContain(
    "Authorization saved.",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).toContain(
    "update event subscriptions for comments and messages",
  );
  expect(
    host.querySelector(".workspace-account-settings")?.textContent,
  ).toContain("Last checked");
  expect(
    host.querySelector(".home-channel .status")?.getAttribute("title"),
  ).toContain("Latest connection check passed.");
  expect(host.textContent).not.toContain("Ready to send");
});

it("does not call old unchecked records authorized and uses the domain's connection update", async () => {
  await renderPages(
    channel({ connection: undefined, subscription: undefined }),
  );
  expect(host.querySelector(".home-channel .status")?.textContent).toBe(
    "Not checked",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).toContain(
    "Saved authorization details unavailable.",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).not.toContain(
    "Authorization saved.",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).toContain(
    "update this account's saved connection",
  );
});

it("honors explicit server reconnect null even when local connection details would request an update", async () => {
  await renderPages(
    channel({
      connection: undefined,
      subscription: undefined,
      reauthorizationRequired: true,
      reconnect: null,
    }),
  );
  expect(host.querySelector(".home-channel .status")?.textContent).toBe(
    "Not checked",
  );
  expect(host.querySelector(".connection-evidence")?.textContent).not.toContain(
    "Reconnect",
  );
  expect(
    host.querySelector(".home-channel .status")?.getAttribute("title"),
  ).not.toContain("Reconnect");
});

it("uses a server-provided reconnect reason over locally complete connection details", async () => {
  await renderPages(
    channel({
      reconnect: { reason: "permissions", key: "server-permissions" },
    }),
  );
  expect(host.querySelector(".connection-evidence")?.textContent).toContain(
    "refresh the permissions required for automations",
  );
});

it.each<{ reason: ReconnectNotice["reason"]; title: string; purpose: string }>([
  {
    reason: "authorization",
    title: "Reconnect this Page",
    purpose: "restore account access",
  },
  {
    reason: "update",
    title: "Page connection update",
    purpose: "update this account's saved connection",
  },
  {
    reason: "permissions",
    title: "Page permissions update",
    purpose: "refresh the permissions required for automations",
  },
  {
    reason: "subscriptions",
    title: "Page event subscription update",
    purpose: "update event subscriptions for comments and messages",
  },
])(
  "keeps the $reason banner specific and retains its exact account reconnect action",
  async ({ reason, title, purpose }) => {
    await act(async () =>
      root.render(
        <ReconnectBanner
          accountLevel
          channel={{
            id: "facebook:123",
            name: "Studio account",
            platform: "facebook",
            notice: { reason, key: reason },
          }}
        />,
      ),
    );
    expect(host.querySelector("strong")?.textContent).toBe(title);
    expect(host.querySelector("p")?.textContent).toContain(purpose);
    expect(host.querySelector("b")?.textContent).toBe("Studio account");
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/api/meta/connect?account=1&platform=facebook&reconnect=facebook%3A123",
    );
    expect(host.textContent).not.toContain("keep your automations running");
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")?.click(),
    );
    expect(host.querySelector("aside")).toBeNull();
    await act(async () =>
      root.render(
        <ReconnectBanner
          accountLevel
          channel={{
            id: "facebook:123",
            name: "Studio account",
            platform: "facebook",
            notice: { reason, key: `${reason}:new` },
          }}
        />,
      ),
    );
    expect(host.querySelector("aside")).not.toBeNull();
  },
);
