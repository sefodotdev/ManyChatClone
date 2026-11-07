import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, createCipheriv } from "node:crypto";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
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
const child = spawn(process.execPath, ["scripts/run.mjs", "start"], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    APP_URL: origin,
    DATABASE_PATH: join(dir, "test.sqlite"),
    OWNER_PASSWORD: password,
    SESSION_SECRET: randomBytes(32).toString("hex"),
    TOKEN_ENCRYPTION_KEY: encryptionKey,
    ALLOW_SIGNUP: "true",
    META_APP_ID: "",
    META_APP_SECRET: randomBytes(32).toString("hex"),
    META_WEBHOOK_VERIFY_TOKEN: verify,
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
  assert.match(connect.headers.get("location"), /view=channels&setup=1/);
  assert.deepEqual(
    await (await fetch(`${origin}/api/stats`, { headers })).json(),
    { sentDm: 0, sentReply: 0, byAutomation: {} },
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
  const inspect = new DatabaseSync(join(dir, "test.sqlite"));
  inspect.exec("PRAGMA busy_timeout=5000");
  const ws = inspect
    .prepare("SELECT id,password_hash FROM workspaces WHERE slug='test-alpha'")
    .get();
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
  inspect
    .prepare("INSERT INTO channels(id,data,token,workspace) VALUES(?,?,?,?)")
    .run(
      fakeChannel.id,
      JSON.stringify(fakeChannel),
      "never-use-this-test-token",
      ws.id,
    );
  inspect
    .prepare(
      "INSERT INTO jobs(id,data,status,due,created,workspace) VALUES(?,?,'sent',?,?,?)",
    )
    .run(
      "alpha-delivery",
      JSON.stringify({
        automationId: aRule.id,
        automationName: "Alpha only",
        action: "dm",
        platform: "instagram",
        username: "Test",
        comment: "LINK",
      }),
      Date.now(),
      new Date().toISOString(),
      ws.id,
    );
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
  assert.ok(
    inspect.prepare("SELECT id FROM channels WHERE id=?").get(fakeChannel.id),
  );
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
  inspect
    .prepare("INSERT INTO pending(id,data,expires,workspace) VALUES(?,?,?,?)")
    .run("pages:test-isolation", sealed, Date.now() + 600000, ws.id);
  const aPages = await fetch(`${origin}/api/meta/pages`, {
    headers: { ...alpha, Cookie: alpha.Cookie + "; mc_pages=test-isolation" },
  });
  assert.equal(aPages.status, 200);
  const choices = await aPages.json();
  assert.equal(choices.pages[0].id, "authorized-page");
  assert.ok(!JSON.stringify(choices).includes("private-test-token"));
  const bPages = await fetch(`${origin}/api/meta/pages`, {
    headers: { ...beta, Cookie: beta.Cookie + "; mc_pages=test-isolation" },
  });
  assert.equal(bPages.status, 410);
  inspect
    .prepare("INSERT INTO pending(id,data,expires,workspace) VALUES(?,?,?,?)")
    .run(
      "state:alpha-state",
      JSON.stringify({ platform: "instagram" }),
      Date.now() + 600000,
      ws.id,
    );
  const wrongState = await fetch(
    `${origin}/api/meta/callback?state=alpha-state&error=access_denied`,
    {
      headers: { ...beta, Cookie: beta.Cookie + "; mc_oauth=alpha-state" },
      redirect: "manual",
    },
  );
  assert.equal(wrongState.status, 307);
  assert.ok(
    inspect
      .prepare("SELECT id FROM pending WHERE id=?")
      .get("state:alpha-state"),
  );
  const ownState = await fetch(
    `${origin}/api/meta/callback?state=alpha-state&error=access_denied`,
    {
      headers: { ...alpha, Cookie: alpha.Cookie + "; mc_oauth=alpha-state" },
      redirect: "manual",
    },
  );
  assert.equal(ownState.status, 307);
  assert.ok(
    !inspect
      .prepare("SELECT id FROM pending WHERE id=?")
      .get("state:alpha-state"),
  );
  inspect.close();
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
    "Production smoke passed: isolated signup/login, cross-workspace read/update/delete protection, OAuth state and Page-choice isolation, private delivery statistics, password hashing, and logout. Also verified: password login, protected APIs, draft persistence, activation guard, CSRF, webhook verification, missing-configuration redirect, statistics, and logout.",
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
  rmSync(dir, { recursive: true, force: true });
}
