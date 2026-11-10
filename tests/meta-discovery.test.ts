import test from "node:test";
import assert from "node:assert/strict";
import {
  discoverPages,
  redactProviderError,
  safeProfilePicture,
} from "../lib/meta";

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
