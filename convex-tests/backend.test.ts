import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import type { FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { createHmac } from "node:crypto";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { encrypt } from "../lib/security";
import { Store } from "../convex/store";
import type { AutomationStep } from "../lib/automation-steps";
import {
  META_CONNECTION_REVISION,
  requiredMetaPermissions,
} from "../lib/meta-connection";

// Raw dispatch remains untrusted here; runtime assertions cover each response.
// Application callers use the concrete contracts in lib/backend.ts.
const rawGet = internal.api.get as FunctionReference<
  "query",
  "internal",
  {
    name: string;
    q?: Record<string, string>;
    credential?: { gateway: string; session: string };
  },
  any
>;
const rawUpdate = internal.api.update as FunctionReference<
  "mutation",
  "internal",
  {
    name: string;
    method: string;
    body: any;
    q?: Record<string, string>;
    credential?: { gateway: string; session: string };
  },
  any
>;
const modules = import.meta.glob("../convex/**/*.ts");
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
  return {
    w,
    draft: { ...draft, draftVersion: published.draftVersion },
    published,
  };
}
const accountCatalog = (): Promise<any> =>
  alice().query(api.account.catalog, {});
function delayWaiting(session: import("../convex/store").Row | null): {
  due: number;
  token: string;
} {
  const waiting = session?.data.waiting;
  if (
    waiting?.type !== "smart_delay" ||
    typeof waiting.due !== "number" ||
    typeof waiting.token !== "string"
  )
    throw new Error("Expected a persisted smart delay.");
  return { due: waiting.due, token: waiting.token };
}
async function jobs(): Promise<import("../convex/store").Row[]> {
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
    expect(await get("contactCount")).toBe(1);
    expect(detail.metrics.runs).toBe(2);
    expect(detail.metrics.uniqueContacts).toBe(1);
    expect((await get("contacts")).items[0].subscription).toBe("unknown");
  });
  it("saves removal of a draft trigger without changing live delivery and rejects publishing the empty trigger", async () => {
    const { published } = await seed();
    const empty = await save({
      ...published,
      commentTriggerConfigured: false,
      intent: "save",
    });
    expect(empty.commentTriggerConfigured).toBe(false);
    expect(empty.published.commentTriggerConfigured).not.toBe(false);
    await expect(save({ ...empty, intent: "publish" })).rejects.toThrow(
      "Add a trigger before publishing.",
    );
    const resumed = await save({ ...empty, intent: "resume" });
    expect(resumed.published.commentTriggerConfigured).not.toBe(false);
    const restored = await save({
      ...empty,
      commentTriggerConfigured: true,
      intent: "publish",
    });
    expect(restored.published.commentTriggerConfigured).toBe(true);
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
      {
        id: published.id,
        action: "move",
        folderId: folder.id,
        expectedVersion: published.draftVersion,
      },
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
    expect((await get("contacts", { tag: tag.id })).items).toHaveLength(1);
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
      {
        id: published.id,
        action: "move",
        folderId: child.id,
        expectedVersion: published.draftVersion,
      },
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
  it.each([false, true])(
    "records revoked grant errors without flagging a newer reconnect (%s)",
    async (reconnected) => {
      await seed();
      vi.stubEnv("DELIVERY_MODE", "live");
      vi.stubEnv("APP_ENVIRONMENT", "production");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          if (reconnected)
            await t.run(async (ctx) => {
              const s = new Store(ctx),
                channel = (await ctx.db.query("channels").collect())[0];
              await s.patch(channel, {
                data: { ...channel.data, connectedAt: "newer-connection" },
              });
            });
          return Response.json(
            { error: { code: 190, message: "Expired token" } },
            { status: 400 },
          );
        }),
      );
      const job = await oneClaim();
      await t.action(internal.send.deliver, {
        id: job.id,
        attempt: job.attempts,
      });
      const [channel] = await get("channels");
      expect(channel.reauthorizationRequired === true).toBe(!reconnected);
      expect((await jobs()).find((j) => j.id === job.id)?.status).toBe(
        "failed",
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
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
  it("does not let a duplicate action cancel an already authorized provider request after pause", async () => {
    const { published } = await seed();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "production");
    let release!: (response: Response) => void, started!: () => void;
    const waiting = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        started();
        return gate;
      }),
    );
    const job = await oneClaim();
    const result = t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    await waiting;
    await save({ ...published, intent: "pause" });
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    expect((await jobs()).find((row) => row.id === job.id)!.status).toBe(
      "processing",
    );
    release(Response.json({ message_id: "already-authorized-fixture" }));
    await result;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await jobs()).find((row) => row.id === job.id)!.status).toBe(
      "sent",
    );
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
  const authorize = async (
    items: (ReturnType<typeof asset> & {
      connection?: { revision: number; permissions: string[] };
    })[] = [asset()],
  ) =>
    alice().mutation(internal.account.change, {
      kind: "saveAssets",
      body: { items },
    });
  const connectAccount = (assetId = "alice:facebook:111") =>
    alice().action(internal.integrations.execute, {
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
    const catalog = await accountCatalog();
    expect(catalog.items).toHaveLength(2);
    expect(catalog.items.every((item: any) => !item.connected)).toBe(true);
    expect(catalog.items[0].pictureUrl).toMatch(/^https:/);
    expect(JSON.stringify(catalog)).not.toMatch(/token|cipher|private-page/);
    expect((await bob().query(api.account.catalog, {})).items).toEqual([]);
    await expect(t.query(api.account.catalog, {})).rejects.toThrow(/Sign in/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([1, 2])(
    "lists %i Business Suite Instagram accounts until one is explicitly chosen",
    async (count) => {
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
                scopes: requiredMetaPermissions("instagram"),
              },
            });
          if (url.pathname.endsWith("/me/businesses"))
            return Response.json({ data: [] });
          if (url.pathname.endsWith("/111/subscribed_apps"))
            return Response.json({ success: true });
          expect(url.pathname).toMatch(/me\/accounts$/);
          return Response.json({
            data: Array.from({ length: count }, (_, index) => ({
              id: index === 0 ? "111" : "333",
              name: "Studio Page",
              access_token: "private-page-token",
              picture: {
                data: { url: "https://images.example.test/facebook.jpg" },
              },
              instagram_business_account: {
                id: index === 0 ? "222" : "444",
                username: "studio_ig",
                profile_picture_url:
                  "https://images.example.test/instagram.jpg",
              },
            })),
          });
        }),
      );
      const { state } = await alice().action(internal.integrations.execute, {
        name: "account.oauth.start",
        body: { platform: "instagram" },
      });
      const result = await alice().action(internal.integrations.execute, {
        name: "account.oauth.exchange",
        body: { state, code: "one-time-code" },
      });
      expect(result).toEqual({
        count,
        platform: "instagram",
        warnings: [],
        chooseAccount: true,
      });
      const catalog = await accountCatalog();
      expect(catalog.items.map((item: any) => item.pictureUrl)).toEqual(
        ["https://images.example.test/instagram.jpg"].concat(
          count === 2 ? ["https://images.example.test/instagram.jpg"] : [],
        ),
      );
      expect((await bob().query(api.account.catalog, {})).items).toEqual([]);
      expect(catalog.items.every((item: any) => !item.connected)).toBe(true);
      expect(JSON.stringify(catalog)).not.toMatch(/private-user|private-page/);
      expect(
        await t.run((ctx) => ctx.db.query("workspaces").collect()),
      ).toHaveLength(0);
      expect(
        (fetch as any).mock.calls.some(([url]: [string]) =>
          String(url).includes("subscribed_apps"),
        ),
      ).toBe(false);
      await expect(
        bob().action(internal.integrations.execute, {
          name: "account.connect",
          body: { assetId: catalog.items[0].assetId },
        }),
      ).rejects.toThrow();
      await connectAccount(catalog.items[0].assetId);
      expect(
        await t.run((ctx) => ctx.db.query("workspaces").collect()),
      ).toHaveLength(1);
      expect(
        (await accountCatalog()).items.filter((item: any) => item.connected),
      ).toHaveLength(1);
      expect(await jobs()).toHaveLength(0);
    },
  );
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
      (await accountCatalog()).items.filter((i: any) => i.connected),
    ).toHaveLength(2);
    const second = (fetch as any).mock.calls[1];
    expect(JSON.parse(second[1].body).subscribed_fields).toEqual([
      "feed",
      "messages",
      "messaging_postbacks",
      "messaging_optins",
      "messaging_referrals",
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
  function reconnectProvider({
    omitTarget = false,
    missingPermission = false,
    subscribed = true,
  } = {}) {
    vi.stubEnv("META_APP_ID", "fixture-app");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/oauth/access_token"))
          return Response.json({ access_token: "fresh-user-token" });
        if (url.pathname.endsWith("/debug_token"))
          return Response.json({
            data: {
              app_id: "fixture-app",
              is_valid: true,
              scopes: [
                ...new Set([
                  ...requiredMetaPermissions("facebook"),
                  ...requiredMetaPermissions("instagram"),
                ]),
              ].filter(
                (scope) =>
                  !missingPermission || scope !== "business_management",
              ),
            },
          });
        if (url.pathname.endsWith("/me/businesses"))
          return Response.json({ data: [] });
        if (url.pathname.endsWith("/me/accounts"))
          return Response.json({
            data: [
              ...(!omitTarget
                ? [
                    {
                      id: "111",
                      name: "Studio Page",
                      access_token: "fresh-page-token",
                      instagram_business_account: {
                        id: "222",
                        username: "studio_ig",
                      },
                    },
                  ]
                : []),
              {
                id: "333",
                name: "Other Page",
                access_token: "other-page-token",
              },
            ],
          });
        expect(url.pathname).toMatch(/\/111\/subscribed_apps$/);
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("Authorization")).toBe(
          "Bearer fresh-page-token",
        );
        expect(JSON.parse(String(init?.body)).subscribed_fields).toContain(
          "messaging_referrals",
        );
        return Response.json({ success: subscribed });
      }),
    );
  }
  const reconnect = async (platform: "facebook" | "instagram" = "facebook") => {
    const reconnectId =
      platform === "facebook" ? "facebook:111" : "instagram:222";
    const { state } = await alice().action(internal.integrations.execute, {
      name: "account.oauth.start",
      body: { platform, reconnectId },
    });
    return alice().action(internal.integrations.execute, {
      name: "account.oauth.exchange",
      // The OAuth state, not a return-request identifier, chooses the workspace.
      body: { state, code: "one-time-code", reconnectId: "facebook:333" },
    });
  };
  it.each(["facebook", "instagram"] as const)(
    "persists %s reconnect in the OAuth callback and retains it after switching away and back",
    async (platform) => {
      await authorize([asset(), asset("instagram", "222")]);
      provider();
      const facebook = await connectAccount();
      const instagram = await connectAccount("alice:instagram:222");
      const selected = platform === "facebook" ? facebook : instagram;
      const other = platform === "facebook" ? instagram : facebook;
      await alice().mutation(rawUpdate, {
        name: "workspaces",
        method: "POST",
        body: { action: "switch", id: selected.workspace.id },
      });
      await alice().mutation(rawUpdate, {
        name: "channels",
        method: "POST",
        body: { id: selected.channel.id, action: "disable" },
      });
      reconnectProvider();
      const result = await reconnect(platform);
      expect(result.reconnected).toBe(true);
      expect(result.reconnectId).toBe(selected.channel.id);
      expect(JSON.stringify(result)).not.toMatch(/token|assetId/);
      expect((await get("channels"))[0].reconnect).toBeNull();
      expect((await get("channels"))[0].enabled).toBe(false);
      await alice().mutation(rawUpdate, {
        name: "workspaces",
        method: "POST",
        body: { action: "switch", id: other.workspace.id },
      });
      expect((await get("channels"))[0].reconnect.reason).toBe("update");
      await alice().mutation(rawUpdate, {
        name: "workspaces",
        method: "POST",
        body: { action: "switch", id: selected.workspace.id },
      });
      expect((await get("channels"))[0].reconnect).toBeNull();
      expect(
        (await accountCatalog()).items.find(
          (item: any) => item.id === selected.channel.id,
        ).reconnect,
      ).toBeUndefined();
      expect(
        await t.run((ctx) => ctx.db.query("workspaces").collect()),
      ).toHaveLength(2);
      expect(await jobs()).toHaveLength(0);
    },
  );
  it.each([
    [{ omitTarget: true }, /did not grant access.*this workspace/],
    [{ missingPermission: true }, /did not grant all permissions/],
    [{ subscribed: false }, /did not confirm the connection/],
  ] as const)(
    "keeps the stored notice when reconnect cannot complete (%j)",
    async (options, message) => {
      await authorize([asset(), asset("instagram", "222")]);
      provider();
      const initial = await connectAccount();
      reconnectProvider(options);
      await expect(reconnect()).rejects.toThrow(message);
      const [stored] = await get("channels");
      expect(stored.connectedAt).toBe(initial.channel.connectedAt);
      expect(stored.connection).toBeUndefined();
      expect(stored.reconnect.reason).toBe("update");
      expect(await jobs()).toHaveLength(0);
      if ("omitTarget" in options || "missingPermission" in options)
        expect(
          (fetch as any).mock.calls.some(([url]: [URL]) =>
            String(url).includes("subscribed_apps"),
          ),
        ).toBe(false);
    },
  );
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
    await alice().action(internal.integrations.execute, {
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
  it("only clears the account reconnect notice after refreshed authorization and a confirmed subscription", async () => {
    await authorize();
    provider();
    const first = await connectAccount();
    expect((await accountCatalog()).items[0].reconnect.reason).toBe("update");
    await authorize([
      {
        ...asset(),
        connection: {
          revision: META_CONNECTION_REVISION,
          permissions: requiredMetaPermissions("facebook"),
        },
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: false })),
    );
    await expect(connectAccount()).rejects.toThrow(/did not confirm/);
    expect((await accountCatalog()).items[0].reconnect.reason).toBe("update");
    provider();
    const current = await connectAccount();
    expect(current.workspace.id).toBe(first.workspace.id);
    expect(current.channel.connection.revision).toBe(META_CONNECTION_REVISION);
    expect((await accountCatalog()).items[0].reconnect).toBeUndefined();
    expect((await bob().query(api.account.catalog, {})).items).toEqual([]);
  });
  it("keeps denied permissions visible even when Meta accepts the Page subscription", async () => {
    await authorize([
      {
        ...asset(),
        connection: {
          revision: META_CONNECTION_REVISION,
          permissions: requiredMetaPermissions("facebook").filter(
            (scope) => scope !== "pages_messaging",
          ),
        },
      },
    ]);
    provider();
    await connectAccount();
    expect((await accountCatalog()).items[0].reconnect.reason).toBe(
      "permissions",
    );
  });
  it("clears only the reconnected workspace even when OAuth refreshes assets for several Pages", async () => {
    const other = asset("facebook", "333", "333");
    await authorize([asset(), other]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true })),
    );
    const first = await connectAccount();
    const second = await connectAccount("alice:facebook:333");
    const connection = {
      revision: META_CONNECTION_REVISION,
      permissions: requiredMetaPermissions("facebook"),
    };
    await authorize([
      { ...asset(), connection },
      { ...other, connection },
    ]);
    await connectAccount();
    const catalog = await accountCatalog();
    expect(
      catalog.items.find((item: any) => item.id === "facebook:111").reconnect,
    ).toBeUndefined();
    expect(
      catalog.items.find((item: any) => item.id === "facebook:333").reconnect
        .reason,
    ).toBe("update");
    expect((await get("channels"))[0].reconnect).toBeNull();
    await alice().mutation(rawUpdate, {
      name: "workspaces",
      method: "POST",
      body: { action: "switch", id: second.workspace.id },
    });
    expect((await get("channels"))[0].id).toBe("facebook:333");
    expect((await get("channels"))[0].reconnect.reason).toBe("update");
    await alice().mutation(rawUpdate, {
      name: "workspaces",
      method: "POST",
      body: { action: "switch", id: first.workspace.id },
    });
    expect((await get("channels"))[0].reconnect).toBeNull();
  });
  it("an identity-only check cannot acknowledge a connection update or clear lost messaging access", async () => {
    await authorize();
    provider();
    const connected = await connectAccount();
    await t.run(async (ctx) => {
      const s = new Store(ctx),
        row = (await s.get(
          "channels",
          "facebook:111",
          connected.workspace.id,
        ))!;
      await s.patch(row, {
        data: { ...row.data, reauthorizationRequired: true },
      });
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id: "111" })),
    );
    await alice().action(internal.integrations.execute, {
      name: "channels.check",
      body: { id: "facebook:111" },
    });
    const [checked] = await get("channels");
    expect(checked.health).toBe("healthy");
    expect(checked.connection).toBeUndefined();
    expect(checked.reauthorizationRequired).toBe(true);
    expect((await accountCatalog()).items[0].reconnect.reason).toBe(
      "authorization",
    );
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
      bob().action(internal.integrations.execute, {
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
    const { state } = await alice().action(internal.integrations.execute, {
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
    const later = await alice().action(internal.integrations.execute, {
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
    const { state } = await alice().action(internal.integrations.execute, {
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
      bob().action(internal.integrations.execute, {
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
      t.action(internal.integrations.execute, {
        name: "webhook",
        body: { raw, signature: "forged" },
      }),
    ).rejects.toThrow(/signature/);
    const signature = `sha256=${createHmac("sha256", "fixture-secret").update(raw).digest("hex")}`;
    expect(
      await t.action(internal.integrations.execute, {
        name: "webhook",
        body: { raw, signature },
      }),
    ).toEqual({ received: true });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("OAuth state is workspace scoped and can be consumed only once", async () => {
    await create();
    await create(bob(), "Bob");
    const { state } = await alice().action(internal.integrations.execute, {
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
    const { state } = await alice().action(internal.integrations.execute, {
      name: "oauth.start",
      body: { platform: "instagram" },
    });
    const { key } = await alice().action(internal.integrations.execute, {
      name: "oauth.exchange",
      body: { state, code: "one-time-code" },
    });
    const result = await alice().action(internal.integrations.execute, {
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
      bob().action(internal.integrations.execute, {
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
    expect(
      (await get("contacts")).items.find(
        (person: any) => person.authorId === "999",
      ).fields.email,
    ).toBe("jules@example.com");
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
      draftVersion: (await get("automations", { id: dynamic.id })).automation
        .draftVersion,
      entryTriggers: undefined,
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
    const subscribedFlow = await save({
      ...widget,
      expectedVersion: (await get("automations", { id: widget.id })).automation
        .draftVersion,
      intent: "publish",
    });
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

describe("automation control steps", () => {
  const textNode = (id: string) => ({
    id,
    name: id,
    sendMode: "within_window",
    blocks: [
      { id: `${id}-text`, type: "text", text: `${id}: {{email}}`, buttons: [] },
    ],
    quickReplies: [],
  });
  const edge = (source: string, sourceHandle: string, target: string) => ({
    id: `${source}:${sourceHandle}`,
    source,
    sourceHandle,
    target,
  });
  async function setup(
    steps: AutomationStep[],
    edges: ReturnType<typeof edge>[],
    beforePublish?: (workspace: string) => Promise<void>,
  ) {
    const { w, draft } = await seed();
    await beforePublish?.(w.id);
    const flow = await save({
      ...draft,
      publicReply: "",
      replyVariants: [],
      messageNodes: [
        {
          id: "private-reply",
          name: "Entry",
          blocks: [
            {
              id: "entry-text",
              type: "text",
              text: "Reply to continue",
              buttons: [],
            },
          ],
          quickReplies: [],
        },
        textNode("yes-message"),
        textNode("no-message"),
      ],
      steps,
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "trigger", source: "comment-trigger", target: "private-reply" },
          edge("private-reply", "response", steps[0].id),
          ...edges,
        ],
      },
      intent: "publish",
    });
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    const first = (await jobs())[0];
    await t.run(async (ctx) =>
      new Store(ctx).patch((await new Store(ctx).get("jobs", first.id))!, {
        status: "processing",
        attempts: 1,
      }),
    );
    await t.mutation(internal.delivery.finish, {
      id: first.id,
      attempt: 1,
      outcome: "sent",
      error: "",
      providerId: "fixture",
      recipientId: "recipient",
    });
    return { w, flow, first };
  }
  async function reply(text = "help", id = "reply") {
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id,
          text,
          senderId: "recipient",
          accountId: "123",
          platform: "instagram",
          timestamp: Date.now(),
        },
      ],
    });
  }
  const condition: AutomationStep = {
    id: "condition",
    name: "Condition",
    type: "condition",
    field: "email",
    operator: "equals",
    value: "test@example.com",
  };
  it("updates real contact fields before routing and delivers only the matching branch", async () => {
    const actions: AutomationStep = {
      id: "actions",
      name: "Actions",
      type: "actions",
      actions: [
        { type: "set_field", field: "email", value: "test@example.com" },
      ],
    };
    const { w } = await setup(
      [actions, condition],
      [
        edge("actions", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await reply();
    const queued = (await jobs()).filter((j) => j.status === "pending");
    expect(queued.map((j) => j.data.nodeId)).toEqual(["yes-message"]);
    expect(queued[0].data.message.text).toBe("yes-message: test@example.com");
    expect(queued[0].data.sendMode).toBe("within_window");
    const people = await t.run((ctx) => new Store(ctx).all("contacts", w.id));
    expect(people[0].fields?.email).toBe("test@example.com");
  });
  it.each([0, 0.99])(
    "chooses exactly one weighted output at %s",
    async (random) => {
      const step: AutomationStep = {
        id: "random",
        name: "Randomizer",
        type: "randomizer",
        branches: [
          { id: "a", name: "A", weight: 20 },
          { id: "b", name: "B", weight: 80 },
        ],
      };
      await setup(
        [step],
        [edge(step.id, "a", "yes-message"), edge(step.id, "b", "no-message")],
      );
      const spy = vi.spyOn(Math, "random").mockReturnValue(random);
      try {
        await reply();
      } finally {
        spy.mockRestore();
      }
      expect(
        (await jobs())
          .filter((j) => j.status === "pending")
          .map((j) => j.data.nodeId),
      ).toEqual([random === 0 ? "yes-message" : "no-message"]);
    },
  );
  it("keeps a contact on its saved randomizer branch across separate conversations", async () => {
    const step: AutomationStep = {
      id: "random",
      name: "Randomizer",
      type: "randomizer",
      randomEveryTime: false,
      branches: [
        { id: "a", name: "A", weight: 50 },
        { id: "b", name: "B", weight: 50 },
      ],
    };
    const { w, flow, first } = await setup(
      [step],
      [edge("random", "a", "yes-message"), edge("random", "b", "no-message")],
    );
    const spy = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      await reply();
      vi.setSystemTime(Date.now() + 10);
      await t.mutation(internal.delivery.ingest, {
        events: [{ ...event(), id: "comment-2" }],
      });
      const next = (await jobs()).find(
        (j) => j.data.nodeId === "private-reply" && j.id !== first.id,
      )!;
      await t.run(async (ctx) =>
        new Store(ctx).patch((await new Store(ctx).get("jobs", next.id))!, {
          status: "processing",
          attempts: 1,
        }),
      );
      await t.mutation(internal.delivery.finish, {
        id: next.id,
        attempt: 1,
        outcome: "sent",
        error: "",
        providerId: "second",
        recipientId: "recipient",
      });
      spy.mockReturnValue(0.99);
      await reply("help again", "reply-2");
      expect(
        (await jobs()).filter((j) => j.data.nodeId === "yes-message"),
      ).toHaveLength(2);
      expect(
        (await jobs()).filter((j) => j.data.nodeId === "no-message"),
      ).toHaveLength(0);
      const contact = (
        await t.run((ctx) => new Store(ctx).all("contacts", w.id))
      )[0];
      expect(contact.randomizerChoices?.[`${flow.id}:random`]).toBe("a");
    } finally {
      spy.mockRestore();
    }
  });
  it("schedules a specific date in account timezone and stops a past-date path", async () => {
    vi.setSystemTime(Date.parse("2026-11-13T00:00Z"));
    const step: AutomationStep = {
      id: "wait",
      name: "Smart Delay",
      type: "smart_delay",
      mode: "date",
      dateTime: "2026-11-14T09:00",
      duration: 1,
      unit: "minutes",
    };
    const { w, first } = await setup(
      [step, condition],
      [
        edge("wait", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
      async (workspace) => {
        await t.run((ctx) =>
          new Store(ctx).put("workspace_settings", {
            id: workspace,
            workspace,
            data: { timezone: "Asia/Tokyo" },
          }),
        );
      },
    );
    await reply();
    let session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(delayWaiting(session).due).toBe(Date.parse("2026-11-14T00:00Z"));
    // Re-entering the same published date after it has passed must not advance.
    vi.setSystemTime(Date.parse("2026-11-15T00:00Z"));
    await t.run(async (ctx) => {
      const { enqueueNode } = await import("../convex/conversation");
      await enqueueNode(new Store(ctx), ctx, session!, "wait", "past-date");
    });
    session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(session!.data.stepError).toMatch(/already passed/);
    expect(
      (await jobs()).filter((j) => j.data.nodeId !== "private-reply"),
    ).toHaveLength(0);
  });
  it("moves delivery into allowed hours and rechecks a late scheduled callback", async () => {
    vi.setSystemTime(Date.parse("2026-11-13T16:59:30Z"));
    const step: AutomationStep = {
      id: "wait",
      name: "Smart Delay",
      type: "smart_delay",
      duration: 1,
      unit: "minutes",
      sendHours: { start: "09:00", end: "17:00" },
    };
    const { w, first } = await setup(
      [step, condition],
      [
        edge("wait", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await reply();
    let session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(delayWaiting(session).due).toBe(Date.parse("2026-11-14T09:00Z"));
    const args = {
      sessionId: session!.id,
      workspace: w.id,
      nodeId: "wait",
      token: delayWaiting(session).token,
      eventKey: "resume",
    };
    vi.setSystemTime(Date.parse("2026-11-14T20:00Z"));
    await t.mutation(internal.delivery.resumeStep, args);
    expect(await jobs()).toHaveLength(1);
    session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(delayWaiting(session).due).toBe(Date.parse("2026-11-15T09:00Z"));
    vi.setSystemTime(Date.parse("2026-11-15T09:00Z"));
    await t.mutation(internal.delivery.resumeStep, args);
    expect(
      (await jobs()).filter((j) => j.data.nodeId === "no-message"),
    ).toHaveLength(1);
  });
  it("durably resumes a delay once, preserves new replies, and rejects early or foreign callbacks", async () => {
    const delay: AutomationStep = {
      id: "wait",
      name: "Smart Delay",
      type: "smart_delay",
      duration: 1,
      unit: "minutes",
    };
    const { w, first } = await setup(
      [delay, condition],
      [
        edge("wait", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await reply();
    const session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    const args = {
      sessionId: session!.id,
      workspace: w.id,
      nodeId: "wait",
      token: delayWaiting(session).token,
      eventKey: "resume",
    };
    await t.mutation(internal.delivery.resumeStep, args);
    expect(await jobs()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 60001);
    await reply("New answer", "reply-during-delay");
    const refreshed = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(refreshed!.data.variables.last_text_input).toBe("New answer");
    await t.mutation(internal.delivery.interact, {
      events: [
        {
          id: "consent-during-delay",
          text: "",
          senderId: "recipient",
          accountId: "123",
          platform: "instagram",
          timestamp: Date.now(),
          optinStatus: "subscribed",
        },
      ],
    });
    const consenting = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    expect(consenting!.data.variables.subscription_status).toBe("subscribed");
    expect(consenting!.data.variables.last_text_input).toBe("New answer");
    expect(
      (await t.run((ctx) => new Store(ctx).all("contacts", w.id)))[0].fields
        ?.subscription_status,
    ).toBe("subscribed");
    await t.mutation(internal.delivery.resumeStep, {
      ...args,
      workspace: "someone-else",
    });
    expect(await jobs()).toHaveLength(1);
    await t.mutation(internal.delivery.resumeStep, args);
    await t.mutation(internal.delivery.resumeStep, args);
    expect(
      (await jobs())
        .filter((j) => j.status === "pending")
        .map((j) => j.data.nodeId),
    ).toEqual(["no-message"]);
  });
  it("does not resume a paused automation after a delay", async () => {
    const delay: AutomationStep = {
      id: "wait",
      name: "Smart Delay",
      type: "smart_delay",
      duration: 1,
      unit: "seconds",
    };
    const { w, first, flow } = await setup(
      [delay, condition],
      [
        edge("wait", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await reply();
    const session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    await save({ ...flow, intent: "pause" });
    vi.setSystemTime(Date.now() + 1001);
    await t.mutation(internal.delivery.resumeStep, {
      sessionId: session!.id,
      workspace: w.id,
      nodeId: "wait",
      token: delayWaiting(session).token,
      eventKey: "resume",
    });
    expect(await jobs()).toHaveLength(1);
  });
  it("allows a fresh reply after resume to create a new delay in an older conversation", async () => {
    const delay: AutomationStep = {
      id: "wait",
      name: "Wait",
      type: "smart_delay",
      duration: 1,
      unit: "seconds",
    };
    const { w, first, flow } = await setup(
      [delay, condition],
      [
        edge("wait", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await save({ ...flow, intent: "pause" });
    await save({ ...flow, intent: "resume" });
    await reply("A fresh authorized reply", "after-resume");
    const session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    vi.setSystemTime(delayWaiting(session).due + 1);
    await t.mutation(internal.delivery.resumeStep, {
      workspace: w.id,
      sessionId: session!.id,
      nodeId: "wait",
      token: delayWaiting(session).token,
      eventKey: "after-resume",
    });
    expect(
      (await jobs()).filter((job) => job.data.nodeId === "no-message"),
    ).toHaveLength(1);
  });
  it("adds and removes workspace tags in sequence around a durable delay", async () => {
    const add: AutomationStep = {
      id: "tag",
      name: "Add tag",
      type: "actions",
      actions: [{ type: "add_tag", tagId: "customer" }],
    };
    const wait: AutomationStep = {
      id: "wait",
      name: "Wait",
      type: "smart_delay",
      duration: 1,
      unit: "seconds",
    };
    const remove: AutomationStep = {
      id: "untag",
      name: "Remove tag",
      type: "actions",
      actions: [{ type: "remove_tag", tagId: "customer" }],
    };
    const { w, first } = await setup(
      [add, wait, remove, condition],
      [
        edge("tag", "next", "wait"),
        edge("wait", "next", "untag"),
        edge("untag", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
      async (workspace) => {
        await t.run(async (ctx) =>
          new Store(ctx).put("tags", {
            id: "customer",
            workspace,
            name: "Customer",
          }),
        );
      },
    );
    await reply();
    expect(
      await t.run((ctx) => new Store(ctx).all("contact_tags", w.id)),
    ).toHaveLength(1);
    const session = await t.run((ctx) =>
      new Store(ctx).get("message_sessions", first.data.sessionId, w.id),
    );
    vi.setSystemTime(Date.now() + 1001);
    await t.mutation(internal.delivery.resumeStep, {
      sessionId: session!.id,
      workspace: w.id,
      nodeId: "wait",
      token: delayWaiting(session).token,
      eventKey: "resume",
    });
    expect(
      await t.run((ctx) => new Store(ctx).all("contact_tags", w.id)),
    ).toHaveLength(0);
  });
  it("rejects foreign-workspace tags and automation targets at publication", async () => {
    const { draft } = await seed();
    const other = await create(bob(), "Other workspace");
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.put("tags", {
        id: "foreign-tag",
        workspace: other.id,
        name: "Private tag",
      });
      await s.put("automations", {
        id: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
        workspace: other.id,
        data: { ...draft, id: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa" },
      });
    });
    await expect(
      save({
        ...draft,
        steps: [
          {
            id: "bad",
            name: "Actions",
            type: "actions",
            actions: [{ type: "add_tag", tagId: "foreign-tag" }],
          },
        ],
        intent: "publish",
      }),
    ).rejects.toThrow(/existing workspace tag/);
    await expect(
      save({
        ...draft,
        steps: [
          {
            id: "bad",
            name: "Start Automation",
            type: "start_automation",
            automationId: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
          },
        ],
        intent: "publish",
      }),
    ).rejects.toThrow(/workspace's account/);
  });
  it("requires AI backend configuration at publication while preserving its draft", async () => {
    const { draft } = await seed();
    const ai = {
      id: "ai",
      name: "AI Step",
      type: "ai",
      prompt: "Help the contact",
      previewReply: "Sample",
    };
    const body = {
      ...draft,
      steps: [ai],
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "trigger", source: "comment-trigger", target: "private-reply" },
          {
            id: "internal",
            source: "comment-trigger",
            target: "public-response",
          },
          edge("private-reply", "response", "ai"),
          edge("ai", "next", "end"),
        ],
      },
      messageNodes: [
        {
          id: "private-reply",
          name: "Entry",
          blocks: [{ id: "entry", type: "text", text: "Entry", buttons: [] }],
          quickReplies: [],
        },
        textNode("end"),
      ],
    };
    const saved = await save(body);
    expect(saved.steps[0].prompt).toBe("Help the contact");
    await expect(save({ ...saved, intent: "publish" })).rejects.toThrow(
      /OPENAI_API_KEY/,
    );
  });
  it("freezes an AI reply before dispatch and reuses it on a safe Meta retry", async () => {
    vi.stubEnv("OPENAI_API_KEY", "fixture-ai-key");
    vi.stubEnv("AI_STEP_MODEL", "configured-model");
    const ai: AutomationStep = {
      id: "ai",
      name: "AI Step",
      type: "ai",
      prompt: "Help the contact",
      previewReply: "Sample",
    };
    await setup(
      [ai, condition],
      [
        edge("ai", "next", "condition"),
        edge("condition", "yes", "yes-message"),
        edge("condition", "no", "no-message"),
      ],
    );
    await reply();
    vi.stubEnv("DELIVERY_MODE", "live");
    vi.stubEnv("APP_ENVIRONMENT", "development");
    vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
    let aiCalls = 0,
      metaCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (String(url).startsWith("https://api.openai.com/")) {
          aiCalls++;
          return Response.json({
            choices: [
              {
                message: { content: "Generated answer" },
                finish_reason: "stop",
              },
            ],
          });
        }
        metaCalls++;
        expect(JSON.parse(String(init?.body)).message.text).toBe(
          "Generated answer",
        );
        return metaCalls === 1
          ? Response.json(
              {
                error: { code: 4, is_transient: true, message: "Rate limited" },
              },
              { status: 429 },
            )
          : Response.json({ message_id: "fixture-ai-message" });
      }),
    );
    await t.mutation(internal.delivery.pump, {});
    let job = (await jobs()).find((j) => j.data.nodeId === "ai")!;
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    job = (await jobs()).find((j) => j.id === job.id)!;
    expect(job.status).toBe("pending");
    expect(job.data.aiPrompt).toBeUndefined();
    expect(job.data.message.text).toBe("Generated answer");
    expect(job.data.text).toBe("Generated answer");
    vi.setSystemTime(job.due + 1001);
    await t.mutation(internal.delivery.pump, {});
    job = (await jobs()).find((j) => j.id === job.id)!;
    await t.action(internal.send.deliver, {
      id: job.id,
      attempt: job.attempts,
    });
    expect((await jobs()).find((j) => j.id === job.id)!.status).toBe("sent");
    expect(aiCalls).toBe(1);
    expect(metaCalls).toBe(2);
  });
  it.each(
    (["ai", "dynamic"] as const).flatMap((provider) =>
      [
        "pause",
        "pause-resume",
        "disable",
        "disconnect",
        "reconnect",
        "delivery-disabled",
        "watchdog",
      ].map((control) => ({ provider, control })),
    ),
  )(
    "reauthorizes after held $provider content before requesting Meta ($control)",
    async ({ provider, control }) => {
      vi.stubEnv("OPENAI_API_KEY", "fixture-ai-key");
      vi.stubEnv("AI_STEP_MODEL", "configured-model");
      const ai: AutomationStep = {
        id: "ai",
        name: "AI",
        type: "ai",
        prompt: "Help",
        previewReply: "Sample",
      };
      const { w, flow } = await setup(
        [ai, condition],
        [
          edge("ai", "next", "condition"),
          edge("condition", "yes", "yes-message"),
          edge("condition", "no", "no-message"),
        ],
      );
      await reply();
      vi.stubEnv("DELIVERY_MODE", "live");
      vi.stubEnv("APP_ENVIRONMENT", "development");
      vi.stubEnv("ALLOW_DEVELOPMENT_DELIVERY", "true");
      await t.mutation(internal.delivery.pump, {});
      const job = (await jobs()).find((j) => j.data.nodeId === "ai")!;
      let release!: () => void, started!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const waiting = new Promise<void>((resolve) => {
        started = resolve;
      });
      let metaCalls = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url) => {
          if (String(url).startsWith("https://api.openai.com/")) {
            started();
            await gate;
            return Response.json({
              choices: [
                { message: { content: "Held answer" }, finish_reason: "stop" },
              ],
            });
          }
          metaCalls++;
          return Response.json({ message_id: "must-not-send" });
        }),
      );
      const dynamicModule = await import("../lib/dynamic-content");
      const dynamic = vi
        .spyOn(dynamicModule, "loadDynamicContent")
        .mockImplementation(async () => {
          started();
          await gate;
          return {
            id: "dynamic",
            type: "text",
            text: "Held answer",
            buttons: [],
          };
        });
      if (provider === "dynamic")
        await t.run(async (ctx) => {
          const s = new Store(ctx),
            row = (await s.get("jobs", job.id))!;
          const {
            aiPrompt: ignoredPrompt,
            aiInput: ignoredInput,
            ...data
          } = row.data;
          void ignoredPrompt;
          void ignoredInput;
          await s.patch(row, {
            data: {
              ...data,
              dynamicUrl: "https://fixture.example.test/content",
              variables: {},
              contentBlockId: "dynamic",
              contentNode: {
                id: "ai",
                name: "Dynamic",
                blocks: [],
                quickReplies: [],
              },
            },
          });
        });
      try {
        const result = t.action(internal.send.deliver, {
          id: job.id,
          attempt: job.attempts,
        });
        await Promise.race([
          waiting,
          result.then(() => {
            throw new Error("Send returned before requesting content");
          }),
        ]);
        if (control.startsWith("pause")) {
          await save({ ...flow, intent: "pause" });
          if (control === "pause-resume")
            await save({ ...flow, intent: "resume" });
        } else if (control === "disable")
          await alice().mutation(api.workspace.setChannelEnabled, {
            workspace: w.id,
            id: flow.channelId,
            enabled: false,
          });
        else if (control === "disconnect")
          await alice().mutation(api.workspace.disconnectChannel, {
            workspace: w.id,
            id: flow.channelId,
          });
        else if (control === "reconnect")
          await t.run(async (ctx) => {
            const s = new Store(ctx),
              channel = (await s.get("channels", flow.channelId, w.id))!;
            await s.patch(channel, {
              token: encrypt("new-fixture-token"),
              data: {
                ...channel.data,
                connectedAt: new Date(Date.now() + 1000).toISOString(),
              },
            });
          });
        else if (control === "delivery-disabled")
          vi.stubEnv("DELIVERY_MODE", "disabled");
        else {
          vi.setSystemTime(Date.now() + 120001);
          await t.mutation(internal.delivery.watchdog, {
            id: job.id,
            attempt: job.attempts,
          });
        }
        release();
        await result;
        expect(metaCalls).toBe(0);
        expect((await jobs()).find((row) => row.id === job.id)!.status).toBe(
          ["delivery-disabled", "watchdog"].includes(control)
            ? "review"
            : "cancelled",
        );
      } finally {
        dynamic.mockRestore();
        release();
      }
    },
  );
  it("starts a same-account automation through a verified recipient without another private reply", async () => {
    const { w, draft: originalDraft } = await seed();
    const draft = await save({
      ...originalDraft,
      postId: "456",
      intent: "publish",
    });
    const target = await save({
      ...rule,
      name: "Target",
      postId: "789",
      publicReply: "",
      intent: "publish",
    });
    const step: AutomationStep = {
      id: "start",
      name: "Start Automation",
      type: "start_automation",
      automationId: target.id,
    };
    const flow = await save({
      ...draft,
      postId: "456",
      publicReply: "",
      replyVariants: [],
      steps: [step],
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "trigger", source: "comment-trigger", target: "private-reply" },
          edge("private-reply", "response", "start"),
        ],
      },
      intent: "publish",
    });
    await t.mutation(internal.delivery.ingest, { events: [event()] });
    const first = (await jobs())[0];
    await t.run(async (ctx) =>
      new Store(ctx).patch((await new Store(ctx).get("jobs", first.id))!, {
        status: "processing",
        attempts: 1,
      }),
    );
    await t.mutation(internal.delivery.finish, {
      id: first.id,
      attempt: 1,
      outcome: "sent",
      error: "",
      providerId: "fixture",
      recipientId: "recipient",
    });
    await reply();
    const queued = (await jobs()).find((j) => j.status === "pending")!;
    expect(queued.automationId).toBe(target.id);
    expect(queued.data.sendMode).toBe("within_window");
    expect(queued.data.recipientId).toBe("recipient");
    const runs = await t.run((ctx) => new Store(ctx).all("runs", w.id));
    expect(new Set(runs.map((r) => r.automation_id))).toEqual(
      new Set([flow.id, target.id]),
    );
    await expect(
      save({
        ...target,
        steps: [{ ...step, automationId: flow.id }],
        graph: {
          version: 1,
          positions: {},
          edges: [
            {
              id: "trigger",
              source: "comment-trigger",
              target: "private-reply",
            },
            edge("private-reply", "response", "start"),
          ],
        },
        intent: "publish",
      }),
    ).rejects.toThrow(/cycle/);
  });
});

describe("Instagram Unified Login", () => {
  const scopes = requiredMetaPermissions("instagram", "instagram_unified");
  function instagramProvider({
    ids = ["222"],
    business = "500",
    permissions = scopes,
    valid = true,
    appId = "fixture-app",
    subscribed = true,
    profileFails = false,
  } = {}) {
    vi.stubEnv("META_APP_ID", "fixture-app");
    vi.stubEnv("META_INSTAGRAM_LOGIN_CONFIG_ID", "unified-config");
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
        const url = new URL(String(input));
        expect(url.origin).toBe("https://graph.facebook.com");
        calls.push(url.pathname);
        if (url.pathname.endsWith("/oauth/access_token")) {
          expect(url.searchParams.has("fb_exchange_token")).toBe(false);
          expect(url.searchParams.get("code")).toBe("fresh-code");
          return Response.json({ access_token: "private-system-token" });
        }
        if (url.pathname.endsWith("/debug_token"))
          return Response.json({
            data: {
              app_id: appId,
              is_valid: valid,
              type: "SYSTEM_USER",
              scopes: permissions,
              expires_at: 0,
            },
          });
        expect(new Headers(init?.headers).get("Authorization")).toBe(
          "Bearer private-system-token",
        );
        if (url.pathname.endsWith("/me"))
          return Response.json({ id: "900", client_business_id: business });
        if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
          if (url.searchParams.has("after")) {
            expect(url.searchParams.get("after")).toBe("safe cursor");
            return Response.json({
              data: ids.slice(1).map((id) => ({ id, username: `brand${id}` })),
            });
          }
          return Response.json({
            data: ids.slice(0, 1).map((id) => ({ id, username: `brand${id}` })),
            ...(ids.length > 1
              ? {
                  paging: {
                    next: "https://evil.test/must-not-follow",
                    cursors: { after: "safe cursor" },
                  },
                }
              : {}),
          });
        }
        if (url.pathname.endsWith("/subscribed_apps")) {
          expect(init?.method).toBe("POST");
          expect(url.pathname).toMatch(/\/(222|333)\/subscribed_apps$/);
          const fields = JSON.parse(String(init?.body)).subscribed_fields;
          expect(fields).toContain("comments");
          expect(fields).toContain("messages");
          expect(fields).not.toContain("feed");
          return Response.json({ success: subscribed });
        }
        if (ids.some((id) => url.pathname.endsWith(`/${id}`))) {
          if (profileFails)
            return Response.json({ error: { code: 200 } }, { status: 403 });
          const id = url.pathname.split("/").at(-1);
          return Response.json({
            id,
            username: `brand${id}`,
            name: `Brand ${id}`,
            profile_picture_url: `https://images.example.test/${id}.jpg`,
          });
        }
        throw new Error(`Unexpected Unified Login request: ${url.pathname}`);
      }),
    );
    return calls;
  }
  const startInstagram = async (reconnectId?: string) =>
    alice().action(internal.integrations.execute, {
      name: "account.oauth.start",
      body: {
        platform: "instagram",
        method: "instagram_unified",
        ...(reconnectId ? { reconnectId } : {}),
      },
    });
  const exchangeInstagram = async (state: string) =>
    alice().action(internal.integrations.execute, {
      name: "account.oauth.exchange",
      body: {
        state,
        code: "fresh-code",
        method: "facebook",
        configId: "untrusted-config",
      },
    });
  it("automatically connects one fresh Instagram account without Pages and isolates its workspace", async () => {
    const calls = instagramProvider();
    const { state } = await startInstagram();
    const result = await exchangeInstagram(state);
    expect(result).toEqual({
      count: 1,
      platform: "instagram",
      warnings: [],
      connected: true,
    });
    const catalog = await accountCatalog();
    expect(catalog.items.map((i: any) => i.id)).toEqual(["instagram:222"]);
    expect(catalog.items[0].connected).toBe(true);
    expect((await bob().query(api.account.catalog, {})).items).toEqual([]);
    expect(JSON.stringify(catalog)).not.toMatch(
      /token|private-system|clientBusinessId/,
    );
    const rows = await t.run((ctx) => ctx.db.query("account_assets").collect());
    expect(rows.every((r) => r.token !== "private-system-token")).toBe(true);
    expect(rows[0].data.connection).toMatchObject({
      method: "instagram_unified",
      clientBusinessId: "500",
      configId: "unified-config",
    });
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(1);
    expect(await jobs()).toHaveLength(0);
    expect(calls.filter((p) => p.endsWith("/oauth/access_token"))).toHaveLength(
      1,
    );
    expect(calls.some((p) => /me\/(accounts|businesses)$/.test(p))).toBe(false);
    await expect(exchangeInstagram(state)).rejects.toThrow(/expired/);
  });
  it("never chooses an arbitrary Instagram account from a multi-account grant", async () => {
    const calls = instagramProvider({ ids: ["222", "333"] });
    await expect(
      exchangeInstagram((await startInstagram()).state),
    ).rejects.toThrow(/select only the Instagram account/);
    expect((await accountCatalog()).items).toEqual([]);
    expect(
      await t.run((ctx) => ctx.db.query("workspaces").collect()),
    ).toHaveLength(0);
    expect(calls.some((p) => p.endsWith("/subscribed_apps"))).toBe(false);
  });
  it("retains granted accounts when optional profile fields fail and accumulates different portfolios", async () => {
    instagramProvider({ ids: ["222"], profileFails: true });
    await exchangeInstagram((await startInstagram()).state);
    instagramProvider({ ids: ["333"], business: "501" });
    await exchangeInstagram((await startInstagram()).state);
    const catalog = await accountCatalog();
    expect(catalog.items.map((i: any) => i.id)).toEqual([
      "instagram:222",
      "instagram:333",
    ]);
    expect(catalog.items[0].username).toBe("brand222");
  });
  it.each([
    { permissions: ["instagram_basic"] },
    { valid: false },
    { appId: "another-app" },
    { business: "" },
    { ids: [] as string[] },
  ])(
    "does not save accounts for an invalid or incomplete grant: %j",
    async (options) => {
      instagramProvider(options);
      await expect(
        exchangeInstagram((await startInstagram()).state),
      ).rejects.toThrow();
      expect((await accountCatalog()).items).toEqual([]);
      expect(await jobs()).toHaveLength(0);
    },
  );
  it("scopes cancellation and state consumption to the authorizing identity", async () => {
    instagramProvider();
    const { state } = await startInstagram();
    await expect(
      bob().action(internal.integrations.execute, {
        name: "account.oauth.exchange",
        body: { state, code: "fresh-code" },
      }),
    ).rejects.toThrow(/expired/);
    await expect(
      alice().action(internal.integrations.execute, {
        name: "account.oauth.exchange",
        body: { state, cancelled: true },
      }),
    ).rejects.toThrow(/cancelled/);
    expect(fetch).not.toHaveBeenCalled();
    await expect(exchangeInstagram(state)).rejects.toThrow(/expired/);
  });
  it("upgrades an existing Instagram workspace only after the account subscription is confirmed", async () => {
    await alice().mutation(internal.account.change, {
      kind: "saveAssets",
      body: {
        items: [
          {
            platform: "instagram",
            accountId: "222",
            pageId: "111",
            name: "Existing Instagram",
            username: "existing",
            token: encrypt("old-page-token"),
          },
        ],
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true })),
    );
    const existing = await alice().action(internal.integrations.execute, {
      name: "account.connect",
      body: { assetId: "alice:instagram:222" },
    });
    const draft = await save({
      ...rule,
      channelId: "instagram:222",
      name: "Keep my draft",
    });
    instagramProvider({ subscribed: false });
    await expect(
      exchangeInstagram((await startInstagram("instagram:222")).state),
    ).rejects.toThrow(/did not confirm/);
    expect((await get("channels"))[0].reconnect.reason).toBe("update");
    instagramProvider();
    await expect(
      bob().action(internal.integrations.execute, {
        name: "account.oauth.start",
        body: {
          platform: "instagram",
          method: "instagram_unified",
          reconnectId: "instagram:222",
        },
      }),
    ).rejects.toThrow(/another account/);
    const result = await exchangeInstagram(
      (await startInstagram("instagram:222")).state,
    );
    expect(result.reconnected).toBe(true);
    const c = (await get("channels"))[0];
    expect(c.reconnect).toBeNull();
    expect(c.pageId).toBe("instagram:222");
    expect(c.connection.method).toBe("instagram_unified");
    expect(
      (await accountCatalog()).items.find((i: any) => i.id === c.id).workspace
        .id,
    ).toBe(existing.workspace.id);
    expect(
      (await get("automations")).find((a: any) => a.id === draft.id).name,
    ).toBe("Keep my draft");
    expect(await jobs()).toHaveLength(0);
  });
});
