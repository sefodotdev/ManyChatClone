import { spawn } from "node:child_process";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { testBackend } from "./test-backend.mjs";
import assert from "node:assert/strict";
// Node fetch normalizes Host to the URL host. Use HTTP's explicit Host support
// to emulate the public reverse proxy without contacting any external origin.
function requestLocal(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method: options.method || "GET", headers: options.headers },
      (res) => {
        const chunks = [];
        res.on("data", (data) => chunks.push(data));
        res.on("end", () => {
          const headers = new Headers();
          for (const [name, values] of Object.entries(res.headers))
            for (const value of Array.isArray(values)
              ? values
              : values
                ? [values]
                : [])
              headers.append(name, value);
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode,
              headers,
            }),
          );
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.setTimeout(10000, () =>
      req.destroy(new Error("Isolated channel request timed out.")),
    );
    req.end(options.body);
  });
}
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const local = `http://localhost:${port}`,
  publicOrigin = "https://channels.example.test",
  dir = mkdtempSync(join(tmpdir(), "channel-origin-check-")),
  password = randomBytes(24).toString("hex");
// Disposable Convex data and deliberately unusable provider credentials.
const backend = await testBackend({
  AUTH_PROVIDER: "legacy",
  APP_URL: publicOrigin,
  OWNER_PASSWORD: password,
  META_APP_ID: "fixture-app",
  META_APP_SECRET: "unusable-provider-fixture",
  META_API_VERSION: "v27.0",
  META_LOGIN_CONFIG_ID: "older-saved-user-token-config",
  META_WEBHOOK_VERIFY_TOKEN: "unusable-webhook-fixture",
});
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      ...backend.env,
      NODE_ENV: "production",
      CLERK_SECRET_KEY: "",
    },
    stdio: "ignore",
  },
);
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      if (
        (await requestLocal(local, { signal: AbortSignal.timeout(2000) })).ok
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(ready, "Isolated channel smoke server did not start.");
  const headers = {
    Host: new URL(publicOrigin).host,
    Origin: publicOrigin,
    "Content-Type": "application/json",
  };
  const login = await requestLocal(local + "/api/session", {
    method: "POST",
    headers,
    body: JSON.stringify({ workspace: "owner", password }),
  });
  assert.equal(login.status, 200);
  headers.Cookie = login.headers.get("set-cookie").split(";")[0];
  const before = (await backend.rows("pending")).length;
  const localStart = await requestLocal(
    local + "/api/meta/connect?platform=facebook",
    { redirect: "manual", headers: { Cookie: headers.Cookie } },
  );
  assert.equal(localStart.status, 307);
  assert.equal(
    localStart.headers.get("location"),
    publicOrigin + "/settings/channels/connect/facebook",
  );
  assert.equal(localStart.headers.has("set-cookie"), false);
  assert.equal((await backend.rows("pending")).length, before);
  const unauthorized = await requestLocal(
    local + "/api/meta/connect?platform=facebook",
    { redirect: "manual", headers: { Host: headers.Host } },
  );
  assert.equal(unauthorized.status, 401);
  const screen = await requestLocal(
    local + "/settings/channels/connect/facebook",
    {
      headers,
    },
  );
  assert.equal(screen.status, 200);
  assert.ok(
    (await screen.text()).includes("Manage Accounts"),
    "Disconnected workspace should offer the account connection flow.",
  );
  for (const platform of ["facebook", "instagram"]) {
    const response = await requestLocal(
      local + "/api/meta/connect?platform=" + platform,
      { headers, redirect: "manual" },
    );
    assert.equal(response.status, 307);
    const url = new URL(response.headers.get("location"));
    assert.equal(url.hostname, "www.facebook.com");
    assert.equal(url.searchParams.get("client_id"), "fixture-app");
    assert.equal(
      url.searchParams.get("config_id"),
      "older-saved-user-token-config",
    );
    assert.equal(url.searchParams.get("auth_type"), "rerequest");
    assert.equal(
      url.searchParams.get("override_default_response_type"),
      "true",
    );
    assert.ok(
      url.searchParams.get("scope").split(",").includes("business_management"),
    );
    assert.equal(
      url.searchParams.get("redirect_uri"),
      publicOrigin + "/api/meta/callback",
    );
    assert.ok(
      url.searchParams
        .get("scope")
        .includes(
          platform === "facebook"
            ? "pages_messaging"
            : "instagram_manage_messages",
        ),
    );
    assert.match(response.headers.get("set-cookie"), /Secure/i);
    const state = await backend.record(
      "pending",
      "state:" + url.searchParams.get("state"),
    );
    assert.equal(state.workspace, "owner");
  }
  assert.equal((await backend.rows("jobs")).length, 0);
  console.log(
    "Channel smoke passed: localhost redirects before state creation, public-host authentication, configured connection UI, both scoped Meta authorization URLs and secure workspace-bound state cookies. No provider requests or sends.",
  );
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) =>
    child.exitCode !== null || child.signalCode !== null
      ? resolve()
      : child.once("exit", resolve),
  );
  await backend.close();
  rmSync(dir, { recursive: true, force: true });
}
