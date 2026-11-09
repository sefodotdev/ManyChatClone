import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { convexTest } from "convex-test";
import { createHmac } from "node:crypto";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { encrypt } from "../lib/security";
import { Store } from "../convex/store";
import { MetaError } from "../lib/meta";

const modules = {
  "../convex/_generated/api.js": () => import("../convex/_generated/api"),
  "../convex/api.ts": () => import("../convex/api"),
  "../convex/integrations.ts": () => import("../convex/integrations"),
  "../convex/delivery.ts": () => import("../convex/delivery"),
  "../convex/send.ts": () => import("../convex/send"),
  "../convex/migration.ts": () => import("../convex/migration"),
  "../convex/maintenance.ts": () => import("../convex/maintenance"),
};
const rule = {
  name: "Comment to DM",
  platform: "instagram",
  channelId: "instagram:123",
  postId: "",
  trigger: "keywords",
  keywords: ["LINK"],
  publicReply: "Sent a DM!",
  dm: "Here is your link.",
  link: "https://example.com",
  status: "draft",
};
const event = () => ({
  id: "comment-1",
  accountId: "123",
  platform: "instagram",
  postId: "456",
  text: "I want the link",
  username: "Jules",
  authorId: "999",
  timestamp: Date.now(),
});
const channel = {
  id: "instagram:123",
  platform: "instagram",
  accountId: "123",
  pageId: "777",
  name: "Brand",
  username: "brand",
  connectedAt: new Date().toISOString(),
};
const make = () => convexTest(schema, modules);
type Test = ReturnType<typeof make>;
let t: Test;
const alice = () =>
  t.withIdentity({
    subject: "alice",
    issuer: "https://test.clerk.accounts.dev",
  });
const bob = () =>
  t.withIdentity({ subject: "bob", issuer: "https://test.clerk.accounts.dev" });
const create = (client = alice(), name = "Alice's studio") =>
  client.mutation(api.api.update, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name },
  });
const save = (body: any, method = "POST", q: Record<string, string> = {}) =>
  alice().mutation(api.api.update, { name: "automations", method, body, q });
const get = (name: string, q: Record<string, string> = {}) =>
  alice().query(api.api.get, { name, q });
async function seed() {
  const w = await create();
  await t.run(async (ctx) => {
    await new Store(ctx).put("channels", {
      id: channel.id,
      workspace: w.id,
      pageId: channel.pageId,
      data: channel,
      token: encrypt("fixture-token"),
    });
  });
  const draft = await save(rule),
    published = await save({ ...draft, intent: "publish" });
  return { w, draft, published };
}
async function jobs() {
  return t.run((ctx) => ctx.db.query("jobs").collect());
}
async function oneClaim() {
  await t.mutation(internal.delivery.ingest, { events: [event()] });
  await t.mutation(internal.delivery.pump, {});
  return (await jobs()).find((j) => j.status === "processing")!;
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  vi.stubEnv("DELIVERY_MODE", "disabled");
  vi.stubEnv("APP_ENVIRONMENT", "test");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", "a".repeat(64));
  vi.stubEnv("META_API_VERSION", "v27.0");
  vi.stubEnv("META_APP_SECRET", "fixture-secret");
  vi.stubEnv("BACKEND_GATEWAY_SECRET", "g".repeat(64));
  vi.stubEnv("MIGRATION_MODE", "disabled");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("Network forbidden in tests");
    }),
  );
  t = make();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("workspace authorization and data parity", () => {
  it("missing provider configuration never enables legacy workspace access", async () => {
    delete process.env.AUTH_PROVIDER;
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.insert("workspaces", {
        id: "owner",
        slug: "owner",
        name: "Owner",
        salt: "",
        password_hash: "",
        created: new Date().toISOString(),
      });
      await s.insert("sessions", {
        id: "legacy-session",
        workspace: "owner",
        expires: Date.now() + 60000,
      });
    });
    expect(
      await t.query(api.api.get, {
        name: "activeWorkspace",
        credential: { gateway: "g".repeat(64), session: "legacy-session" },
      }),
    ).toBeNull();
  });
  it("rejects unauthenticated direct backend access and forged legacy credentials", async () => {
    await expect(t.query(api.api.get, { name: "automations" })).rejects.toThrow(
      /Sign in/,
    );
    await expect(
      t.query(api.api.get, {
        name: "automations",
        credential: { gateway: "forged", session: "owner" },
      }),
    ).rejects.toThrow(/Sign in/);
    await expect(
      alice().query(api.api.get, { name: "automations" }),
    ).rejects.toThrow(/Sign in/);
  });
  it("checks membership even if a user's active workspace is corrupted", async () => {
    const a = await create(),
      b = await create(bob(), "Bob");
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.patch((await s.get("app_users", "alice"))!, {
        active_workspace: b.id,
      });
    });
    expect(
      await alice().query(api.api.get, { name: "activeWorkspace" }),
    ).toBeNull();
    await expect(
      alice().mutation(api.api.update, {
        name: "workspaces",
        method: "POST",
        body: { action: "switch", id: b.id },
      }),
    ).rejects.toThrow(/not found/);
    expect(a.id).not.toBe(b.id);
  });
  it("isolates lists, detail, writes, tags, and operations by authenticated membership", async () => {
    await create();
    await create(bob(), "Bob");
    const draft = await save(rule);
    expect(await bob().query(api.api.get, { name: "automations" })).toEqual([]);
    await expect(
      bob().query(api.api.get, { name: "automations", q: { id: draft.id } }),
    ).rejects.toThrow(/not found/);
    await expect(
      bob().mutation(api.api.update, {
        name: "automations",
        method: "POST",
        body: { ...draft, name: "stolen" },
      }),
    ).rejects.toThrow(/not found/);
    await expect(
      bob().query(api.api.get, { name: "operations", q: { id: "other-job" } }),
    ).rejects.toThrow(/not found/);
    expect((await get("automations"))[0].name).toBe(rule.name);
  });
  it("keeps immutable revisions, queued payloads, contacts and deduplication", async () => {
    const { published } = await seed();
    await t.mutation(internal.delivery.ingest, { events: [event(), event()] });
    const first = await jobs();
    expect(first).toHaveLength(2);
    expect(new Set(first.map((j) => j.data.action))).toEqual(
      new Set(["reply", "dm"]),
    );
    await save({ ...published, dm: "Edited draft", intent: "save" });
    await t.mutation(internal.delivery.ingest, {
      events: [{ ...event(), id: "comment-2" }],
    });
    expect(
      (await jobs()).find((j) => j.id.endsWith("comment-2:dm"))?.data.text,
    ).toContain("Here is your link.");
    const detail = await get("automations", { id: published.id });
    expect(detail.revisions).toHaveLength(1);
    expect(detail.revisions[0].data.dm).toBe(rule.dm);
    expect((await get("contacts")).total).toBe(1);
    expect(detail.metrics.runs).toBe(2);
    expect(detail.metrics.uniqueContacts).toBe(1);
    expect((await get("contacts")).items[0].subscription).toBe("unknown");
  });
  it("publishes new revisions while old jobs retain their original revision", async () => {
    const { published } = await seed();
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    const next = await save({
      ...published,
      dm: "New published content",
      intent: "publish",
    });
    expect(next.publishedRevisionId).not.toBe(published.publishedRevisionId);
    expect(
      (await jobs()).every(
        (j) => j.data.revisionId === published.publishedRevisionId,
      ),
    ).toBe(true);
    expect(
      (await get("automations", { id: published.id })).revisions,
    ).toHaveLength(2);
  });
  it("rejects overlapping publications and missing connections", async () => {
    await create();
    const a = await save(rule);
    await expect(save({ ...a, intent: "publish" })).rejects.toThrow(/Connect/);
    await t.run(async (ctx) =>
      new Store(ctx).put("channels", {
        id: channel.id,
        workspace: (
          await alice().query(api.api.get, { name: "activeWorkspace" })
        ).id,
        pageId: channel.pageId,
        data: channel,
        token: encrypt("fixture-token"),
      }),
    );
    await save({ ...a, intent: "publish" });
    const b = await save({ ...rule, name: "Overlap" });
    await expect(save({ ...b, intent: "publish" })).rejects.toThrow(/overlaps/);
  });
  it("pause, trigger disable, trash, and disconnect cancel pending work", async () => {
    const { published } = await seed();
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    await save({ ...published, intent: "trigger", triggerEnabled: false });
    expect((await jobs()).every((j) => j.status === "cancelled")).toBe(true);
    const saved = await save({ ...published, intent: "save" });
    expect(saved.triggerEnabled).toBe(false);
    await save({}, "DELETE", { id: published.id });
    const restored = await save({ ...saved, intent: "restore" });
    expect(restored.status).toBe("paused");
    await alice().mutation(api.api.update, {
      name: "channels",
      method: "DELETE",
      body: {},
      q: { id: channel.id },
    });
    expect(await get("channels")).toEqual([]);
    expect((await jobs()).every((j) => j.status === "cancelled")).toBe(true);
  });
  it("tags, folders, settings and library metadata preserve ownership", async () => {
    const { published } = await seed();
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    const folder = await alice().mutation(api.api.update, {
      name: "folders",
      method: "POST",
      body: { name: "Folder" },
    });
    const moved = await save(
      { id: published.id, action: "move", folderId: folder.id },
      "PATCH",
    );
    expect(moved.folderId).toBe(folder.id);
    const duplicate = await save(
      { id: published.id, action: "duplicate" },
      "PATCH",
    );
    expect(duplicate.status).toBe("draft");
    expect(duplicate.published).toBeUndefined();
    const tag = await alice().mutation(api.api.update, {
        name: "tags",
        method: "POST",
        body: { name: "Customer" },
      }),
      person = (await get("contacts")).items[0];
    await alice().mutation(api.api.update, {
      name: "contacts",
      method: "POST",
      body: { id: person.id, tagId: tag.id, remove: false },
    });
    expect((await get("contacts", { tag: tag.id })).total).toBe(1);
    await alice().mutation(api.api.update, {
      name: "settings",
      method: "POST",
      body: { name: "Renamed", timezone: "Africa/Cairo", collapsedNav: true },
    });
    expect((await get("settings")).timezone).toBe("Africa/Cairo");
    expect(
      (await get("automations", { view: "library", folder: folder.id })).rows,
    ).toHaveLength(2);
  });
  it("template installation creates only an inactive versioned draft", async () => {
    await create();
    const { templates } = await import("../lib/templates");
    const recipe = templates[0];
    const r = await alice().mutation(api.api.update, {
      name: "templates",
      method: "POST",
      body: {
        templateId: recipe.id,
        name: "Recipe",
        platform: "instagram",
        channelId: "",
        link: "https://example.com",
        keyword: "LINK",
      },
    });
    expect(r.automation.status).toBe("draft");
    expect((await get("templates"))[0].version).toBe(recipe.version);
    expect(await jobs()).toHaveLength(0);
  });
});

describe("safe scheduled delivery", () => {
  it("ignores self-comments, old events, disabled accounts and nonmatches", async () => {
    await seed();
    await t.mutation(internal.delivery.ingest, {
      events: [
        { ...event(), authorId: "123" },
        { ...event(), id: "old", timestamp: Date.now() - 8 * 86400000 },
        { ...event(), id: "unmatched", text: "hello" },
        { ...event(), id: "foreign", accountId: "other" },
      ],
    });
    expect(await jobs()).toHaveLength(0);
  });
  it("disables all external sending by default without inflating sent counts", async () => {
    await seed();
    const j = await oneClaim();
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    expect((await jobs()).find((x) => x.id === j.id)?.status).toBe("review");
    expect(fetch).not.toHaveBeenCalled();
    expect((await get("stats")).sentDm).toBe(0);
  });
  it("sends an immutable payload once and records the provider message ID", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ message_id: "provider-123" })),
    );
    const j = await oneClaim();
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    expect(fetch).toHaveBeenCalledTimes(1);
    const detail = await get("operations", { id: j.id });
    expect(detail.delivery.status).toBe("sent");
    expect(detail.attempts[0].providerId).toBe("provider-123");
  });
  it("holds transport errors, unreadable responses and server errors for review", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("socket reset");
      }),
    );
    const j = await oneClaim();
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    expect((await jobs()).find((x) => x.id === j.id)?.status).toBe("review");
    await t.mutation(internal.delivery.pump, {});
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each(["server-error", "unreadable", "missing-id"])(
    "quarantines %s responses without automatic replay",
    async (kind) => {
      await seed();
      vi.stubEnv("DELIVERY_MODE", "live");
      vi.stubEnv("APP_ENVIRONMENT", "production");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          kind === "server-error"
            ? Response.json(
                {
                  error: {
                    code: 2,
                    is_transient: true,
                    message: "Temporary provider error",
                  },
                },
                { status: 503 },
              )
            : kind === "unreadable"
              ? new Response("bad gateway", { status: 502 })
              : Response.json({ success: true }),
        ),
      );
      const j = await oneClaim();
      await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
      expect((await jobs()).find((x) => x.id === j.id)?.status).toBe("review");
      await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
  it("fences concurrent invocations of the same external send", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ message_id: "provider-once" })),
    );
    const j = await oneClaim();
    await Promise.all([
      t.action(internal.send.deliver, { id: j.id, attempt: j.attempts }),
      t.action(internal.send.deliver, { id: j.id, attempt: j.attempts }),
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("retries only explicit safe transient rejection with bounded attempts and backoff", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: { code: 4, is_transient: true, message: "Rate limited" } },
          { status: 429 },
        ),
      ),
    );
    const j = await oneClaim();
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    const r = (await jobs()).find((x) => x.id === j.id)!;
    expect(r.status).toBe("pending");
    expect(r.due).toBeGreaterThanOrEqual(Date.now() + 30000);
    expect(r.attempts).toBe(1);
  });
  it("watchdog quarantines an interrupted action and ignores a late completion", async () => {
    await seed();
    const j = await oneClaim();
    vi.setSystemTime(Date.now() + 120001);
    await t.mutation(internal.delivery.watchdog, {
      id: j.id,
      attempt: j.attempts,
    });
    await t.mutation(internal.delivery.finish, {
      id: j.id,
      attempt: j.attempts,
      outcome: "pending",
      error: "late",
    });
    expect((await jobs()).find((x) => x.id === j.id)?.status).toBe("review");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("checks pause and disconnect immediately before dispatch", async () => {
    const { published } = await seed();
    const j = await oneClaim();
    await save({ ...published, intent: "pause" });
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    expect((await jobs()).find((x) => x.id === j.id)?.status).toBe("cancelled");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("serializes each account's sends and enforces global bounded concurrency", async () => {
    await seed();
    await t.mutation(internal.delivery.ingest, {
      events: Array.from({ length: 6 }, (_, i) => ({
        ...event(),
        id: `comment-${i}`,
      })),
    });
    await t.mutation(internal.delivery.pump, {});
    expect(
      (await jobs()).filter((j) => j.status === "processing"),
    ).toHaveLength(1);
  });
  it("review resolution records evidence without requeueing or sending", async () => {
    await seed();
    const j = await oneClaim();
    await t.action(internal.send.deliver, { id: j.id, attempt: j.attempts });
    await alice().mutation(api.api.update, {
      name: "operations",
      method: "POST",
      body: {
        id: j.id,
        outcome: "cancelled",
        note: "Verified no send in provider console",
      },
    });
    const detail = await get("operations", { id: j.id });
    expect(detail.reviews[0].actor).toBe("alice");
    expect(detail.delivery.status).toBe("cancelled");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("cancellation is atomic if any selected job is processing", async () => {
    await seed();
    await oneClaim();
    const list = await jobs();
    const pending = list.find((j) => j.status === "pending")!;
    await expect(
      alice().mutation(api.api.update, {
        name: "operations",
        method: "POST",
        body: { action: "cancel", ids: [pending.id, "missing"] },
      }),
    ).rejects.toThrow(/no longer pending/);
    expect((await jobs()).find((j) => j.id === pending.id)?.status).toBe(
      "pending",
    );
  });
});

describe("webhook, OAuth and reversible import", () => {
  it("verifies raw webhook signatures in Convex before ingestion", async () => {
    await seed();
    const raw = JSON.stringify({ object: "instagram", entry: [] });
    await expect(
      t.action(api.integrations.execute, {
        name: "webhook",
        body: { raw, signature: "forged" },
      }),
    ).rejects.toThrow(/signature/);
    const signature = `sha256=${createHmac("sha256", "fixture-secret").update(raw).digest("hex")}`;
    expect(
      await t.action(api.integrations.execute, {
        name: "webhook",
        body: { raw, signature },
      }),
    ).toEqual({ received: true });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("OAuth state is workspace scoped and can be consumed only once", async () => {
    await create();
    await create(bob(), "Bob");
    const { state } = await alice().action(api.integrations.execute, {
      name: "oauth.start",
      body: { platform: "instagram" },
    });
    await expect(
      bob().mutation(internal.api.integrationUpdate, {
        kind: "consumeState",
        body: { state },
      }),
    ).rejects.toThrow(/expired/);
    expect(
      (
        await alice().mutation(internal.api.integrationUpdate, {
          kind: "consumeState",
          body: { state },
        })
      ).platform,
    ).toBe("instagram");
    await expect(
      alice().mutation(internal.api.integrationUpdate, {
        kind: "consumeState",
        body: { state },
      }),
    ).rejects.toThrow(/expired/);
  });
  it("public channel reads never return encrypted tokens", async () => {
    await seed();
    const text = JSON.stringify(await get("channels"));
    expect(text).not.toContain("token");
    expect(text).not.toContain(encrypt("fixture-token"));
  });
  it("blocks imports by default and resumes identical batches without replay", async () => {
    const row = {
      id: "job-import",
      workspace: "owner",
      data: { automationId: "old", channelId: "instagram:123" },
      status: "processing",
      attempts: 1,
      due: 0,
      error: "",
      created: new Date().toISOString(),
      automationId: "old",
      channelId: "instagram:123",
    };
    const a = {
      batch: "migration-1:jobs-0",
      digest: "digest",
      table: "jobs",
      rows: [row],
    };
    await expect(t.mutation(internal.migration.importBatch, a)).rejects.toThrow(
      /Import requires/,
    );
    vi.stubEnv("MIGRATION_MODE", "import");
    await t.mutation(internal.migration.importBatch, a);
    expect((await jobs())[0].status).toBe("review");
    expect((await t.mutation(internal.migration.importBatch, a)).resumed).toBe(
      true,
    );
    expect(await jobs()).toHaveLength(1);
    await expect(
      t.mutation(internal.migration.importBatch, { ...a, digest: "changed" }),
    ).rejects.toThrow(/digest changed/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
