// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import WorkspaceSwitcher from "../components/workspace-switcher";
import {
  DataCacheProvider,
  useRawApi as useApi,
  useRawQuery as useCachedQuery,
  useApi as useTypedApi,
} from "../components/data-cache";
import { operation } from "../lib/operations";
import {
  cacheKey,
  affectedResources,
  matchesResource,
  LIVE_REFRESH_MS,
} from "../lib/client-cache";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
let callApi: ReturnType<typeof useApi>;
let callTypedApi: ReturnType<typeof useTypedApi>;
function Query({
  url = "/api/workspaces",
  interval = 0,
  name = "result",
}: {
  url?: string;
  interval?: number;
  name?: string;
}) {
  const query = useCachedQuery<{ name: string }>(url, interval);
  callApi = useApi();
  callTypedApi = useTypedApi();
  return (
    <div data-testid={name}>
      {query.data?.name || (query.error ? query.error.message : "Loading")}
    </div>
  );
}
function render(
  children: React.ReactNode,
  initial: Record<string, unknown> = {},
  scope = "owner",
) {
  return act(async () =>
    root.render(
      <DataCacheProvider key={scope} workspaceId={scope} initial={initial}>
        {children}
      </DataCacheProvider>,
    ),
  );
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("authenticated browser cache", () => {
  test("current workspace selection uses its RPC rather than the identity-catalog GET", async () => {
    const fetch = vi.fn(async () =>
      Response.json({ id: "owner", slug: "owner", name: "Selected workspace" }),
    );
    vi.stubGlobal("fetch", fetch);
    await render(<Query url="/api/settings" />, {
      "/api/settings": { name: "Settings" },
    });
    await act(async () => {
      expect(
        await callTypedApi(operation("currentWorkspace", {})),
      ).toMatchObject({ id: "owner", name: "Selected workspace" });
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/rpc/currentWorkspace",
      expect.objectContaining({ method: "POST", body: "{}" }),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  test("canonicalizes parameters and ignores presentation-only automation filters", () => {
    expect(
      cacheKey(
        "/api/automations?layout=grid&view=library&search=&templates=1&status=active",
      ),
    ).toBe("/api/automations?status=active&view=library");
    expect(cacheKey("/api/contacts?tag=x&page=2")).toBe(
      cacheKey("/api/contacts?page=2&tag=x"),
    );
    expect(
      matchesResource(
        "/api/automations?id=x",
        affectedResources("/api/folders?id=one"),
      ),
    ).toBe(true);
    expect(
      matchesResource(
        "/api/channels?media=x",
        affectedResources("/api/automations"),
      ),
    ).toBe(false);
  });
  test("workspace menu reopens with cached rows and no loading or new request", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        items: [
          { id: "owner", slug: "owner", name: "My first workspace" },
          { id: "second", slug: "second", name: "My second workspace" },
        ],
        active: { id: "owner" },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const menu = (
      <WorkspaceSwitcher
        destination="/"
        beforeSwitch={() => true}
        onClose={() => {}}
      />
    );
    await render(menu);
    await settle();
    expect(host.textContent).toContain("My second workspace");
    await render(null);
    await render(menu);
    expect(host.textContent).toContain("My first workspace");
    expect(host.textContent).not.toContain("Loading your workspaces");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  test("hydrates server data without a duplicate fetch", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await render(<Query />, {
      "/api/workspaces": { name: "Cached workspace" },
    });
    expect(host.textContent).toBe("Cached workspace");
    expect(fetch).not.toHaveBeenCalled();
  });
  test("deduplicates concurrent readers and reuses data immediately after reopening", async () => {
    const fetch = vi.fn(async (_url: string, _options?: RequestInit) =>
      Response.json({ name: "Workspaces" }),
    );
    vi.stubGlobal("fetch", fetch);
    await render(
      <>
        <Query />
        <Query name="second" />
      </>,
    );
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    await render(null);
    await render(<Query />);
    expect(host.textContent).toBe("Workspaces");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      headers: { "X-Workspace-Id": "owner" },
    });
  });
  test("keeps rows visible during an expired-cache refresh and deduplicates imperative reads", async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const now = Date.now(),
      clock = vi.spyOn(Date, "now").mockReturnValue(now);
    await render(<Query />, { "/api/workspaces": { name: "Existing rows" } });
    await render(null);
    clock.mockReturnValue(now + 6 * 60_000);
    await render(
      <>
        <Query />
        <Query name="second" />
      </>,
    );
    await settle();
    expect(host.textContent).toBe("Existing rowsExisting rows");
    expect(fetch).toHaveBeenCalledTimes(1);
    const pending = callApi<{ name: string }>("/api/workspaces");
    await act(async () => {
      finish(Response.json({ name: "Updated rows" }));
      await pending;
    });
    expect(host.textContent).toBe("Updated rowsUpdated rows");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  test("invalidates related active and inactive keys after a write without clearing the display", async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn((_url: string, options?: RequestInit) =>
      options?.method === "POST"
        ? Promise.resolve(Response.json({ name: "Saved" }))
        : new Promise<Response>((resolve) => {
            finish = resolve;
          }),
    );
    vi.stubGlobal("fetch", fetch);
    await render(<Query url="/api/automations?view=library" />, {
      "/api/automations?view=library": { name: "Existing automation" },
      "/api/templates": { name: "Old installations" },
    });
    await act(async () => {
      await callApi("/api/automations", { method: "POST", body: "{}" });
    });
    expect(host.textContent).toBe("Existing automation");
    await act(async () => {
      finish(Response.json({ name: "Saved automation" }));
    });
    expect(host.textContent).toBe("Saved automation");
    await render(<Query url="/api/templates" />);
    await settle();
    expect(host.textContent).toBe("Old installations");
    expect(
      fetch.mock.calls.filter(([url]) => url === "/api/templates"),
    ).toHaveLength(1);
    await act(async () => finish(Response.json({ name: "New installations" })));
    expect(host.textContent).toBe("New installations");
  });
  test("failed writes preserve the cache and never retry mutations", async () => {
    const fetch = vi.fn(async () =>
      Response.json({ error: "Save failed" }, { status: 500 }),
    );
    vi.stubGlobal("fetch", fetch);
    await render(<Query url="/api/automations" />, {
      "/api/automations": { name: "Saved draft" },
    });
    await expect(
      callApi("/api/automations", { method: "POST" }),
    ).rejects.toThrow("Save failed");
    expect(host.textContent).toBe("Saved draft");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  test("drops an earlier read when a successful write overtakes it", async () => {
    const reads: ((response: Response) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, options?: RequestInit) =>
        options?.method === "POST"
          ? Promise.resolve(Response.json({ ok: true }))
          : new Promise<Response>((resolve) => reads.push(resolve)),
      ),
    );
    await render(<Query url="/api/automations" />);
    const pending = callApi("/api/automations");
    await act(async () => {
      await callApi("/api/automations", { method: "POST" });
    });
    await act(async () => {
      reads[0](Response.json({ name: "Stale before save" }));
    });
    expect(host.textContent).not.toContain("Stale before save");
    await act(async () => {
      reads[1](Response.json({ name: "Latest after save" }));
      await pending;
    });
    expect(host.textContent).toBe("Latest after save");
  });
  test("isolates data when the verified workspace changes", async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetch);
    await render(
      <Query />,
      { "/api/workspaces": { name: "Workspace A" } },
      "a",
    );
    await render(<Query />, {}, "b");
    expect(host.textContent).toBe("Loading");
    await act(async () => finish(Response.json({ name: "Workspace B" })));
    expect(host.textContent).toBe("Workspace B");
  });
  test("live refresh updates quietly and pauses when the tab is hidden", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => Response.json({ name: "New count" }));
    vi.stubGlobal("fetch", fetch);
    await render(<Query url="/api/stats" interval={LIVE_REFRESH_MS} />, {
      "/api/stats": { name: "Initial count" },
    });
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_REFRESH_MS);
    });
    expect(host.textContent).toBe("New count");
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * LIVE_REFRESH_MS);
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
