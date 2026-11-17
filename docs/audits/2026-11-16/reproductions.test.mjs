// Corrected-behavior regressions converted from the original audit probes.
// Historical defect descriptions remain in engineering-audit.md.
// Isolated convex-test storage, fixture credentials, and mocked provider I/O only.
import { afterEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "../../../convex/schema";
import { createHmac } from "node:crypto";
import { encrypt } from "../../../lib/security";
import { api, internal } from "../../../convex/_generated/api";
const modules = import.meta.glob("../../../convex/**/*.ts");
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function fixture() {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  vi.stubEnv("DELIVERY_MODE", "disabled");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("Network forbidden in audit");
    }),
  );
  const t = convexTest(schema, modules);
  const alice = t.withIdentity({ subject: "audit-owner" });
  const update = (name, body, method = "POST", q = {}, workspace) =>
    alice.mutation(internal.api.update, {
      name,
      method,
      body,
      q,
      ...(workspace ? { workspace } : {}),
    });
  return { t, alice, update };
}
const draft = {
  name: "Audit flow",
  platform: "instagram",
  channelId: "",
  postId: "",
  trigger: "any",
  keywords: [],
  publicReply: "Thanks",
  dm: "Original",
  link: "",
  status: "draft",
};
it("audit: workspace switch between gateway check and mutation preserves explicit workspace scope", async () => {
  const { alice, update } = fixture();
  const a = await update("workspaces", {
    action: "create",
    name: "Workspace A",
  });
  const checked = await alice.query(internal.api.get, {
    name: "activeWorkspace",
  });
  expect(checked.id).toBe(a.id);
  const b = await update("workspaces", {
    action: "create",
    name: "Workspace B",
  });
  await update(
    "settings",
    {
      name: "Intended for A",
      timezone: "UTC",
      collapsedNav: false,
    },
    "POST",
    {},
    a.id,
  );
  expect(
    await alice.query(internal.api.get, { name: "settings" }),
  ).toMatchObject({
    name: "Workspace B",
  });
  await update("workspaces", { action: "switch", id: a.id });
  expect(
    await alice.query(internal.api.get, { name: "settings" }),
  ).toMatchObject({
    name: "Intended for A",
  });
  expect(a.id).not.toBe(b.id);
});
it("audit: a stale draft save cannot overwrite another editor's content", async () => {
  const { update, alice } = fixture();
  await update("workspaces", { action: "create", name: "Audit" });
  const original = await update("automations", draft);
  await update("automations", {
    ...original,
    dm: "New content",
    intent: "save",
  });
  await expect(
    update("automations", {
      ...original,
      name: "Rename from stale tab",
      intent: "save",
    }),
  ).rejects.toThrow("another tab");
  const record = await alice.query(internal.api.get, {
    name: "automations",
    q: { id: original.id, record: "1" },
  });
  expect(record.automation.dm).toBe("New content");
  expect(record.automation.name).toBe("Audit flow");
});
it("audit: 10001 completed jobs cannot prevent pause, disable or disconnect", async () => {
  const { t, update, alice } = fixture();
  const w = await update("workspaces", { action: "create", name: "Audit" });
  const flow = await update("automations", draft);
  await t.run(async (ctx) => {
    await ctx.db.insert("channels", {
      id: "instagram:123",
      workspace: w.id,
      pageId: "777",
      token: "encrypted-fixture",
      data: {
        id: "instagram:123",
        platform: "instagram",
        accountId: "123",
        pageId: "777",
        name: "Audit",
        connectedAt: new Date().toISOString(),
      },
    });
  });
  const live = await update("automations", {
    ...flow,
    channelId: "instagram:123",
    intent: "publish",
  });
  await t.run(async (ctx) => {
    for (let i = 0; i < 10001; i++)
      await ctx.db.insert("jobs", {
        id: `audit-history-${i}`,
        workspace: w.id,
        created: new Date().toISOString(),
        status: "sent",
        attempts: 1,
        due: 0,
        error: "",
        automationId: live.id,
        channelId: "instagram:123",
        data: {},
      });
  });
  await update("automations", { ...live, intent: "pause" });
  await update("channels", { id: "instagram:123", action: "disable" });
  const record = await alice.query(internal.api.get, {
    name: "automations",
    q: { id: live.id, record: "1" },
  });
  expect(record.automation.status).toBe("paused");
  await update("channels", {}, "DELETE", { id: "instagram:123" });
}, 30000);
it("audit: occupied lane backlog cannot conceal an eligible second lane", async () => {
  const { t } = fixture();
  await t.run(async (ctx) => {
    await ctx.db.insert("delivery_lanes", {
      id: "busy-channel",
      nextAt: Date.now() + 100000,
      job: "in-flight",
    });
    for (let i = 0; i < 101; i++)
      await ctx.db.insert("jobs", {
        id: `audit-pending-${i}`,
        workspace: "audit",
        created: new Date().toISOString(),
        status: "pending",
        attempts: 0,
        due: Date.now() - 1000 + i,
        error: "",
        automationId: "audit-flow",
        channelId: i === 100 ? "idle-channel" : "busy-channel",
        data: {},
      });
  });
  await t.mutation(internal.delivery.pump, {});
  const waiting = await t.run(async (ctx) =>
    ctx.db
      .query("jobs")
      .withIndex("by_stable_id", (q) => q.eq("id", "audit-pending-100"))
      .unique(),
  );
  expect(waiting?.status).toBe("processing");
  const processing = await t.run(async (ctx) =>
    ctx.db
      .query("jobs")
      .withIndex("by_status_due", (q) => q.eq("status", "processing"))
      .collect(),
  );
  expect(processing).toHaveLength(1);
});
it("audit: incoming messages are durable before profile enrichment waits on Meta", async () => {
  const { t } = fixture();
  vi.stubEnv("META_APP_SECRET", "audit-fixture-secret");
  vi.stubEnv("META_API_VERSION", "v27.0");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", "a".repeat(64));
  let release;
  let started;
  const fetchStarted = new Promise((r) => {
    started = r;
  });
  const gate = new Promise((r) => {
    release = r;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      started();
      await gate;
      return Response.json({ first_name: "Audit", last_name: "User" });
    }),
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("channels", {
      id: "facebook:123",
      workspace: "audit",
      pageId: "123",
      token: encrypt("fixture-token"),
      data: {
        id: "facebook:123",
        platform: "facebook",
        accountId: "123",
        pageId: "123",
        name: "Audit",
        connectedAt: new Date().toISOString(),
      },
    });
  });
  const raw = JSON.stringify({
    object: "page",
    entry: [
      {
        id: "123",
        messaging: [
          {
            sender: { id: "999" },
            recipient: { id: "123" },
            timestamp: Date.now(),
            message: { mid: "audit-mid", text: "hello" },
          },
        ],
      },
    ],
  });
  const signature = `sha256=${createHmac("sha256", "audit-fixture-secret").update(raw).digest("hex")}`;
  await t.action(internal.integrations.execute, {
    name: "webhook",
    body: { raw, signature },
  });
  const receipts = await t.run(async (ctx) => ctx.db.query("inbox").collect());
  expect(receipts).toHaveLength(1);
  const work = t.action(internal.ingress_enrichment.drain, {
    channelId: "facebook:123",
  });
  await fetchStarted;
  const before = await t.run(async (ctx) => ctx.db.query("events").collect());
  expect(before).toHaveLength(0);
  release();
  await work;
  const after = await t.run(async (ctx) => ctx.db.query("events").collect());
  expect(after).toHaveLength(1);
});
