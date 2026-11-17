import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, createCipheriv } from "node:crypto";
import { createServer } from "node:net";
import { startLocalConvex } from "./local-convex.mjs";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const origin = `http://localhost:${port}`,
  dir = mkdtempSync(join(tmpdir(), "manychat-smoke-"));
const password = randomBytes(24).toString("hex"),
  verify = randomBytes(24).toString("hex");
const encryptionKey = randomBytes(32).toString("hex");
const settings = {
  AUTH_PROVIDER: "legacy",
  APP_URL: origin,
  OWNER_PASSWORD: password,
  SESSION_SECRET: randomBytes(32).toString("hex"),
  BACKEND_GATEWAY_SECRET: randomBytes(32).toString("hex"),
  TOKEN_ENCRYPTION_KEY: encryptionKey,
  ALLOW_SIGNUP: "true",
  META_APP_ID: "",
  META_APP_SECRET: randomBytes(32).toString("hex"),
  META_WEBHOOK_VERIFY_TOKEN: verify,
  DELIVERY_MODE: "disabled",
  APP_ENVIRONMENT: "test",
  MIGRATION_MODE: "import",
};
const local = await startLocalConvex(settings);
let batch = 0;
const seed = async (table, rows) =>
  local.run("migration:importBatch", {
    batch: `smoke-${++batch}`,
    digest: "isolated-fixture",
    table,
    rows,
  });
const record = (table, id) => local.query("migration:record", { table, id });
await seed("workspaces", [
  {
    id: "owner",
    slug: "owner",
    name: "My workspace",
    salt: "",
    password_hash: "",
    created: new Date().toISOString(),
  },
]);
const child = spawn(process.execPath, ["scripts/run.mjs", "start"], {
  env: {
    ...process.env,
    ...settings,
    CONVEX_URL: local.url,
    NEXT_PUBLIC_CONVEX_URL: local.url,
    NODE_ENV: "production",
    PORT: String(port),
    CLERK_SECRET_KEY: "",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (data) => {
    output = (output + data).slice(-12000);
  });
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(origin);
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, "Production server did not start.");
  assert.match(await (await fetch(origin)).text(), /Workspace password/);
  assert.equal((await fetch(`${origin}/api/automations`)).status, 401);
  const bad = await fetch(`${origin}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ password: "incorrect" }),
  });
  assert.equal(bad.status, 401);
  const login = await fetch(`${origin}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  const headers = {
    Cookie: cookie.split(";")[0],
    "Content-Type": "application/json",
    Origin: origin,
  };
  const countResponse = await fetch(`${origin}/api/contacts?count=1`, {
    headers,
  });
  const selectionResponse = await fetch(`${origin}/api/rpc/currentWorkspace`, {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.equal(selectionResponse.status, 200);
  assert.equal((await selectionResponse.json()).id, "owner");
  assert.equal(countResponse.status, 200);
  assert.deepEqual(await countResponse.json(), { total: 0 });
  const logsResponse = await fetch(
    `${origin}/api/operations?view=logs&action=contacts.export`,
    { headers },
  );
  // Export records an audit entry; the legacy logs URL must keep its meaning
  // through the typed operation adapter instead of returning deliveries.
  await fetch(`${origin}/api/contacts?format=csv`, { headers });
  const auditResponse = await fetch(
    `${origin}/api/operations?view=logs&action=contacts.export`,
    { headers },
  );
  assert.equal(logsResponse.status, 200);
  assert.equal(auditResponse.status, 200);
  const audit = await auditResponse.json();
  assert.ok(audit.logs.some((entry) => entry.action === "contacts.export"));
  assert.deepEqual(audit.activity, []);
  assert.match(countResponse.headers.get("cache-control"), /no-store/);
  for (const method of ["GET", "POST"]) {
    const mismatched = await fetch(`${origin}/api/settings`, {
      method,
      headers: { ...headers, "X-Workspace-Id": "another-workspace" },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
    assert.equal(
      mismatched.status,
      403,
      "Legacy sessions cannot select an unauthorized workspace",
    );
  }
  const fontResponse = await fetch(`${origin}/fonts/InterVariable.woff2`);
  assert.equal(fontResponse.status, 200);
  assert.match(
    fontResponse.headers.get("cache-control"),
    /public, max-age=86400/,
  );
  assert.equal(
    (await fetch(`${origin}/api/account/channels`, { headers })).status,
    401,
    "Legacy workspace credentials must not grant account-level access",
  );
  assert.equal(
    (
      await fetch(`${origin}/api/account/channels`, {
        method: "POST",
        headers,
        body: JSON.stringify({ assetId: "foreign" }),
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${origin}/api/account/channels`, {
        method: "POST",
        headers: { ...headers, Origin: "https://untrusted.invalid" },
        body: JSON.stringify({ assetId: "foreign" }),
      })
    ).status,
    403,
  );
  assert.deepEqual(
    await (await fetch(`${origin}/api/automations`, { headers })).json(),
    [],
  );
  const payload = {
    name: "Smoke test",
    platform: "instagram",
    channelId: "",
    postId: "",
    trigger: "keywords",
    keywords: ["LINK"],
    publicReply: "Sent a DM!",
    dm: "Here is the link.",
    link: "https://example.com",
    status: "draft",
  };
  const create = await fetch(`${origin}/api/automations`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  assert.equal(create.status, 200);
  const saved = await create.json();
  assert.ok(saved.id);
  const list = await (
    await fetch(`${origin}/api/automations`, { headers })
  ).json();
  assert.equal(list[0].name, "Smoke test");
  const active = await fetch(`${origin}/api/automations`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...saved, status: "active" }),
  });
  assert.equal(active.status, 409);
  const forged = await fetch(`${origin}/api/automations`, {
    method: "POST",
    headers: { ...headers, Origin: "https://wrong.example" },
    body: JSON.stringify(payload),
  });
  assert.equal(forged.status, 403);
  assert.equal(
    (await fetch(`${origin}/api/meta/webhook`, { method: "POST", body: "{}" }))
      .status,
    401,
  );
  const challenge = await fetch(
    `${origin}/api/meta/webhook?hub.mode=subscribe&hub.verify_token=${verify}&hub.challenge=verified`,
  );
  assert.equal(await challenge.text(), "verified");
  const connect = await fetch(`${origin}/api/meta/connect?platform=instagram`, {
    headers,
    redirect: "manual",
  });
  assert.equal(connect.status, 307);
  assert.match(connect.headers.get("location"), /settings\/channels\?setup=1/);
  assert.deepEqual(
    await (await fetch(`${origin}/api/stats`, { headers })).json(),
    { sentDm: 0, sentReply: 0 },
  );
  assert.equal(
    (await fetch(`${origin}/api/session`, { method: "DELETE", headers }))
      .status,
    200,
  );
  assert.equal(
    (await fetch(`${origin}/api/automations`, { headers })).status,
    401,
  );
  const signup = async (workspace) => {
    const response = await fetch(`${origin}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ mode: "register", workspace, password }),
    });
    assert.equal(response.status, 200, await response.text());
    return {
      "Content-Type": "application/json",
      Origin: origin,
      Cookie: response.headers.get("set-cookie").split(";")[0],
    };
  };
  const alpha = await signup("test-alpha"),
    beta = await signup("test-beta");
  for (const path of ["/api/settings", "/api/rpc/settings"]) {
    assert.equal(
      (
        await fetch(`${origin}${path}`, {
          method: path.includes("/rpc/") ? "POST" : "GET",
          headers: { ...alpha, "X-Workspace-Id": "unrelated-workspace" },
          ...(path.includes("/rpc/") ? { body: "{}" } : {}),
        })
      ).status,
      403,
      "Explicit scope requires membership at both web entry points",
    );
  }
  const aCreate = await fetch(`${origin}/api/automations`, {
    method: "POST",
    headers: alpha,
    body: JSON.stringify({ ...payload, name: "Alpha only" }),
  });
  assert.equal(aCreate.status, 200);
  const aRule = await aCreate.json();
  assert.deepEqual(
    await (await fetch(`${origin}/api/automations`, { headers: beta })).json(),
    [],
  );
  assert.equal(
    (
      await fetch(`${origin}/api/automations`, {
        method: "POST",
        headers: beta,
        body: JSON.stringify({ ...aRule, name: "Stolen" }),
      })
    ).status,
    404,
  );
  await fetch(`${origin}/api/automations?id=${aRule.id}`, {
    method: "DELETE",
    headers: beta,
  });
  assert.equal(
    (
      await (
        await fetch(`${origin}/api/automations`, { headers: alpha })
      ).json()
    )[0].name,
    "Alpha only",
  );
  const duplicate = await fetch(`${origin}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      mode: "register",
      workspace: "test-alpha",
      password,
    }),
  });
  assert.equal(duplicate.status, 409);
  const reserved = await fetch(`${origin}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ mode: "register", workspace: "owner", password }),
  });
  assert.equal(reserved.status, 400);
  const ws = await local.query("api:legacyRead", { slug: "test-alpha" });
  assert.notEqual(ws.password_hash, password);
  const fakeChannel = {
    id: "instagram:fake-page",
    platform: "instagram",
    accountId: "fake-page",
    pageId: "fake-page",
    name: "Alpha account",
    username: "alpha",
    connectedAt: new Date().toISOString(),
  };
  await seed("channels", [
    {
      id: fakeChannel.id,
      workspace: ws.id,
      pageId: fakeChannel.pageId,
      data: fakeChannel,
      token: "never-use-this-test-token",
    },
  ]);
  const invalidChannelAction = await fetch(`${origin}/api/channels`, {
    method: "POST",
    headers: alpha,
    body: JSON.stringify({ id: fakeChannel.id, action: "typo" }),
  });
  assert.equal(invalidChannelAction.status, 400);
  assert.notEqual(
    (await record("channels", fakeChannel.id)).data.enabled,
    false,
    "Unknown legacy commands must not disable an account",
  );
  await seed("jobs", [
    {
      id: "alpha-delivery",
      workspace: ws.id,
      data: {
        automationId: aRule.id,
        channelId: fakeChannel.id,
        automationName: "Alpha only",
        action: "dm",
        platform: "instagram",
        username: "Test",
        comment: "LINK",
      },
      status: "sent",
      attempts: 0,
      due: Date.now(),
      created: new Date().toISOString(),
      error: "",
      automationId: aRule.id,
      channelId: fakeChannel.id,
    },
  ]);
  assert.equal(
    (await (await fetch(`${origin}/api/channels`, { headers: alpha })).json())
      .length,
    1,
  );
  assert.deepEqual(
    await (await fetch(`${origin}/api/channels`, { headers: beta })).json(),
    [],
  );
  assert.equal(
    (
      await fetch(
        `${origin}/api/channels?media=${encodeURIComponent(fakeChannel.id)}`,
        { headers: beta },
      )
    ).status,
    404,
  );
  await fetch(
    `${origin}/api/channels?id=${encodeURIComponent(fakeChannel.id)}`,
    { method: "DELETE", headers: beta },
  );
  assert.ok(await record("channels", fakeChannel.id));
  assert.equal(
    (await (await fetch(`${origin}/api/activity`, { headers: alpha })).json())
      .length,
    1,
  );
  assert.deepEqual(
    await (await fetch(`${origin}/api/activity`, { headers: beta })).json(),
    [],
  );
  assert.equal(
    (await (await fetch(`${origin}/api/stats`, { headers: alpha })).json())
      .sentDm,
    1,
  );
  assert.equal(
    (await (await fetch(`${origin}/api/stats`, { headers: beta })).json())
      .sentDm,
    0,
  );
  const iv = randomBytes(12),
    cipher = createCipheriv(
      "aes-256-gcm",
      Buffer.from(encryptionKey, "hex"),
      iv,
    ),
    blob = Buffer.concat([
      cipher.update(
        JSON.stringify({
          platform: "instagram",
          pages: [
            {
              id: "authorized-page",
              name: "Alpha Page",
              token: "private-test-token",
            },
          ],
        }),
      ),
      cipher.final(),
    ]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), blob]).toString(
    "base64url",
  );
  const credential = {
    gateway: settings.BACKEND_GATEWAY_SECRET,
    session: createHmac("sha256", settings.SESSION_SECRET)
      .update(alpha.Cookie.split("=").slice(1).join("="))
      .digest("hex"),
  };
  const { key: pagesKey } = await local.client.mutation(
    "api:integrationUpdate",
    { kind: "savePages", body: { workspace: ws.id, data: sealed }, credential },
  );
  const aPages = await fetch(`${origin}/api/meta/pages`, {
    headers: { ...alpha, Cookie: alpha.Cookie + "; mc_pages=" + pagesKey },
  });
  assert.equal(aPages.status, 200);
  const choices = await aPages.json();
  assert.equal(choices.pages[0].id, "authorized-page");
  assert.ok(!JSON.stringify(choices).includes("private-test-token"));
  const bPages = await fetch(`${origin}/api/meta/pages`, {
    headers: { ...beta, Cookie: beta.Cookie + "; mc_pages=" + pagesKey },
  });
  assert.equal(bPages.status, 410);
  const { state: alphaState } = await local.client.mutation(
    "api:integrationUpdate",
    { kind: "state", body: { platform: "instagram" }, credential },
  );
  const wrongState = await fetch(
    `${origin}/api/meta/callback?state=${alphaState}&error=access_denied`,
    {
      headers: { ...beta, Cookie: beta.Cookie + "; mc_oauth=" + alphaState },
      redirect: "manual",
    },
  );
  assert.equal(wrongState.status, 307);
  assert.ok(await record("pending", `state:${alphaState}`));
  const ownState = await fetch(
    `${origin}/api/meta/callback?state=${alphaState}&error=access_denied`,
    {
      headers: { ...alpha, Cookie: alpha.Cookie + "; mc_oauth=" + alphaState },
      redirect: "manual",
    },
  );
  assert.equal(ownState.status, 307);
  assert.ok(!(await record("pending", `state:${alphaState}`)));

  // Every newly introduced surface is protected and workspace scoped.
  const requestJson = async (
    path,
    auth,
    body,
    method = body === undefined ? "GET" : "POST",
  ) =>
    fetch(`${origin}${path}`, {
      method,
      headers: auth,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  for (const path of [
    "/api/contacts",
    "/api/tags",
    "/api/folders",
    "/api/settings",
    "/api/operations",
    "/api/templates",
  ]) {
    assert.equal(
      (await fetch(`${origin}${path}`)).status,
      401,
      path + " unauthenticated",
    );
    assert.equal(
      (await requestJson(path, alpha, null)).status,
      400,
      path + " invalid payload",
    );
  }
  const alphaTag = await (
    await requestJson("/api/tags", alpha, { name: "Alpha tag" })
  ).json();
  assert.deepEqual(await (await requestJson("/api/tags", beta)).json(), []);
  const alphaFolder = await (
    await requestJson("/api/folders", alpha, { name: "Alpha folder" })
  ).json();
  assert.equal(
    (
      await requestJson("/api/folders", beta, {
        ...alphaFolder,
        name: "Hijacked",
      })
    ).status,
    404,
  );
  assert.deepEqual(await (await requestJson("/api/folders", beta)).json(), []);
  await seed("contacts", [
    {
      id: "alpha-contact",
      workspace: ws.id,
      platform: "instagram",
      account_id: fakeChannel.accountId,
      author_id: "alpha-person",
      name: "Alpha contact",
      subscription: "unknown",
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
    },
  ]);
  assert.equal(
    (await (await requestJson("/api/contacts?count=1", alpha)).json()).total,
    1,
  );
  assert.equal(
    (await (await requestJson("/api/contacts?count=1", beta)).json()).total,
    0,
  );
  assert.equal(
    (await requestJson("/api/contacts?id=alpha-contact", beta)).status,
    404,
  );
  assert.equal(
    (
      await requestJson("/api/contacts", beta, {
        id: "alpha-contact",
        tagId: alphaTag.id,
        remove: false,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await requestJson("/api/contacts", alpha, {
        id: "alpha-contact",
        tagId: alphaTag.id,
        remove: false,
      })
    ).status,
    200,
  );
  assert.equal(
    (await (await requestJson("/api/contacts?id=alpha-contact", alpha)).json())
      .contact.tags[0].name,
    "Alpha tag",
  );
  const alphaCsv = await requestJson("/api/contacts?format=csv", alpha);
  assert.match(alphaCsv.headers.get("content-type"), /text\/csv/);
  assert.ok((await alphaCsv.text()).includes("Alpha contact"));
  assert.ok(
    !(
      await (await requestJson("/api/contacts?format=csv", beta)).text()
    ).includes("Alpha contact"),
  );
  const alphaSettings = {
    name: "Alpha workspace",
    timezone: "Africa/Cairo",
    collapsedNav: true,
  };
  assert.equal(
    (await requestJson("/api/settings", alpha, alphaSettings)).status,
    200,
  );
  assert.deepEqual(
    await (await requestJson("/api/settings", alpha)).json(),
    alphaSettings,
  );
  assert.notEqual(
    (await (await requestJson("/api/settings", beta)).json()).name,
    alphaSettings.name,
  );
  assert.equal(
    (
      await requestJson("/api/settings", alpha, {
        ...alphaSettings,
        timezone: "invalid/zone",
      })
    ).status,
    400,
  );
  assert.equal(
    (await requestJson(`/api/automations?id=${aRule.id}`, beta)).status,
    404,
  );
  assert.equal(
    (
      await requestJson("/api/channels", beta, {
        id: fakeChannel.id,
        action: "disable",
      })
    ).status,
    404,
  );
  assert.equal((await fetch(`${origin}/api/readiness`)).status, 401);
  const betaReadiness = await (
    await requestJson("/api/readiness", beta)
  ).json();
  assert.equal(betaReadiness.evidence.accepted, 0);
  assert.equal(betaReadiness.channels.length, 0);
  assert.equal(
    (await requestJson("/api/operations?status=bad", alpha)).status,
    400,
  );
  assert.equal(
    (await requestJson("/api/automations?view=library&page=bad", alpha)).status,
    400,
  );
  const betaLibrary = await (
    await requestJson("/api/automations?view=library&search=Alpha", beta)
  ).json();
  assert.equal(betaLibrary.total, 0);
  assert.equal(
    (
      await requestJson(
        "/api/automations",
        beta,
        {
          id: aRule.id,
          action: "rename",
          name: "Stolen metadata",
          expectedVersion: aRule.draftVersion,
        },
        "PATCH",
      )
    ).status,
    404,
  );
  const installation = await requestJson("/api/templates", alpha, {
    templateId: "guide",
    platform: "instagram",
    name: "Installed Alpha guide",
    keyword: "GUIDE",
    link: "https://example.com/guide",
    channelId: "",
  });
  assert.equal(installation.status, 200);
  const installed = await installation.json();
  assert.equal(installed.automation.status, "draft");
  assert.equal(installed.automation.published, undefined);
  assert.deepEqual(
    await (await requestJson("/api/templates", beta)).json(),
    [],
  );
  assert.equal(
    (
      await requestJson("/api/operations", beta, {
        action: "cancel",
        ids: ["alpha-delivery"],
      })
    ).status,
    409,
  );
  const betaOps = await (await requestJson("/api/operations", beta)).json();
  assert.equal(betaOps.queue.length, 0);
  assert.equal(betaOps.activity.length, 0);
  assert.ok(!JSON.stringify(betaOps).includes("Alpha tag"));
  assert.equal(
    (
      await requestJson("/api/operations", beta, {
        id: "alpha-delivery",
        outcome: "sent",
        note: "Cannot review another workspace",
      })
    ).status,
    409,
  );
  assert.equal(
    (await fetch(`${origin}/automation/${aRule.id}`, { headers: beta })).status,
    200,
  ); // UI shows unavailable without leaking data.
  const betaFlowHtml = await (
    await fetch(`${origin}/automation/${aRule.id}`, { headers: beta })
  ).text();
  assert.ok(!betaFlowHtml.includes("Alpha only"));
  assert.equal(
    (await fetch(`${origin}/unknown-destination`, { headers: alpha })).status,
    404,
  );
  const legacy = await fetch(`${origin}/?view=automation`, {
    headers: alpha,
    redirect: "manual",
  });
  assert.equal(legacy.status, 307);
  assert.equal(
    new URL(legacy.headers.get("location"), origin).pathname,
    "/automation",
  );
  await fetch(`${origin}/api/session`, { method: "DELETE", headers: alpha });
  assert.equal(
    (await fetch(`${origin}/api/automations`, { headers: alpha })).status,
    401,
  );
  const relogin = await fetch(`${origin}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ workspace: "test-alpha", password }),
  });
  assert.equal(relogin.status, 200);
  console.log(
    "Production smoke passed: isolated signup/login, cross-workspace read/update/delete protection, OAuth state and Page-choice isolation, private delivery statistics, contact/tag/folder/settings/revision/operations/CSV/readiness/catalog/library-metadata isolation, malformed input handling, deep links, password hashing, and logout. Also verified: password login, protected APIs, draft persistence, activation guard, CSRF, webhook verification, missing-configuration redirect, statistics, and logout.",
  );
} catch (error) {
  console.error(output);
  throw error;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    child.once("exit", resolve);
    setTimeout(resolve, 3000).unref();
  });
  await local.close();
  rmSync(dir, { recursive: true, force: true });
}
