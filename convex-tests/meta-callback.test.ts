import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  backend: vi.fn(),
  identity: vi.fn(),
  workspace: vi.fn(),
  cookies: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) =>
      mocks.cookies.has(key) ? { value: mocks.cookies.get(key) } : undefined,
  }),
}));
vi.mock("@/lib/auth", () => ({
  clerkIdentity: mocks.identity,
  currentWorkspace: mocks.workspace,
}));
vi.mock("@/lib/backend", () => ({
  backend: mocks.backend,
  backendError: () =>
    Response.json(
      { error: "Connection cancelled. Please try again." },
      { status: 502 },
    ),
}));
import { GET } from "../app/api/meta/callback/route";
beforeEach(() => {
  vi.stubEnv("APP_URL", "https://app.example.test");
  mocks.cookies.clear();
  mocks.cookies.set("mc_oauth", "owned-state");
  mocks.cookies.set("mc_account_oauth", "1");
  mocks.cookies.set("mc_oauth_platform", "instagram");
  mocks.identity.mockResolvedValue("alice");
  mocks.workspace.mockResolvedValue({ id: "scope-a", name: "A", slug: "a" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const callback = () =>
  GET(
    new Request(
      "https://app.example.test/api/meta/callback?state=owned-state&code=fresh-code",
    ),
  );
it("opens the connected Instagram workspace immediately after consent", async () => {
  mocks.backend.mockResolvedValue({
    platform: "instagram",
    count: 1,
    warnings: [],
    connected: true,
  });
  const res = await callback();
  expect(res.headers.get("location")).toBe("https://app.example.test/");
  expect(res.headers.get("set-cookie")).toContain("mc_oauth_platform=;");
});
it("keeps Facebook on the Page picker after consent", async () => {
  mocks.backend.mockResolvedValue({
    platform: "facebook",
    count: 3,
    warnings: [],
  });
  const target = new URL((await callback()).headers.get("location")!);
  expect(target.pathname).toBe("/account/new");
  expect(target.searchParams.get("platform")).toBe("facebook");
  expect(target.searchParams.get("authorized")).toBe("1");
});
it("returns Business Suite Instagram grants to the account picker", async () => {
  mocks.backend.mockResolvedValue({
    platform: "instagram",
    count: 3,
    warnings: [],
    chooseAccount: true,
  });
  const target = new URL((await callback()).headers.get("location")!);
  expect(target.pathname).toBe("/account/new");
  expect(target.searchParams.get("platform")).toBe("instagram");
  expect(target.searchParams.get("method")).toBe("facebook");
  expect(target.searchParams.get("authorized")).toBe("1");
});
it("returns failures to Instagram onboarding and clears the expired OAuth context", async () => {
  mocks.backend.mockRejectedValue(new Error("cancelled"));
  const res = await callback();
  const target = new URL(res.headers.get("location")!);
  expect(target.searchParams.get("platform")).toBe("instagram");
  expect(target.searchParams.get("error")).toMatch(/cancelled/);
  expect(res.headers.get("set-cookie")).toContain("mc_oauth_platform=;");
});

it("retains the selected workspace through legacy callback exchange", async () => {
  const { workspaceScope } = await import("../lib/workspace-scope");
  mocks.cookies.delete("mc_account_oauth");
  mocks.backend.mockImplementation(async () => {
    expect(workspaceScope.getStore()).toBe("scope-a");
    return { key: "scoped-pages" };
  });
  const res = await callback();
  expect(res.headers.get("location")).toBe(
    "https://app.example.test/settings/channels?choose=1",
  );
  expect(mocks.workspace).toHaveBeenCalledOnce();
});
