import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import type { FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { createHmac } from "node:crypto";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { encrypt } from "../lib/security";
import { Store } from "../convex/store";

// Raw dispatch remains untrusted here; runtime assertions cover each response.
// Application callers use the concrete contracts in lib/backend.ts.
const rawGet = api.api.get as FunctionReference<
  "query",
  "public",
  {
    name: string;
    q?: Record<string, string>;
    credential?: { gateway: string; session: string };
  },
  any
>;
const rawUpdate = api.api.update as FunctionReference<
  "mutation",
  "public",
  {
    name: string;
    method: string;
    body: any;
    q?: Record<string, string>;
    credential?: { gateway: string; session: string };
  },
  any
>;
const modules = {
  "../convex/account.ts": () => import("../convex/account"),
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
const create = (client = alice(), name = "Alice's studio"): Promise<any> =>
  client.mutation(rawUpdate, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name },
  });
const save = (
  body: any,
  method = "POST",
  q: Record<string, string> = {},
): Promise<any> =>
  alice().mutation(rawUpdate, { name: "automations", method, body, q });
const get = (name: string, q: Record<string, string> = {}): Promise<any> =>
  alice().query(rawGet, { name, q });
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
  vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "false");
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
      await t.query(rawGet, {
        name: "activeWorkspace",
        credential: { gateway: "g".repeat(64), session: "legacy-session" },
      }),
    ).toBeNull();
  });
  it("rejects unauthenticated direct backend access and forged legacy credentials", async () => {
    await expect(t.query(rawGet, { name: "automations" })).rejects.toThrow(
      /Sign in/,
    );
    await expect(
      t.query(rawGet, {
        name: "automations",
        credential: { gateway: "forged", session: "owner" },
      }),
    ).rejects.toThrow(/Sign in/);
    await expect(
      alice().query(rawGet, { name: "automations" }),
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
    expect(await alice().query(rawGet, { name: "activeWorkspace" })).toBeNull();
    await expect(
      alice().mutation(rawUpdate, {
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
    const draft = await save({ ...rule, channelId: "" });
    expect(await bob().query(rawGet, { name: "automations" })).toEqual([]);
    await expect(
      bob().query(rawGet, { name: "automations", q: { id: draft.id } }),
    ).rejects.toThrow(/not found/);
    await expect(
      bob().mutation(rawUpdate, {
        name: "automations",
        method: "POST",
        body: { ...draft, name: "stolen" },
      }),
    ).rejects.toThrow(/not found/);
    await expect(
      bob().query(rawGet, { name: "operations", q: { id: "other-job" } }),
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
  it("persists an empty live automation draft without publishing it or changing its delivered revision", async () => {
    const { published } = await seed();
    const empty = await save({
      ...published,
      intent: "save",
      dm: "",
      link: "",
      messageNodes: [
        {
          id: "private-reply",
          name: "Initial private reply",
          blocks: [],
          quickReplies: [],
        },
      ],
    });
    expect(empty.status).toBe("active");
    expect(empty.dm).toBe("");
    expect(empty.messageNodes[0].blocks).toEqual([]);
    expect(empty.published.dm).toBe(rule.dm);
    const detail = await get("automations", { id: empty.id });
    expect(detail.automation.messageNodes[0].blocks).toEqual([]);
    await expect(save({ ...empty, intent: "publish" })).rejects.toThrow(
      /Add a content block/,
    );
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    expect(
      (await jobs()).find((job) => job.data.action === "dm")?.data.text,
    ).toContain(rule.dm);
    expect((await get("automations", { id: empty.id })).revisions).toHaveLength(
      1,
    );
  });
  it("binds drafts and templates to the workspace account when selection is omitted", async () => {
    await seed();
    const draft = await save({
      ...rule,
      platform: undefined,
      channelId: undefined,
    });
    expect(draft.channelId).toBe(channel.id);
    expect(draft.platform).toBe("instagram");
    const { templates } = await import("../lib/templates");
    const installed = await alice().mutation(rawUpdate, {
      name: "templates",
      method: "POST",
      body: {
        templateId: templates[0].id,
        name: "Bound recipe",
        keyword: "LINK",
        link: "https://example.com",
      },
    });
    expect(installed.automation.channelId).toBe(channel.id);
    expect(installed.automation.platform).toBe("instagram");
    await expect(
      save({ ...rule, channelId: "facebook:another" }),
    ).rejects.toThrow(/workspace's account/);
    await expect(save({ ...rule, platform: "facebook" })).rejects.toThrow(
      /workspace's channel/,
    );
  });
  it("defaults Facebook drafts and published revisions to the Facebook workspace", async () => {
    const workspace = await create();
    await t.run(async (ctx) =>
      new Store(ctx).put("channels", {
        id: "facebook:777",
        workspace: workspace.id,
        pageId: "777",
        token: encrypt("fixture-token"),
        data: {
          ...channel,
          id: "facebook:777",
          platform: "facebook",
          accountId: "777",
          pageId: "777",
        },
      }),
    );
    const draft = await save({
      ...rule,
      platform: undefined,
      channelId: undefined,
    });
    expect(draft.platform).toBe("facebook");
    expect(draft.channelId).toBe("facebook:777");
    const published = await save({ ...draft, intent: "publish" });
    expect(published.published.channelId).toBe("facebook:777");
    expect(published.published.platform).toBe("facebook");
  });
  it("cannot restore a historical revision that changes the workspace account", async () => {
    const { w, draft } = await seed();
    await t.run(async (ctx) =>
      new Store(ctx).insert("revisions", {
        id: "wrong-account-revision",
        workspace: w.id,
        automation_id: draft.id,
        data: { ...draft, channelId: "facebook:foreign", platform: "facebook" },
        created: new Date().toISOString(),
      }),
    );
    await expect(
      save({
        ...draft,
        intent: "revision",
        revisionId: "wrong-account-revision",
      }),
    ).rejects.toThrow(/workspace's account/);
    expect((await get("automations"))[0].channelId).toBe(channel.id);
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
    const a = await save({ ...rule, channelId: "" });
    await expect(save({ ...a, intent: "publish" })).rejects.toThrow(
      /Reconnect/,
    );
    await t.run(async (ctx) =>
      new Store(ctx).put("channels", {
        id: channel.id,
        workspace: (await alice().query(rawGet, { name: "activeWorkspace" }))
          .id,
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
    await alice().mutation(rawUpdate, {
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
    const folder = await alice().mutation(rawUpdate, {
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
    const tag = await alice().mutation(rawUpdate, {
        name: "tags",
        method: "POST",
        body: { name: "Customer" },
      }),
      person = (await get("contacts")).items[0];
    await alice().mutation(rawUpdate, {
      name: "contacts",
      method: "POST",
      body: { id: person.id, tagId: tag.id, remove: false },
    });
    expect((await get("contacts", { tag: tag.id })).total).toBe(1);
    await alice().mutation(rawUpdate, {
      name: "settings",
      method: "POST",
      body: { name: "Renamed", timezone: "Africa/Cairo", collapsedNav: true },
    });
    expect((await get("settings")).timezone).toBe("Africa/Cairo");
    expect(
      (await get("automations", { view: "library", folder: folder.id })).rows,
    ).toHaveLength(2);
  });
  it("nested folders preserve hierarchy, scoped names and running automations on removal", async () => {
    const { published } = await seed();
    const folder = (body: any) =>
      alice().mutation(rawUpdate, {
        name: "folders",
        method: "POST",
        body,
      });
    const parent = await folder({ name: "Launch" });
    const child = await folder({ name: "Offers", parentId: parent.id });
    const grandchild = await folder({ name: "Follow up", parentId: child.id });
    const other = await folder({ name: "Offers" });
    expect(other.parentId).toBe("");
    await expect(
      folder({ name: "Offers", parentId: parent.id }),
    ).rejects.toThrow(/already exists/);
    await folder({ id: child.id, name: "Renamed" });
    expect(
      (await get("folders")).find((f: any) => f.id === child.id).parentId,
    ).toBe(parent.id);
    await save(
      { id: published.id, action: "move", folderId: child.id },
      "PATCH",
    );
    await alice().mutation(rawUpdate, {
      name: "folders",
      method: "DELETE",
      body: {},
      q: { id: child.id },
    });
    const remaining = await get("folders");
    expect(remaining.find((f: any) => f.id === child.id)).toBeUndefined();
    expect(remaining.find((f: any) => f.id === grandchild.id).parentId).toBe(
      parent.id,
    );
    const flow = (await get("automations")).find(
      (a: any) => a.id === published.id,
    );
    expect(flow.folderId).toBe(parent.id);
    expect(flow.status).toBe("active");
    expect(flow.publishedRevisionId).toBe(published.publishedRevisionId);
  });
  it("rejects foreign folder parents and cannot mutate foreign folders", async () => {
    await create();
    await create(bob(), "Bob's studio");
    const foreign = await bob().mutation(rawUpdate, {
      name: "folders",
      method: "POST",
      body: { name: "Private" },
    });
    await expect(
      alice().mutation(rawUpdate, {
        name: "folders",
        method: "POST",
        body: { name: "Child", parentId: foreign.id },
      }),
    ).rejects.toThrow(/Parent folder not found/);
    await expect(
      alice().mutation(rawUpdate, {
        name: "folders",
        method: "POST",
        body: { id: foreign.id, name: "Renamed" },
      }),
    ).rejects.toThrow(/Folder not found/);
    await expect(
      alice().mutation(rawUpdate, {
        name: "folders",
        method: "DELETE",
        body: {},
        q: { id: foreign.id },
      }),
    ).rejects.toThrow(/Folder not found/);
    expect(await get("folders")).toEqual([]);
    expect((await bob().query(rawGet, { name: "folders" }))[0].name).toBe(
      "Private",
    );
  });
  it("template installation creates only an inactive versioned draft", async () => {
    await create();
    const { templates } = await import("../lib/templates");
    const recipe = templates[0];
    const r = await alice().mutation(rawUpdate, {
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
  it("development live mode alone cannot dispatch messages", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "development");
    const job = await oneClaim();
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    expect((await jobs()).find((j) => j.id === job.id)?.status).toBe("review");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("explicit development opt-in dispatches once and reports its actual mode", async () => {
    await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "development");
    vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ message_id: "development-provider-id" }),
      ),
    );
    const job = await oneClaim();
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await jobs()).find((j) => j.id === job.id)?.status).toBe("sent");
    expect((await get("readiness")).delivery).toEqual({
      enabled: true,
      environment: "development",
      developmentTesting: true,
    });
  });
  it("enabling development delivery never replays an earlier blocked attempt", async () => {
    await seed();
    const job = await oneClaim();
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "development");
    vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    expect((await jobs()).find((j) => j.id === job.id)?.status).toBe("review");
    expect(fetch).not.toHaveBeenCalled();
  });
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
    await alice().mutation(rawUpdate, {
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
      alice().mutation(rawUpdate, {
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

describe("account channels and one-channel workspaces", () => {
  const asset = (platform = "facebook", accountId = "111", pageId = "111") => ({
    platform,
    accountId,
    pageId,
    name: platform === "instagram" ? "studio_ig" : "Studio Page",
    username: "studio",
    pictureUrl: "https://images.example.test/profile.jpg",
    token: encrypt("private-page-token"),
  });
  const authorize = async (items = [asset()]) =>
    alice().mutation(internal.account.change, {
      kind: "saveAssets",
      body: { items },
    });
  const connectAccount = (assetId = "alice:facebook:111") =>
    alice().action(api.integrations.execute, {
      name: "account.connect",
      body: { assetId },
    });
  function provider() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
        expect(String(input)).toContain("/111/subscribed_apps");
        expect(init?.method).toBe("POST");
        expect(JSON.parse(String(init?.body)).subscribed_fields).toContain(
          "feed",
        );
        expect(JSON.parse(String(init?.body)).subscribed_fields).not.toContain(
          "comments",
        );
        return Response.json({ success: true });
      }),
    );
  }
  it("can authorize and browse accounts before any workspace exists, with no credentials exposed", async () => {
    await authorize([asset(), asset("instagram", "222")]);
    expect(await alice().query(rawGet, { name: "activeWorkspace" })).toBeNull();
    const catalog = await alice().query(api.account.catalog, {});
    expect(catalog.items).toHaveLength(2);
    expect(catalog.items.every((item: any) => !item.connected)).toBe(true);
    expect(catalog.items[0].pictureUrl).toMatch(/^https:/);
    expect(JSON.stringify(catalog)).not.toMatch(/token|cipher|private-page/);
    expect((await bob().query(api.account.catalog, {})).items).toEqual([]);
    await expect(t.query(api.account.catalog, {})).rejects.toThrow(/Sign in/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("exchanges account OAuth into photographed platform candidates without creating a workspace", async () => {
    vi.stubEnv("META_APP_ID", "fixture-app");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/oauth/access_token"))
          return Response.json({ access_token: "private-user-token" });
        if (url.pathname.endsWith("/debug_token"))
          return Response.json({
            data: {
              app_id: "fixture-app",
              is_valid: true,
              scopes: ["business_management", "pages_show_list"],
            },
          });
        expect(url.pathname).toMatch(/me\/accounts$/);
        return Response.json({
          data: [
            {
              id: "111",
              name: "Studio Page",
              access_token: "private-page-token",
              picture: {
                data: { url: "https://images.example.test/facebook.jpg" },
              },
              instagram_business_account: {
                id: "222",
                username: "studio_ig",
                profile_picture_url:
                  "https://images.example.test/instagram.jpg",
              },
            },
          ],
        });
      }),
    );
    const { state } = await alice().action(api.integrations.execute, {
      name: "account.oauth.start",
      body: { platform: "instagram" },
    });
    const result = await alice().action(api.integrations.execute, {
      name: "account.oauth.exchange",
      body: { state, code: "one-time-code" },
    });
    expect(result).toEqual({ count: 2, platform: "instagram", warnings: [] });
    const catalog = await alice().query(api.account.catalog, {});
    expect(catalog.items.map((item: any) => item.pictureUrl)).toEqual([
      "https://images.example.test/facebook.jpg",
      "https://images.example.test/instagram.jpg",
    ]);
    expect(JSON.stringify(catalog)).not.toMatch(/private-user|private-page/);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(0);
    expect(await jobs()).toHaveLength(0);
  });
  it("creates a separate workspace for each platform and keeps automations isolated", async () => {
    await authorize([asset(), asset("instagram", "222")]);
    provider();
    const facebook = await connectAccount();
    const draft = await save({
      ...rule,
      platform: "facebook",
      channelId: "facebook:111",
    });
    const instagram = await connectAccount("alice:instagram:222");
    expect(instagram.workspace.id).not.toBe(facebook.workspace.id);
    expect(instagram.workspace.name).toBe("studio_ig");
    expect((await get("channels")).map((c: any) => c.id)).toEqual([
      "instagram:222",
    ]);
    expect(await get("automations")).toEqual([]);
    expect(
      (await alice().query(api.account.catalog, {})).items.filter(
        (i: any) => i.connected,
      ),
    ).toHaveLength(2);
    const second = (fetch as any).mock.calls[1];
    expect(JSON.parse(second[1].body).subscribed_fields).toEqual([
      "feed",
      "messages",
      "messaging_postbacks",
      "messaging_optins",
    ]);
    await alice().mutation(rawUpdate, {
      name: "workspaces",
      method: "POST",
      body: { action: "switch", id: facebook.workspace.id },
    });
    expect((await get("automations"))[0].id).toBe(draft.id);
    expect((await get("channels"))[0].id).toBe("facebook:111");
    expect(await jobs()).toHaveLength(0);
  });
  it("installs Instagram through its linked Page before Facebook is connected", async () => {
    await authorize([asset(), asset("instagram", "222")]);
    provider();
    const instagram = await connectAccount("alice:instagram:222");
    expect(instagram.channel.accountId).toBe("222");
    expect(instagram.channel.pageId).toBe("111");
    expect(instagram.channel.subscription.fields).toEqual(["feed"]);
    const facebook = await connectAccount();
    expect(facebook.workspace.id).not.toBe(instagram.workspace.id);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await jobs()).toHaveLength(0);
  });
  it("uses valid Page fields for legacy Instagram selection too", async () => {
    await create();
    const { key } = await alice().mutation(internal.api.integrationUpdate, {
      kind: "savePages",
      body: {
        data: encrypt(
          JSON.stringify({
            platform: "instagram",
            pages: [
              {
                id: "111",
                name: "Studio Page",
                token: "private-page-token",
                instagram: { id: "222", username: "studio_ig" },
              },
            ],
          }),
        ),
      },
    });
    provider();
    await alice().action(api.integrations.execute, {
      name: "oauth.select",
      body: { key, pageId: "111" },
    });
    const [connected] = await get("channels");
    expect(connected.id).toBe("instagram:222");
    expect(connected.pageId).toBe("111");
    expect(connected.subscription.fields).toEqual(["feed"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await jobs()).toHaveLength(0);
  });
  it("failed subscription creates no workspace and releases the reservation for a deliberate retry", async () => {
    await authorize();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: false })),
    );
    await expect(connectAccount()).rejects.toThrow(/did not confirm/);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(0);
    expect(
      await t.run((ctx) => ctx.db.query("channels").collect()),
    ).toHaveLength(0);
    provider();
    await connectAccount();
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(1);
  });
  it("reconnects to the original workspace, preserving disabled state and saved history", async () => {
    await authorize();
    provider();
    const first = await connectAccount();
    const draft = await save({
      ...rule,
      platform: "facebook",
      channelId: "facebook:111",
    });
    await alice().mutation(rawUpdate, {
      name: "channels",
      method: "POST",
      body: { id: "facebook:111", action: "disable" },
    });
    const again = await connectAccount();
    expect(again.workspace.id).toBe(first.workspace.id);
    expect(again.channel.enabled).toBe(false);
    await alice().mutation(rawUpdate, {
      name: "channels",
      method: "DELETE",
      body: {},
      q: { id: "facebook:111" },
    });
    const restored = await connectAccount();
    expect(restored.workspace.id).toBe(first.workspace.id);
    expect((await get("automations"))[0].id).toBe(draft.id);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(1);
  });
  it("rejects a different second channel through both legacy connection mutations", async () => {
    await authorize();
    provider();
    await connectAccount();
    await expect(
      alice().mutation(internal.api.integrationUpdate, {
        kind: "saveChannel",
        body: {
          channel: { ...channel, id: "instagram:another" },
          token: encrypt("secret"),
        },
      }),
    ).rejects.toThrow(/one channel/);
    const { key } = await alice().mutation(internal.api.integrationUpdate, {
      kind: "savePages",
      body: { data: encrypt("{}") },
    });
    await expect(
      alice().mutation(internal.api.integrationUpdate, {
        kind: "reservePages",
        body: { key, channelId: "instagram:another", pageId: "111" },
      }),
    ).rejects.toThrow(/one channel/);
    expect(await get("channels")).toHaveLength(1);
  });
  it("prevents foreign-account connects and checks membership again after external I/O", async () => {
    await authorize();
    provider();
    const first = await connectAccount();
    await expect(
      bob().action(api.integrations.execute, {
        name: "account.connect",
        body: { assetId: "alice:facebook:111" },
      }),
    ).rejects.toThrow(/Authorize/);
    const reserved = await alice().mutation(internal.account.change, {
      kind: "reserve",
      body: { assetId: "alice:facebook:111" },
    });
    await t.run(async (ctx) => {
      const member = await new Store(ctx).get(
        "workspace_memberships",
        `alice:${first.workspace.id}`,
      );
      await ctx.db.delete(member!._id);
    });
    await expect(
      alice().mutation(internal.account.change, {
        kind: "finish",
        body: {
          assetId: reserved.id,
          attempt: reserved.attempt,
          fields: ["feed"],
        },
      }),
    ).rejects.toThrow(/another account/);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(1);
  });
  it("serializes connections for the same provider Page and fences replayed completion", async () => {
    await authorize([asset(), asset("instagram", "222")]);
    const reserved = await alice().mutation(internal.account.change, {
      kind: "reserve",
      body: { assetId: "alice:facebook:111" },
    });
    await expect(
      alice().mutation(internal.account.change, {
        kind: "reserve",
        body: { assetId: "alice:instagram:222" },
      }),
    ).rejects.toThrow(/being connected/);
    const body = {
      assetId: reserved.id,
      attempt: reserved.attempt,
      fields: ["feed"],
    };
    await alice().mutation(internal.account.change, { kind: "finish", body });
    await expect(
      alice().mutation(internal.account.change, { kind: "finish", body }),
    ).rejects.toThrow(/changed/);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(1);
  });
  it("keeps account OAuth state user-bound, expiring, and single-use without a workspace", async () => {
    const { state } = await alice().action(api.integrations.execute, {
      name: "account.oauth.start",
      body: { platform: "instagram" },
    });
    await expect(
      bob().mutation(internal.account.change, {
        kind: "consumeState",
        body: { state },
      }),
    ).rejects.toThrow(/expired/);
    expect(
      await alice().mutation(internal.account.change, {
        kind: "consumeState",
        body: { state },
      }),
    ).toEqual({ platform: "instagram" });
    await expect(
      alice().mutation(internal.account.change, {
        kind: "consumeState",
        body: { state },
      }),
    ).rejects.toThrow(/expired/);
    const later = await alice().action(api.integrations.execute, {
      name: "account.oauth.start",
      body: {},
    });
    vi.setSystemTime(Date.now() + 600001);
    await expect(
      alice().mutation(internal.account.change, {
        kind: "consumeState",
        body: { state: later.state },
      }),
    ).rejects.toThrow(/expired/);
  });
  it("pins account reconnection to an owned workspace through OAuth", async () => {
    await authorize();
    provider();
    await connectAccount();
    const { state } = await alice().action(api.integrations.execute, {
      name: "account.oauth.start",
      body: { platform: "facebook", reconnectId: "facebook:111" },
    });
    expect(
      await alice().mutation(internal.account.change, {
        kind: "consumeState",
        body: { state },
      }),
    ).toEqual({ platform: "facebook", reconnectId: "facebook:111" });
    await expect(
      bob().action(api.integrations.execute, {
        name: "account.oauth.start",
        body: { platform: "facebook", reconnectId: "facebook:111" },
      }),
    ).rejects.toThrow(/another account/);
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
  it("OAuth returns recovered identities and warnings only to the authorizing workspace", async () => {
    await create();
    await create(bob(), "Bob");
    vi.stubEnv("META_APP_ID", "fixture-app");
    const methods: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
        const url = new URL(String(input));
        methods.push(init?.method || "GET");
        if (url.pathname.endsWith("/oauth/access_token"))
          return Response.json({ access_token: "user-credential" });
        if (url.pathname.endsWith("/debug_token"))
          return Response.json({
            data: {
              app_id: "fixture-app",
              is_valid: true,
              scopes: ["pages_show_list"],
              granular_scopes: [
                { scope: "pages_show_list", target_ids: ["777", "888"] },
              ],
            },
          });
        if (url.pathname.endsWith("/me/accounts"))
          return Response.json({
            data: [
              {
                id: "777",
                name: "Without Instagram",
                access_token: "page-credential-777",
              },
            ],
          });
        if (url.pathname.endsWith("/888"))
          return Response.json({
            id: "888",
            name: "Recovered",
            access_token: "page-credential-888",
            instagram_business_account: {
              id: "999",
              username: "recovered_brand",
            },
          });
        throw new Error("Unexpected provider request");
      }),
    );
    const { state } = await alice().action(api.integrations.execute, {
      name: "oauth.start",
      body: { platform: "instagram" },
    });
    const { key } = await alice().action(api.integrations.execute, {
      name: "oauth.exchange",
      body: { state, code: "one-time-code" },
    });
    const result = await alice().action(api.integrations.execute, {
      name: "oauth.pages",
      body: { key },
    });
    expect(result.pages).toEqual([
      {
        id: "888",
        name: "Recovered",
        instagram: { id: "999", username: "recovered_brand" },
      },
    ]);
    expect(result.warnings.join(" ")).toMatch(/business access/);
    expect(result.warnings.join(" ")).toMatch(/1 of your accessible/);
    expect(JSON.stringify(result)).not.toMatch(
      /credential|ciphertext|one-time-code/,
    );
    await expect(
      bob().action(api.integrations.execute, {
        name: "oauth.pages",
        body: { key },
      }),
    ).rejects.toThrow(/expired/);
    expect(methods.every((method) => method === "GET")).toBe(true);
    expect(await jobs()).toHaveLength(0);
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

describe("interactive message delivery", () => {
  async function interactive(
    withFallback = false,
    initialAction: "text" | "button" | "quick" = "text",
  ) {
    const { w, draft } = await seed();
    const body = {
      ...draft,
      publicReply: "",
      replyVariants: [],
      link: "",
      dm: "Hi {{first_name}}",
      messageNodes: [
        {
          id: "private-reply",
          name: "Welcome",
          blocks: [
            {
              id: "intro",
              type: "text",
              text: "Hi {{first_name}}",
              buttons:
                initialAction === "button"
                  ? [
                      {
                        id: "continue",
                        title: "Continue",
                        action: "node",
                        url: "",
                      },
                      {
                        id: "website",
                        title: "Website",
                        action: "url",
                        url: "https://example.com",
                      },
                    ]
                  : [],
            },
          ],
          quickReplies:
            initialAction === "quick"
              ? [{ id: "continue", title: "Continue", action: "node", url: "" }]
              : [],
        },
        {
          id: "question",
          name: "Email",
          blocks: [
            {
              id: "email",
              type: "collection",
              prompt: "Your email?",
              field: "email",
              retry: "Please enter a valid email.",
            },
          ],
          quickReplies: [],
        },
        {
          id: "thanks",
          name: "Thanks",
          blocks: [
            {
              id: "thanks-text",
              type: "text",
              text: "Thank you {{email}}",
              buttons: [{ id: "more", title: "More", action: "node", url: "" }],
            },
          ],
          quickReplies: [],
        },
        {
          id: "media",
          name: "Media",
          blocks: [
            { id: "wait", type: "delay", seconds: 5 },
            {
              id: "image",
              type: "image",
              url: "https://example.com/image.png",
              name: "Guide",
            },
            { id: "pause", type: "delay", seconds: 3 },
            { id: "final", type: "text", text: "All done", buttons: [] },
          ],
          quickReplies: [],
        },
      ],
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "root", source: "comment-trigger", target: "private-reply" },
          {
            id: "response",
            source: "private-reply",
            sourceHandle: initialAction === "text" ? "response" : "continue",
            target: "question",
          },
          {
            id: "answer",
            source: "question",
            sourceHandle: "next",
            target: "thanks",
          },
          {
            id: "more",
            source: "thanks",
            sourceHandle: "more",
            target: "media",
          },
        ],
      },
    };
    if (withFallback)
      body.graph.edges.push({
        id: "fallback",
        source: "thanks",
        sourceHandle: "next",
        target: "media",
      });
    const published = await save({ ...body, intent: "publish" });
    await t.mutation(internal.delivery.ingest, {
      events: [{ ...event(), firstName: "Jules" }],
    });
    const first = (await jobs()).find((j) => j.data.action === "dm")!;
    return { w, published, first };
  }
  async function sent(id: string, recipientId?: string) {
    await t.run(async (ctx) => {
      const s = new Store(ctx),
        row = await s.get("jobs", id);
      await s.patch(row!, { status: "processing", attempts: 1 });
    });
    await t.mutation(internal.delivery.finish, {
      id,
      attempt: 1,
      outcome: "sent",
      error: "",
      providerId: `provider:${id}`,
      ...(recipientId ? { recipientId } : {}),
    });
  }
  const incoming = (
    id: string,
    text: string,
    payload?: string,
    senderId = "recipient",
  ) =>
    t.mutation(internal.delivery.interact, {
      events: [
        {
          id,
          text,
          ...(payload ? { payload } : {}),
          senderId,
          accountId: "123",
          platform: "instagram",
          timestamp: Date.now(),
        },
      ],
    });
  it.each(["button", "quick"] as const)(
    "publishes an Instagram initial private reply with a %s and waits for its verified interaction",
    async (kind) => {
      const { first, w } = await interactive(false, kind);
      expect(first.data.commentId).toBe("comment-1");
      expect(first.data.sendMode).toBe("private_reply");
      expect(first.data.recipientId).toBeUndefined();
      const payload =
        kind === "button"
          ? first.data.message.attachment.payload.buttons[0].payload
          : first.data.message.quick_replies[0].payload;
      expect(payload).toBe(`mc:${first.data.sessionId}:private-reply:continue`);
      if (kind === "button")
        expect(first.data.message.attachment.payload.buttons[1]).toEqual({
          type: "web_url",
          title: "Website",
          url: "https://example.com",
        });
      else expect(first.data.message.text).toBe("Hi Jules");
      await sent(first.id, "recipient");
      expect(await jobs()).toHaveLength(1);
      const session = await t.run((ctx) =>
        new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
      );
      expect(session!.data.lastInteraction).toBe(0);
      await incoming("foreign-click", "Continue", payload, "attacker");
      await incoming(
        "website-click",
        "Website",
        `mc:${first.data.sessionId}:private-reply:website`,
      );
      expect(await jobs()).toHaveLength(1);
      await incoming("continue-click", "Continue", payload);
      await incoming("continue-click", "Continue", payload);
      const all = await jobs();
      expect(all).toHaveLength(2);
      const followup = all.find((job) => job.data.nodeId === "question")!;
      expect(followup.data.recipientId).toBe("recipient");
      expect(followup.data.sendMode).toBe("within_window");
      expect(followup.data.eventTime).toBe(Date.now());
      expect(followup.data.message).toEqual({ text: "Your email?" });
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("dispatches private replies to comments and window messages to the verified recipient", async () => {
    const { first, published } = await interactive(false, "button");
    expect(published.messageNodes[0].sendMode).toBe("private_reply");
    expect(published.messageNodes[1].sendMode).toBe("within_window");
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "development");
    vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
    const requests: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) => {
        requests.push(JSON.parse(options.body));
        return Response.json({
          message_id: `message-${requests.length}`,
          recipient_id: "recipient",
        });
      }),
    );
    await t.mutation(internal.delivery.pump, {});
    await t.action(internal.send.deliver, { id: first.id, attempt: 1 });
    expect(requests).toHaveLength(1);
    expect(requests[0].recipient).toEqual({ comment_id: "comment-1" });
    expect(requests[0].message.attachment.payload.template_type).toBe("button");
    await incoming(
      "open-window",
      "Continue",
      first.data.message.attachment.payload.buttons[0].payload,
    );
    vi.setSystemTime(Date.now() + 1100);
    await t.mutation(internal.delivery.pump, {});
    const followup = (await jobs()).find(
      (job) => job.data.nodeId === "question",
    )!;
    await t.action(internal.send.deliver, {
      id: followup.id,
      attempt: followup.attempts,
    });
    expect(requests).toHaveLength(2);
    expect(requests[1].recipient).toEqual({ id: "recipient" });
    expect(requests[1].message).toEqual({ text: "Your email?" });
    expect((await get("operations", { id: first.id })).delivery.sendMode).toBe(
      "private_reply",
    );
    expect(
      (await get("operations", { id: followup.id })).delivery.sendMode,
    ).toBe("within_window");
  });
  it.each([2, 7])(
    "applies the seven-day private-reply deadline independently of the 24-hour window (%i days)",
    async (days) => {
      const { first } = await interactive(false, "button");
      vi.stubEnv("DELIVERY_MODE", "live");
      vi.stubEnv("APP_ENVIRONMENT", "development");
      vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          Response.json({
            message_id: "private-id",
            recipient_id: "recipient",
          }),
        ),
      );
      vi.setSystemTime(Date.now() + days * 86400000);
      await t.mutation(internal.delivery.pump, {});
      const claimed = (await jobs()).find((job) => job.id === first.id)!;
      await t.action(internal.send.deliver, {
        id: first.id,
        attempt: claimed.attempts,
      });
      const delivered = (await jobs()).find((job) => job.id === first.id)!;
      expect(delivered.status).toBe(days < 7 ? "sent" : "failed");
      expect(fetch).toHaveBeenCalledTimes(days < 7 ? 1 : 0);
      if (days >= 7) expect(delivered.error).toMatch(/seven-day.*expired/);
    },
  );
  it.each(["expired", "unverified", "missing-recipient", "private-followup"])(
    "blocks a %s window message immediately before dispatch without falling back to a private reply",
    async (failure) => {
      const { first, w } = await interactive(false, "button");
      await sent(first.id, "recipient");
      await incoming(
        "open-window",
        "Continue",
        first.data.message.attachment.payload.buttons[0].payload,
      );
      const followup = (await jobs()).find(
        (job) => job.data.nodeId === "question",
      )!;
      await t.run(async (ctx) => {
        const s = new Store(ctx),
          row = await s.get("jobs", followup.id);
        const data = { ...row!.data };
        if (failure === "missing-recipient") delete data.recipientId;
        if (failure === "private-followup") {
          data.sendMode = "private_reply";
          delete data.recipientId;
        }
        await s.patch(row!, { data, status: "processing", attempts: 1 });
        if (failure === "unverified") {
          const session = await s.get(
            "message_sessions",
            first.data.sessionId,
            w.id,
          );
          await s.patch(session!, {
            data: { ...session!.data, lastInteraction: 0 },
          });
        }
      });
      if (failure === "expired") vi.setSystemTime(Date.now() + 24 * 3600000);
      await t.action(internal.send.deliver, { id: followup.id, attempt: 1 });
      const blocked = (await jobs()).find((job) => job.id === followup.id)!;
      expect(blocked.status).toBe("failed");
      expect(blocked.error).toMatch(
        failure === "expired"
          ? /24-hour.*expired/
          : failure === "private-followup"
            ? /Private Reply requires/
            : /verified contact interaction and recipient/,
      );
      expect(fetch).not.toHaveBeenCalled();
      expect(await jobs()).toHaveLength(2);
    },
  );
  it("refreshes the window on a reply during delivery and an invalid collection answer", async () => {
    const { first, w } = await interactive();
    await sent(first.id, "recipient");
    await incoming("first-reply", "Hello");
    const question = (await jobs()).find(
      (job) => job.data.nodeId === "question",
    )!;
    vi.setSystemTime(Date.now() + 23 * 3600000);
    await incoming("during-delivery", "Still here");
    let session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(session!.data.lastInteraction).toBe(Date.now());
    expect(await jobs()).toHaveLength(2);
    await sent(question.id);
    vi.setSystemTime(Date.now() + 23 * 3600000);
    await incoming("invalid-answer", "not an email");
    session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(session!.data.lastInteraction).toBe(Date.now());
    const retry = (await jobs()).find((job) => job.id.endsWith(":retry"))!;
    expect(retry.data.sendMode).toBe("within_window");
    expect(retry.data.recipientId).toBe("recipient");
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ message_id: "retry-id" })),
    );
    vi.setSystemTime(Date.now() + 1100);
    await t.mutation(internal.delivery.pump, {});
    const claimed = (await jobs()).find((job) => job.id === retry.id)!;
    await t.action(internal.send.deliver, {
      id: retry.id,
      attempt: claimed.attempts,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("waits for a confirmed recipient, captures an answer and follows only the selected published branch", async () => {
    const { first, published } = await interactive();
    expect(first.data.message).toEqual({ text: "Hi Jules" });
    await incoming("early", "Hi");
    expect(await jobs()).toHaveLength(1);
    await sent(first.id, "recipient");
    await incoming("foreign", "Hi", undefined, "attacker");
    expect(await jobs()).toHaveLength(1);
    await incoming("reply", "Hello");
    const question = (await jobs()).find((j) => j.data.nodeId === "question")!;
    expect(question.data.recipientId).toBe("recipient");
    expect(question.data.message).toEqual({ text: "Your email?" });
    await sent(question.id);
    await incoming("invalid", "not an email");
    expect((await jobs()).find((j) => j.id.endsWith(":retry"))!.data.text).toBe(
      "Please enter a valid email.",
    );
    await incoming("answer", "jules@example.com");
    await incoming("answer", "jules@example.com");
    const thanks = (await jobs()).filter((j) => j.data.nodeId === "thanks");
    expect(thanks).toHaveLength(1);
    expect(thanks[0].data.message.attachment.payload.text).toBe(
      "Thank you jules@example.com",
    );
    expect((await get("contacts")).items[0].fields.email).toBe(
      "jules@example.com",
    );
    expect((await get("contacts")).items[0].subscription).toBe("unknown");
    expect(
      (await jobs()).filter((j) => j.data.nodeId === "media"),
    ).toHaveLength(0);
    // Draft edits cannot change the session's published snapshot.
    const edited = structuredClone(published);
    edited.messageNodes[3].blocks[1].url = "https://example.com/edited.png";
    await save({ ...edited, intent: "save" });
    await sent(thanks[0].id);
    await incoming("small-talk", "Hello again");
    const payload =
      thanks[0].data.message.attachment.payload.buttons[0].payload;
    await incoming("forged", "More", payload, "attacker");
    expect(
      (await jobs()).filter((j) => j.data.nodeId === "media"),
    ).toHaveLength(0);
    const time = Date.now();
    await incoming("click", "More", payload);
    await incoming("click", "More", payload);
    const media = (await jobs()).filter((j) => j.data.nodeId === "media");
    expect(media).toHaveLength(2);
    expect(media[0].data.message.attachment.payload.url).toBe(
      "https://example.com/image.png",
    );
    expect(media[0].due).toBeGreaterThanOrEqual(time + 5000);
    expect(media[0].due).toBeLessThanOrEqual(Date.now() + 5100);
    expect(media[1].data.afterJob).toBe(media[0].id);
    await sent(media[0].id);
    const final = (await jobs()).find((j) => j.id === media[1].id)!;
    expect(final.due).toBeGreaterThanOrEqual(Date.now() + 2900);
    expect(final.due).toBeLessThanOrEqual(Date.now() + 3100);
  });
  it("captures a terminal collection answer without requiring a next node", async () => {
    const { published } = await interactive();
    await save({
      ...published,
      messageNodes: published.messageNodes.slice(0, 2),
      graph: { ...published.graph, edges: published.graph.edges.slice(0, 2) },
      intent: "publish",
    });
    await t.mutation(internal.delivery.ingest, {
      events: [{ ...event(), id: "terminal-comment" }],
    });
    const initial = (await jobs()).find(
      (job) =>
        job.data.commentId === "terminal-comment" && job.data.action === "dm",
    )!;
    await sent(initial.id, "terminal-recipient");
    await incoming("terminal-reply", "Hi", undefined, "terminal-recipient");
    const question = (await jobs()).find(
      (job) =>
        job.data.sessionId === initial.data.sessionId &&
        job.data.nodeId === "question",
    )!;
    await sent(question.id);
    await incoming(
      "terminal-answer",
      "terminal@example.com",
      undefined,
      "terminal-recipient",
    );
    expect(
      (await get("contacts")).items.some(
        (contact: any) => contact.fields.email === "terminal@example.com",
      ),
    ).toBe(true);
    expect(
      (await jobs()).filter(
        (job) => job.data.sessionId === initial.data.sessionId,
      ),
    ).toHaveLength(2);
  });
  it("keeps buttons available while Next Step waits for a contact reply", async () => {
    const { first } = await interactive(true);
    await sent(first.id, "recipient");
    await incoming("reply", "Hi");
    const question = (await jobs()).find(
      (job) => job.data.nodeId === "question",
    )!;
    await sent(question.id);
    await incoming("email", "jules@example.com");
    const thanks = (await jobs()).find((job) => job.data.nodeId === "thanks")!;
    await sent(thanks.id);
    expect(
      (await jobs()).filter((job) => job.data.nodeId === "media"),
    ).toHaveLength(0);
    await incoming("fallback-reply", "Tell me more");
    await incoming("fallback-reply", "Tell me more");
    expect(
      (await jobs()).filter((job) => job.data.nodeId === "media"),
    ).toHaveLength(2);
  });
  it("stops continuations when paused, outside the response window, or after uncertain content", async () => {
    const { first, published } = await interactive();
    await sent(first.id, "recipient");
    await save({ ...published, intent: "pause" });
    await incoming("paused", "Hello");
    expect(await jobs()).toHaveLength(1);
    await save({ ...published, intent: "resume" });
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "old",
          text: "Hello",
          senderId: "recipient",
          accountId: "123",
          platform: "instagram",
          timestamp: Date.now() - 25 * 3600000,
        },
      ],
    });
    expect(await jobs()).toHaveLength(1);
    await incoming("reply", "Hello");
    const question = (await jobs()).find((j) => j.data.nodeId === "question")!;
    await t.run(async (ctx) => {
      const s = new Store(ctx),
        row = await s.get("jobs", question.id);
      await s.patch(row!, { status: "processing", attempts: 1 });
    });
    await t.mutation(internal.delivery.finish, {
      id: question.id,
      attempt: 1,
      outcome: "review",
      error: "Unknown outcome",
    });
    await incoming("answer", "jules@example.com");
    expect(
      (await jobs()).filter((j) => j.data.nodeId === "thanks"),
    ).toHaveLength(0);
  });
  it("requires explicit activation for dynamic endpoints and Messenger List, and stores only verified consent", async () => {
    const { w, published, first } = await interactive();
    const dynamic = structuredClone(published);
    dynamic.messageNodes[3].blocks = [
      {
        id: "dynamic",
        type: "dynamic",
        url: "https://content.example.com/offer",
      },
    ];
    await expect(save({ ...dynamic, intent: "publish" })).rejects.toThrow(
      /DYNAMIC_CONTENT_ALLOWED_ORIGINS/,
    );
    vi.stubEnv(
      "DYNAMIC_CONTENT_ALLOWED_ORIGINS",
      "https://content.example.com",
    );
    await expect(
      save({ ...dynamic, intent: "publish" }),
    ).resolves.toMatchObject({ status: "active" });
    await sent(first.id, "recipient");
    const before = (await get("contacts")).items[0];
    expect(before.subscription).toBe("unknown");
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "optin",
          accountId: "123",
          platform: "instagram",
          senderId: "recipient",
          text: "",
          timestamp: Date.now(),
          optinStatus: "subscribed",
        },
      ],
    });
    expect((await get("contacts")).items[0].subscription).toBe("subscribed");
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "stop",
          accountId: "123",
          platform: "instagram",
          senderId: "recipient",
          text: "",
          timestamp: Date.now(),
          optinStatus: "unsubscribed",
        },
      ],
    });
    expect((await get("contacts")).items[0].fields.subscription_status).toBe(
      "unsubscribed",
    );
    expect((await get("contacts")).items[0].fields.subscribed).toMatch(
      /^\d{4}-\d{2}-\d{2}T/,
    );
    // A separate connected Facebook account is required for its consent widget.
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.remove(await s.get("channels", channel.id));
      await s.put("channels", {
        id: "facebook:123",
        workspace: w.id,
        pageId: "123",
        data: {
          ...channel,
          id: "facebook:123",
          platform: "facebook",
          pageId: "123",
        },
        token: encrypt("fixture-token"),
      });
    });
    const widget = {
      ...dynamic,
      platform: "facebook",
      channelId: "facebook:123",
    };
    widget.messageNodes[3].blocks = [
      {
        id: "subscribe",
        type: "messenger_list",
        title: "Get updates",
        imageUrl: "https://example.com/image.png",
        timezone: "UTC",
      },
    ];
    await expect(save({ ...widget, intent: "publish" })).rejects.toThrow(
      /META_MARKETING_MESSAGES_ENABLED/,
    );
    vi.stubEnv("META_MARKETING_MESSAGES_ENABLED", "true");
    await expect(save({ ...widget, intent: "publish" })).resolves.toMatchObject(
      { status: "active" },
    );
    widget.messageNodes.push({
      id: "subscribed",
      name: "Subscribed",
      blocks: [
        {
          id: "confirmed",
          type: "text",
          text: "Thanks for subscribing",
          buttons: [],
        },
      ],
      quickReplies: [],
    });
    widget.graph.edges.push({
      id: "subscribed",
      source: "media",
      sourceHandle: "optin",
      target: "subscribed",
    });
    widget.messageNodes.push({
      id: "subscription-fallback",
      name: "Fallback",
      blocks: [
        {
          id: "fallback-text",
          type: "text",
          text: "Default continuation",
          buttons: [],
        },
      ],
      quickReplies: [],
    });
    widget.messageNodes[3].blocks.unshift({
      id: "subscription-intro",
      type: "text",
      text: "Choose an offer or subscribe",
      buttons: [
        { id: "widget-other", title: "Other offer", action: "node", url: "" },
      ],
    });
    widget.graph.edges.push(
      {
        id: "subscription-next",
        source: "media",
        sourceHandle: "next",
        target: "subscription-fallback",
      },
      {
        id: "subscription-other",
        source: "media",
        sourceHandle: "widget-other",
        target: "subscription-fallback",
      },
    );
    const subscribedFlow = await save({ ...widget, intent: "publish" });
    await t.run(async (ctx) => {
      const s = new Store(ctx),
        session = await s.get("message_sessions", first.data.sessionId, w.id);
      await s.patch(session!, {
        channelId: "facebook:123",
        data: {
          ...session!.data,
          flow: subscribedFlow,
          currentNodeId: "media",
          ready: true,
          waiting: widget.messageNodes[3].blocks.at(-1),
        },
      });
    });
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "widget-plain-reply",
          accountId: "123",
          platform: "facebook",
          senderId: "recipient",
          text: "Hello",
          timestamp: Date.now(),
        },
      ],
    });
    expect(
      (await jobs()).filter((job) =>
        ["subscription-fallback", "subscribed"].includes(job.data.nodeId),
      ),
    ).toHaveLength(0);
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "widget-confirmed",
          accountId: "123",
          platform: "facebook",
          senderId: "recipient",
          text: "",
          timestamp: Date.now(),
          optinStatus: "subscribed",
          payload: `mc:${first.data.sessionId}:media:optin`,
        },
      ],
    });
    expect(
      (await jobs()).filter((job) => job.data.nodeId === "subscribed"),
    ).toHaveLength(1);
    expect(
      (await jobs()).filter(
        (job) => job.data.nodeId === "subscription-fallback",
      ),
    ).toHaveLength(0);
  });
});
