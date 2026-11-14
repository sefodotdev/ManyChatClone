// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AccountCatalog } from "../lib/account-types";
let query = "platform=instagram";
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  refresh: vi.fn(),
  catalog: vi.fn<
    () => {
      data?: AccountCatalog;
      isLoading?: boolean;
      error?: Error;
    }
  >(() => ({ data: { items: [], workspaces: [], active: null } })),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));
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
vi.mock("../components/data-cache", () => ({
  useApi: () => mocks.api,
  useCachedQuery: () => ({
    ...mocks.catalog(),
    refresh: mocks.refresh,
  }),
}));
vi.mock("../components/profile-menu", () => ({ default: () => null }));
vi.mock("../components/app-header", () => ({
  AppBrand: () => <a href="/account">Comment Studio</a>,
  default: ({ children }: { children: ReactNode }) => (
    <header>{children}</header>
  ),
}));
import AccountManager from "../components/account-manager";
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  mocks.catalog.mockReset();
  mocks.catalog.mockReturnValue({
    data: { items: [], workspaces: [], active: null },
  });
  mocks.api.mockReset();
  mocks.refresh.mockReset();
  query = "platform=instagram";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const render = (unified = true) =>
  act(async () =>
    root.render(
      <AccountManager
        creating
        configured
        instagramUnifiedConfigured={unified}
      />,
    ),
  );

it("offers Instagram connection actions without loading or showing an account picker", async () => {
  await render();
  expect(host.querySelector("h1")?.textContent).toBe("Connect Instagram");
  expect(host.querySelector(".instagram-connect-primary")?.textContent).toBe(
    "Connect Via Meta",
  );
  expect(mocks.catalog).not.toHaveBeenCalled();
  expect(host.querySelector('[role="table"]')).toBeNull();
  expect(host.querySelector("input")).toBeNull();
  expect(host.textContent).not.toContain("accounts will appear");
  expect(host.querySelector("details summary")?.textContent).toBe(
    "See More Options",
  );
  expect(host.querySelector("details button")?.textContent).toBe(
    "Connect Via Instagram",
  );
  expect(host.querySelector("details button")?.hasAttribute("disabled")).toBe(
    true,
  );
  expect(host.querySelector("#instagram-login-help")?.textContent).toContain(
    "Direct Instagram login is unavailable",
  );
  expect(
    host.querySelector(".instagram-connect-primary")?.getAttribute("href"),
  ).toContain("method=instagram_unified");
  expect(
    host.querySelector("details a:last-of-type")?.getAttribute("href"),
  ).toContain("platform=instagram&method=facebook");
});
it("keeps Facebook onboarding specific to Pages", async () => {
  query = "platform=facebook";
  await render();
  expect(host.textContent).toContain("choose the Pages you want to connect");
  expect(host.querySelector("h1")?.textContent).toBe("Connect Facebook Page");
  expect(
    host.querySelector(".facebook-connect-empty a")?.textContent,
  ).toContain("Continue with Facebook");
  expect(host.querySelector('[role="table"]')).toBeNull();
  expect(host.querySelector("input")).toBeNull();
  expect(host.querySelector("summary")?.textContent).toBe(
    "I can’t see the Page I want",
  );
});
it("shows the Page loading skeleton during the initial catalog request", async () => {
  query = "platform=facebook";
  mocks.catalog.mockReturnValue({ isLoading: true });
  await render();
  expect(host.querySelectorAll(".facebook-connect-skeleton-row")).toHaveLength(
    3,
  );
  expect(host.querySelector('[role="status"]')?.textContent).toContain(
    "Loading your Facebook Pages",
  );
  expect(host.querySelector(".facebook-connect-empty")).toBeNull();
  mocks.catalog.mockReturnValue({
    data: { items: [], workspaces: [], active: null },
  });
  await render();
  expect(host.querySelector(".facebook-connect-skeleton")).toBeNull();
  expect(host.querySelector(".facebook-connect-empty a")).not.toBeNull();
});
const facebookPage = {
  id: "facebook:111",
  platform: "facebook" as const,
  accountId: "111",
  assetId: "authorized-page",
  name: "My Facebook Page",
  username: "",
  connected: false,
};
it("lists Business Suite Instagram accounts and connects only the selected authorized asset", async () => {
  query = "platform=instagram&method=facebook&authorized=1";
  const instagram = {
    ...facebookPage,
    id: "instagram:222",
    platform: "instagram" as const,
    name: "Studio Instagram",
    assetId: "authorized-instagram",
  };
  mocks.catalog.mockReturnValue({
    data: {
      items: [
        facebookPage,
        instagram,
        {
          ...instagram,
          id: "instagram:333",
          name: "Another Instagram",
          assetId: "another-instagram",
        },
      ],
      workspaces: [],
      active: null,
    },
  });
  mocks.api.mockRejectedValueOnce(new Error("Selection test"));
  await render();
  expect(host.querySelector("h2")?.textContent).toContain(
    "2 Instagram accounts",
  );
  expect(host.textContent).not.toContain("My Facebook Page");
  const buttons = host.querySelectorAll<HTMLButtonElement>(
    ".facebook-connect-page button",
  );
  expect(buttons).toHaveLength(2);
  await act(async () => buttons[1].click());
  expect(mocks.api).toHaveBeenCalledExactlyOnceWith("/api/account/channels", {
    method: "POST",
    body: JSON.stringify({ assetId: "another-instagram" }),
  });
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "Selection test",
  );
  expect(
    host.querySelector(".facebook-connect-help-body a")?.getAttribute("href"),
  ).toContain("platform=instagram&method=facebook");
  expect(host.querySelector("footer > button")?.textContent).toBe(
    "Refresh account list",
  );
});
it.each(["platform=facebook", "platform=instagram&method=facebook"])(
  "refreshes the authorized catalog in place with the skeleton while pending: %s",
  async (selection) => {
    query = selection;
    mocks.catalog.mockReturnValue({
      data: { items: [facebookPage], workspaces: [], active: null },
    });
    let complete!: () => void;
    mocks.refresh.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    await render();
    const refresh = host.querySelector<HTMLButtonElement>("footer > button")!;
    expect(refresh.getAttribute("href")).toBeNull();
    await act(async () => {
      refresh.click();
      refresh.click();
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(
      host.querySelectorAll(".facebook-connect-skeleton-row"),
    ).toHaveLength(3);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(refresh.disabled).toBe(true);
    expect(mocks.api).not.toHaveBeenCalled();
    await act(async () => complete());
    expect(host.querySelector(".facebook-connect-skeleton")).toBeNull();
    expect(refresh.disabled).toBe(false);
  },
);
it("keeps the last Page list and allows another refresh after a failure", async () => {
  query = "platform=facebook";
  mocks.catalog.mockReturnValue({
    data: { items: [facebookPage], workspaces: [], active: null },
  });
  mocks.refresh.mockRejectedValueOnce(
    new Error("The list could not be refreshed."),
  );
  await render();
  const refresh = host.querySelector<HTMLButtonElement>("footer > button")!;
  await act(async () => refresh.click());
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "The list could not be refreshed.",
  );
  expect(host.querySelector(".facebook-connect-page-name")?.textContent).toBe(
    facebookPage.name,
  );
  expect(host.querySelector(".facebook-connect-skeleton")).toBeNull();
  expect(refresh.disabled).toBe(false);
  mocks.refresh.mockResolvedValue(undefined);
  await act(async () => refresh.click());
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(mocks.refresh).toHaveBeenCalledTimes(2);
});
it("connects the authorized Page asset and keeps provider failures visible", async () => {
  query = "platform=facebook";
  mocks.catalog.mockReturnValue({
    data: {
      items: [
        facebookPage,
        { ...facebookPage, id: "instagram:222", platform: "instagram" },
      ],
      workspaces: [],
      active: null,
    },
  });
  mocks.api.mockRejectedValueOnce(new Error("Facebook access expired"));
  await render();
  expect(host.querySelector("h2")?.textContent).toBe(
    "We found 1 Facebook Page managed by you.",
  );
  expect(host.querySelectorAll(".facebook-connect-page")).toHaveLength(1);
  await act(async () => {
    host
      .querySelector<HTMLButtonElement>(".facebook-connect-page-action")!
      .click();
  });
  expect(mocks.api).toHaveBeenCalledWith("/api/account/channels", {
    method: "POST",
    body: JSON.stringify({ assetId: "authorized-page" }),
  });
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "Facebook access expired",
  );
  expect(
    host.querySelector<HTMLButtonElement>(".facebook-connect-page-action")!
      .disabled,
  ).toBe(false);
});
it("scopes Facebook reconnect to the requested Page and preserves its OAuth target", async () => {
  query = "platform=facebook&reconnect=facebook%3A111";
  mocks.catalog.mockReturnValue({
    data: {
      items: [facebookPage, { ...facebookPage, id: "facebook:222" }],
      workspaces: [],
      active: null,
    },
  });
  await render();
  expect(host.querySelectorAll(".facebook-connect-page")).toHaveLength(1);
  expect(host.querySelector("h1")?.textContent).toBe("Reconnect Facebook Page");
  expect(
    host.querySelector(".facebook-connect-page-action")?.getAttribute("href"),
  ).toBe(
    "/api/meta/connect?account=1&platform=facebook&reconnect=facebook%3A111",
  );
  expect(mocks.api).not.toHaveBeenCalled();
});
it("retains the legacy Instagram option when a separate configuration is unavailable", async () => {
  await render(false);
  expect(host.querySelector("details button")?.hasAttribute("disabled")).toBe(
    true,
  );
  expect(host.querySelector("details a")?.textContent).toBe(
    "Meta Business Suite",
  );
  expect(host.querySelector('[role="table"]')).toBeNull();
  expect(
    host.querySelector(".instagram-connect-primary")?.hasAttribute("disabled"),
  ).toBe(true);
});
it("keeps reconnect failures on the focused screen and preserves the workspace target", async () => {
  query =
    "platform=instagram&reconnect=instagram%3A222&error=Access%20cancelled";
  await render();
  expect(host.querySelector("h1")?.textContent).toBe("Reconnect Instagram");
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "Access cancelled",
  );
  expect(
    host.querySelector(".instagram-connect-primary")?.getAttribute("href"),
  ).toContain("reconnect=instagram%3A222");
  expect(mocks.catalog).not.toHaveBeenCalled();
});
