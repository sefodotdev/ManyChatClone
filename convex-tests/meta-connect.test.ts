import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  guard: vi.fn(),
  backend: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  clerkIdentity: mocks.identity,
  authorizeRequest: mocks.guard,
}));
vi.mock("@/lib/backend", () => ({
  backend: mocks.backend,
  backendError: () => Response.json({ error: "fixture" }, { status: 502 }),
}));
import { GET } from "../app/api/meta/connect/route";

beforeEach(() => {
  mocks.identity.mockResolvedValue("new-user");
  mocks.guard.mockResolvedValue({
    workspace: { id: "scope-a", name: "A", slug: "a" },
    denied: null,
  });
  mocks.backend.mockResolvedValue({ state: "identity-owned-state" });
  for (const [key, value] of Object.entries({
    AUTH_PROVIDER: "clerk",
    APP_URL: "https://app.example.test",
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
    META_WEBHOOK_VERIFY_TOKEN: "fixture-verify",
    TOKEN_ENCRYPTION_KEY: "a".repeat(64),
    META_LOGIN_CONFIG_ID: "facebook-config",
    META_INSTAGRAM_LOGIN_CONFIG_ID: "instagram-config",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const request = (query: string) =>
  GET(
    new Request(`https://app.example.test/api/meta/connect?account=1&${query}`),
  );

it("starts an identity-owned Instagram system-user flow before a workspace exists", async () => {
  const res = await request("platform=instagram&reconnect=instagram%3A222");
  expect(res.status).toBe(307);
  const url = new URL(res.headers.get("location")!);
  expect(url.searchParams.get("config_id")).toBe("instagram-config");
  expect(url.searchParams.get("prompt")).toBe("login");
  expect(url.searchParams.get("display")).toBe("popup");
  expect(url.searchParams.has("scope")).toBe(false);
  expect(url.searchParams.get("state")).toBe("identity-owned-state");
  expect(mocks.backend).toHaveBeenCalledWith("account.oauth.start", "action", {
    platform: "instagram",
    method: "instagram_unified",
    reconnectId: "instagram:222",
  });
  expect(res.headers.get("set-cookie")).toMatch(/Secure/);
  expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/);
  expect(mocks.guard).not.toHaveBeenCalled();
});
it("keeps Facebook scopes and the optional Page-based Instagram fallback separate", async () => {
  const facebook = new URL(
    (await request("platform=facebook")).headers.get("location")!,
  );
  expect(facebook.searchParams.get("config_id")).toBe("facebook-config");
  expect(facebook.searchParams.get("scope")).toContain("business_management");
  expect(facebook.searchParams.get("scope")).not.toContain("instagram_basic");
  const fallback = new URL(
    (await request("platform=instagram&method=facebook")).headers.get(
      "location",
    )!,
  );
  expect(fallback.searchParams.get("config_id")).toBe("facebook-config");
  expect(fallback.searchParams.get("scope")).toContain("instagram_basic");
  expect(fallback.searchParams.get("scope")).not.toContain("pages_messaging");
  expect(fallback.searchParams.get("auth_type")).toBe("rerequest");
});
it("refuses unauthenticated account authorization without creating a state", async () => {
  mocks.identity.mockResolvedValue(null);
  expect((await request("platform=instagram")).status).toBe(401);
  expect(mocks.backend).not.toHaveBeenCalled();
});
it("does not disguise unavailable direct Instagram login as a Meta or Facebook flow", async () => {
  const target = new URL(
    (
      await request(
        "platform=instagram&method=instagram&reconnect=instagram%3A222",
      )
    ).headers.get("location")!,
  );
  expect(target.pathname).toBe("/account/new");
  expect(target.searchParams.get("error")).toMatch(
    /Direct Instagram login is unavailable/,
  );
  expect(target.searchParams.get("reconnect")).toBe("instagram:222");
  expect(mocks.backend).not.toHaveBeenCalled();
});
it("requires an explicit Facebook choice when Unified Login is unconfigured", async () => {
  vi.stubEnv("META_INSTAGRAM_LOGIN_CONFIG_ID", "");
  const target = new URL(
    (await request("platform=instagram")).headers.get("location")!,
  );
  expect(target.searchParams.get("error")).toMatch(/not configured/);
  expect(mocks.backend).not.toHaveBeenCalled();
  await request("platform=instagram&method=facebook");
  expect(mocks.backend).toHaveBeenCalledWith("account.oauth.start", "action", {
    platform: "instagram",
    method: "facebook",
  });
});

it("binds legacy OAuth state creation to the workspace authorized by the first guard", async () => {
  const { workspaceScope } = await import("../lib/workspace-scope");
  mocks.backend.mockImplementation(async () => {
    expect(workspaceScope.getStore()).toBe("scope-a");
    return { state: "scoped-state" };
  });
  const res = await GET(
    new Request("https://app.example.test/api/meta/connect?platform=instagram"),
  );
  expect(res.status).toBe(307);
  expect(mocks.guard).toHaveBeenCalledOnce();
});
