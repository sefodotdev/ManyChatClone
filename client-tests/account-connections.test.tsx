// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
let query = "platform=instagram";
const mocks = vi.hoisted(() => ({
  catalog: vi.fn(() => ({ data: { items: [], workspaces: [], active: null } })),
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
  useApi: () => vi.fn(),
  useCachedQuery: mocks.catalog,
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
  mocks.catalog.mockClear();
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
  expect(host.querySelector(".account-authorize a")?.textContent).toContain(
    "Continue with Facebook",
  );
  expect(host.querySelector("details")).toBeNull();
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
