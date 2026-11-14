import test from "node:test";
import assert from "node:assert/strict";
import {
  discoverPages,
  redactProviderError,
  safeProfilePicture,
} from "../lib/meta";
import { discoverInstagramAccounts } from "../lib/instagram-unified";

test("Meta discovery reconciles granted Pages omitted from the accounts edge", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = new URL(String(input));
      assert.equal(url.origin, "https://graph.facebook.com");
      assert.ok(!init?.method || init.method === "GET");
      calls.push(url.pathname);
      if (url.pathname.endsWith("/debug_token")) {
        assert.equal(url.searchParams.get("input_token"), "user-token");
        assert.equal(
          (init?.headers as Record<string, string>).Authorization,
          "Bearer fixture-app|fixture-secret",
        );
        return Response.json({
          data: {
            app_id: "fixture-app",
            is_valid: true,
            scopes: ["pages_show_list"],
            granular_scopes: [
              {
                scope: "pages_show_list",
                target_ids: ["1", "2", "3", "4", "5", "https://evil.test"],
              },
              { scope: "pages_manage_metadata", target_ids: ["3"] },
              { scope: "instagram_basic", target_ids: ["999"] },
            ],
          },
        });
      }
      if (url.pathname.endsWith("/me/accounts")) {
        if (url.searchParams.get("after")) {
          assert.equal(url.searchParams.get("after"), "next cursor");
          return Response.json({
            data: [
              { id: "1", name: "Duplicate", access_token: "page-1" },
              { id: "2", name: "No token" },
            ],
          });
        }
        return Response.json({
          data: [{ id: "1", name: "First", access_token: "page-1" }],
          paging: {
            next: "https://evil.test/never-follow",
            cursors: { after: "next cursor" },
          },
        });
      }
      if (url.pathname.endsWith("/2"))
        return Response.json({
          id: "2",
          name: "Restored token",
          access_token: "page-2",
        });
      if (url.pathname.endsWith("/3"))
        return Response.json({
          id: "3",
          name: "Business Page",
          access_token: "page-3",
          instagram_business_account: { id: "ig-3", username: "brand" },
        });
      if (url.pathname.endsWith("/4"))
        return Response.json(
          { error: { code: 200, message: "Missing task" } },
          { status: 403 },
        );
      if (url.pathname.endsWith("/5"))
        return Response.json({ id: "5", name: "Still no Page token" });
      throw new Error(`Unexpected lookup ${url.pathname}`);
    },
  );
  const result = await discoverPages("user-token");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    ["1", "2", "3"],
  );
  assert.equal(result.pages[2].instagram?.username, "brand");
  assert.equal(calls.filter((p) => p.endsWith("/3")).length, 1);
  assert.ok(!calls.some((p) => p.endsWith("/999")));
  assert.match(result.warnings.join(" "), /business access/);
  assert.match(result.warnings.join(" "), /2 selected Pages/);
  assert.doesNotMatch(
    result.warnings.join(" "),
    /user-token|fixture-secret|page-3/,
  );
});

test("grant inspection failures preserve available Pages with an explicit warning", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  t.mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    return url.pathname.endsWith("/debug_token")
      ? Response.json({ error: { code: 200 } }, { status: 403 })
      : Response.json({
          data: [{ id: "1", name: "Available", access_token: "page-token" }],
        });
  });
  const result = await discoverPages("user-token");
  assert.equal(result.pages.length, 1);
  assert.match(result.warnings.join(" "), /could not verify/);
});

test("token inspection parameters are redacted from provider errors", () => {
  assert.equal(
    redactProviderError("input_token=sensitive&access_token=secret"),
    "input_token=[redacted]&access_token=[redacted]",
  );
});

test("account pictures never expose access tokens or unsafe image URLs", () => {
  assert.equal(
    safeProfilePicture("https://images.example.test/photo.jpg"),
    "https://images.example.test/photo.jpg",
  );
  for (const url of [
    "http://images.example.test/photo.jpg",
    "javascript:alert(1)",
    "https://user:password@images.example.test/photo.jpg",
    "https://images.example.test/photo.jpg?access_token=private",
    "https://images.example.test/photo.jpg?appsecret_proof=private",
  ])
    assert.equal(safeProfilePicture(url), undefined);
});

test("connection permission evidence respects each Page's granular grant", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  t.mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/debug_token"))
      return Response.json({
        data: {
          app_id: "fixture-app",
          is_valid: true,
          scopes: [
            "business_management",
            "pages_manage_metadata",
            "pages_messaging",
          ],
          granular_scopes: [{ scope: "pages_messaging", target_ids: ["1"] }],
        },
      });
    assert.match(url.pathname, /me\/accounts$/);
    return Response.json({
      data: [
        { id: "1", name: "Granted", access_token: "test-token-1" },
        {
          id: "2",
          name: "Not granted messaging",
          access_token: "test-token-2",
        },
      ],
    });
  });
  const { pages } = await discoverPages("test-user-token");
  assert.ok(
    pages
      .find((page) => page.id === "1")!
      .permissions?.includes("pages_messaging"),
  );
  assert.ok(
    !pages
      .find((page) => page.id === "2")!
      .permissions?.includes("pages_messaging"),
  );
  assert.ok(
    pages.every((page) => page.permissions?.includes("pages_manage_metadata")),
  );
});

test("business discovery restores all 24 Pages and 20 linked Instagram accounts for a fresh grant", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  const pages = Array.from({ length: 24 }, (_, index) => ({
    id: String(index + 1),
    name: `Page ${index + 1}`,
    access_token: `private-page-${index + 1}`,
    ...(index < 20
      ? {
          instagram_business_account: {
            id: String(index + 101),
            username: `brand${index + 1}`,
          },
        }
      : {}),
  }));
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = new URL(String(input));
      assert.equal(url.origin, "https://graph.facebook.com");
      assert.equal(init?.method, "GET");
      if (url.pathname.endsWith("/debug_token"))
        return Response.json({
          data: {
            app_id: "fixture-app",
            is_valid: true,
            scopes: [
              "business_management",
              "pages_show_list",
              "instagram_basic",
            ],
            granular_scopes: [
              { scope: "pages_show_list", target_ids: pages.map((p) => p.id) },
            ],
          },
        });
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer new-user-token",
      );
      if (url.pathname.endsWith("/me/accounts"))
        return Response.json({ data: pages.slice(0, 2) });
      if (url.pathname.endsWith("/me/businesses")) {
        if (url.searchParams.has("after")) {
          assert.equal(url.searchParams.get("after"), "business cursor");
          return Response.json({ data: [{ id: "501" }] });
        }
        return Response.json({
          data: [{ id: "500" }],
          paging: {
            next: "https://evil.test/never-follow",
            cursors: { after: "business cursor" },
          },
        });
      }
      if (url.pathname.endsWith("/500/owned_pages")) {
        if (url.searchParams.has("after")) {
          assert.equal(url.searchParams.get("after"), "page cursor");
          return Response.json({ data: pages.slice(12) });
        }
        return Response.json({
          data: pages.slice(2, 12),
          paging: {
            next: "https://evil.test/never-follow",
            cursors: { after: "page cursor" },
          },
        });
      }
      if (url.pathname.endsWith("/501/client_pages"))
        return Response.json({
          data: [
            pages[0],
            {
              id: "999",
              name: "Business asset outside the Page grant",
              access_token: "must-not-use",
            },
          ],
        });
      if (/\/50[01]\/(owned_pages|client_pages)$/.test(url.pathname))
        return Response.json({ data: [] });
      throw Error(`Unexpected endpoint ${url.pathname}`);
    },
  );
  const result = await discoverPages("new-user-token");
  assert.equal(result.pages.length, 24);
  assert.equal(result.pages.filter((p) => p.instagram).length, 20);
  assert.equal(new Set(result.pages.map((p) => p.id)).size, 24);
  assert.ok(!result.pages.some((p) => p.id === "999"));
  assert.deepEqual(result.warnings, []);
});

test("partial business discovery retains Pages already loaded and reports incomplete results", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  t.mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/debug_token"))
      return Response.json({
        data: {
          app_id: "fixture-app",
          is_valid: true,
          scopes: ["business_management", "pages_show_list"],
        },
      });
    if (url.pathname.endsWith("/me/accounts"))
      return Response.json({
        data: [
          {
            id: "1",
            name: "Direct Page",
            access_token: "private-1",
          },
        ],
      });
    if (url.pathname.endsWith("/me/businesses"))
      return Response.json({ data: [{ id: "500" }] });
    if (url.pathname.endsWith("/owned_pages") && !url.searchParams.has("after"))
      return Response.json({
        data: [
          { id: "2", name: "Business Page", access_token: "private-2" },
          { id: "3", name: "No usable Page credential" },
        ],
        paging: { next: "https://evil.test", cursors: { after: "next" } },
      });
    return Response.json(
      { error: { code: 200, message: "private error" } },
      { status: 403 },
    );
  });
  const result = await discoverPages("private-user");
  assert.deepEqual(
    result.pages.map((p) => p.id),
    ["1", "2"],
  );
  assert.match(
    result.warnings.join(" "),
    /business Pages could not be checked/,
  );
  assert.match(result.warnings.join(" "), /1 selected Page/);
  assert.doesNotMatch(result.warnings.join(" "), /private/);
});

test("Unified Login respects granular Instagram grants and bounds repeated provider cursors", async (t) => {
  const before = { ...process.env };
  Object.assign(process.env, {
    META_API_VERSION: "v27.0",
    META_APP_ID: "fixture-app",
    META_APP_SECRET: "fixture-secret",
  });
  t.after(() => {
    for (const key of Object.keys(process.env))
      if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  let listings = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://graph.facebook.com");
    if (url.pathname.endsWith("/debug_token"))
      return Response.json({
        data: {
          app_id: "fixture-app",
          is_valid: true,
          scopes: [
            "instagram_basic",
            "instagram_manage_comments",
            "instagram_manage_messages",
          ],
          granular_scopes: [
            { scope: "instagram_manage_messages", target_ids: ["222"] },
          ],
        },
      });
    if (url.pathname.endsWith("/me"))
      return Response.json({ client_business_id: "500" });
    if (url.pathname.endsWith("/assigned_instagram_accounts")) {
      listings++;
      return Response.json({
        data: [
          { id: "222", username: "granted" },
          { id: "333", username: "not_granted_messaging" },
        ],
        paging: {
          next: "https://evil.test",
          cursors: { after: "repeated" },
        },
      });
    }
    assert.ok(url.pathname.endsWith("/222"));
    return Response.json({ error: { code: 200 } }, { status: 403 });
  });
  const result = await discoverInstagramAccounts(
    "private-system-token",
    "saved-config",
  );
  assert.deepEqual(
    result.items.map((a) => a.accountId),
    ["222"],
  );
  assert.equal(result.items[0].username, "granted");
  assert.equal(listings, 2);
  assert.match(result.warnings.join(" "), /lack the required permissions/);
  assert.match(result.warnings.join(" "), /could not be fully loaded/);
  assert.doesNotMatch(
    result.warnings.join(" "),
    /private-system-token|fixture-secret/,
  );
});
