import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import type { FunctionReference } from "convex/server";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { Store, type Row } from "../convex/store";
import type { TableNames } from "../convex/_generated/dataModel";
import { newEntryTrigger, type TriggerType } from "../lib/triggers";
import { extractMessaging } from "../lib/messaging-events";
const modules = {
  "../convex/_generated/api.js": () => import("../convex/_generated/api"),
  "../convex/api.ts": () => import("../convex/api"),
  "../convex/delivery.ts": () => import("../convex/delivery"),
  "../convex/triggers.ts": () => import("../convex/triggers"),
  "../convex/send.ts": () => import("../convex/send"),
  "../convex/integrations.ts": () => import("../convex/integrations"),
};
const update = api.api.update as FunctionReference<
  "mutation",
  "public",
  { name: string; method: string; body: any; q?: Record<string, string> },
  any
>;
const get = api.api.get as FunctionReference<
  "query",
  "public",
  { name: string; q?: Record<string, string> },
  any
>;
let t: ReturnType<typeof convexTest>;
let processed: Set<string>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-14T12:00:00Z"));
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  vi.stubEnv("DELIVERY_MODE", "disabled");
  vi.stubEnv("APP_ENVIRONMENT", "test");
  t = convexTest(schema, modules);
  processed = new Set();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
const alice = () => t.withIdentity({ subject: "trigger-owner" });
const mutate = (
  name: string,
  body: any,
  method = "POST",
  q: Record<string, string> = {},
) => alice().mutation(update, { name, body, method, q });
async function setup(platform = "instagram") {
  const ws = await mutate("workspaces", {
    action: "create",
    name: "Trigger studio",
  });
  const channel = {
    id: `${platform}:123`,
    platform,
    accountId: "123",
    pageId: "777",
    name: "Trigger account",
    username: "brand",
    connectedAt: new Date().toISOString(),
  };
  await t.run(async (ctx) => {
    await new Store(ctx).put("channels", {
      id: channel.id,
      workspace: ws.id,
      pageId: channel.pageId,
      data: channel,
      token: "unusable-test-token",
    });
  });
  return { ws, channel };
}
async function flow(type: TriggerType, config: Record<string, unknown> = {}) {
  const platform = type.startsWith("facebook-") ? "facebook" : "instagram";
  const draft = await mutate("automations", {
    name: type,
    platform,
    channelId: `${platform}:123`,
    postId: "",
    trigger: "any",
    keywords: [],
    publicReply: "",
    dm: "Trigger reply",
    link: "",
    status: "draft",
    entryTriggers: [{ ...newEntryTrigger(type), ...config }],
  });
  return mutate("automations", { ...draft, intent: "publish" });
}
const rows = (table: TableNames): Promise<Row[]> =>
  t.run(async (ctx) => (await ctx.db.query(table).collect()) as Row[]);
async function person(ws: string, overrides: Record<string, unknown> = {}) {
  const id = crypto.randomUUID();
  await t.run(async (ctx) => {
    await new Store(ctx).insert("contacts", {
      id,
      workspace: ws,
      platform: "instagram",
      account_id: "123",
      author_id: id,
      name: "Jules",
      subscription: "unknown",
      messaging_id: "999",
      last_interaction: Date.now(),
      fields: { contact_id: id },
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
      ...overrides,
    });
  });
  return id;
}
async function drainContactEvents() {
  for (let count = 0; count < 30; count++) {
    const pending = await t.run((ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    const events = pending.filter(
      (row) =>
        row.name === "triggers:contactChanged" && !processed.has(row._id),
    );
    if (!events.length) return;
    for (const row of events) {
      processed.add(row._id);
      await t.mutation(internal.triggers.contactChanged, row.args[0] as any);
    }
  }
  throw new Error("Contact event loop did not terminate.");
}
for (const type of [
  "facebook-message",
  "facebook-ad",
  "facebook-referral",
  "facebook-qr",
  "facebook-shop",
  "instagram-message",
  "instagram-story",
  "instagram-ad",
  "instagram-referral",
] as TriggerType[])
  it(`starts ${type} from the signed-event projection with a verified recipient, once`, async () => {
    const { ws } = await setup(
      type.startsWith("facebook") ? "facebook" : "instagram",
    );
    await flow(type, { ref: "route" });
    const payload = type.endsWith("ad")
      ? {
          message: {
            mid: "event",
            text: "hello",
            referral: { source: "ADS", ad_id: "ad-1", type: "OPEN_THREAD" },
          },
        }
      : type.endsWith("referral") || type === "facebook-qr"
        ? {
            referral: {
              ref: "route",
              source: "SHORTLINK",
              type: "OPEN_THREAD",
            },
          }
        : type === "instagram-story"
          ? {
              message: {
                mid: "event",
                text: "hello",
                reply_to: { story: { id: "story-1" } },
              },
            }
          : type === "facebook-shop"
            ? {
                message: {
                  mid: "event",
                  attachments: [
                    { type: "product", payload: { product_id: "p1" } },
                  ],
                },
              }
            : { message: { mid: "event", text: "hello" } };
    const events = extractMessaging({
      object: type.startsWith("facebook") ? "page" : "instagram",
      entry: [
        {
          id: "123",
          messaging: [
            {
              sender: { id: "999" },
              recipient: { id: "123" },
              timestamp: Date.now(),
              ...payload,
            },
          ],
        },
      ],
    });
    await t.mutation(internal.delivery.interact, { events });
    await t.mutation(internal.delivery.interact, { events });
    const jobs = await rows("jobs");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].workspace).toBe(ws.id);
    expect(jobs[0].data.recipientId).toBe("999");
    expect(jobs[0].data.sendMode).toBe("within_window");
    expect(jobs[0].data.commentId).toBe("");
    expect(await rows("runs")).toHaveLength(1);
  });
it("keeps live comments separate and rejects stale live events", async () => {
  await setup();
  await flow("instagram-live");
  const e = {
    id: "live",
    platform: "instagram",
    accountId: "123",
    authorId: "999",
    username: "Jules",
    postId: "media",
    text: "hello",
    timestamp: Date.now(),
    isLive: true,
  };
  await t.mutation(internal.delivery.ingest, {
    events: [
      { ...e, id: "stale", timestamp: Date.now() - 61000 },
      { ...e, id: "ordinary", isLive: false },
      e,
    ],
  });
  const jobs = await rows("jobs");
  expect(jobs).toHaveLength(1);
  expect(jobs[0].data.commentId).toBe("live");
  expect(jobs[0].data.liveComment).toBe(true);
  expect(jobs[0].data.sendMode).toBe("private_reply");
});
for (const type of [
  "contact-created",
  "custom-field",
  "system-field",
  "tag-applied",
  "tag-removed",
  "sequence-subscribed",
  "sequence-unsubscribed",
] as TriggerType[])
  it(`fires ${type} only on an actual scoped contact transition`, async () => {
    const { ws } = await setup();
    const id = await person(ws.id);
    let resourceId = "";
    if (type.startsWith("tag-"))
      resourceId = (await mutate("tags", { name: "Trigger tag" })).id;
    if (type.startsWith("sequence-")) {
      const target = await flow("instagram-message");
      resourceId = (
        await mutate("sequences", {
          name: "Sequence",
          enabled: true,
          steps: [{ automationId: target.id, delaySeconds: 60 }],
        })
      ).id;
    }
    const published = await flow(type, {
      resourceId,
      field: type === "custom-field" ? "score" : "email",
    });
    if (type === "contact-created")
      await person(ws.id, { messaging_id: "second" });
    if (type === "custom-field" || type === "system-field") {
      const body = {
        id,
        action: "set_field",
        kind: type === "custom-field" ? "custom" : "system",
        field: type === "custom-field" ? "score" : "email",
        value: type === "custom-field" ? "gold" : "jules@example.com",
      };
      await mutate("contacts", body);
      await mutate("contacts", body);
    }
    if (type.startsWith("tag-")) {
      await mutate("contacts", { id, tagId: resourceId, remove: false });
      if (type === "tag-removed") {
        await mutate("contacts", { id, tagId: resourceId, remove: true });
        await mutate("contacts", { id, tagId: resourceId, remove: true });
      }
    }
    if (type.startsWith("sequence-")) {
      await mutate("contacts", {
        id,
        action: "sequence",
        sequenceId: resourceId,
        remove: false,
      });
      await mutate("contacts", {
        id,
        action: "sequence",
        sequenceId: resourceId,
        remove: false,
      });
      if (type === "sequence-unsubscribed")
        await mutate("contacts", {
          id,
          action: "sequence",
          sequenceId: resourceId,
          remove: true,
        });
    }
    await drainContactEvents();
    await drainContactEvents();
    expect(
      (await rows("runs")).filter(
        (run: any) => run.automation_id === published.id,
      ),
    ).toHaveLength(1);
    expect(
      (await rows("jobs")).filter(
        (job: any) => job.automationId === published.id,
      ),
    ).toHaveLength(1);
  });
it("records skipped contact starts when the window is expired, missing or unsubscribed", async () => {
  const { ws } = await setup();
  const tag = await mutate("tags", { name: "Window" });
  const published = await flow("tag-applied", { resourceId: tag.id });
  for (const overrides of [
    { last_interaction: Date.now() - 86400001 },
    { messaging_id: undefined, last_interaction: 0 },
    { subscription: "unsubscribed" },
  ]) {
    const id = await person(ws.id, overrides);
    await mutate("contacts", { id, tagId: tag.id, remove: false });
  }
  await drainContactEvents();
  expect(await rows("jobs")).toHaveLength(0);
  const runs = (await rows("runs")).filter(
    (r: any) => r.automation_id === published.id,
  );
  expect(runs).toHaveLength(3);
  expect(runs.every((r: any) => r.outcome === "skipped" && r.reason)).toBe(
    true,
  );
});
it("schedules field dates, fences stale callbacks, and fires once at the current date", async () => {
  const { ws } = await setup();
  const id = await person(ws.id);
  const published = await flow("date-time", {
    dateMode: "field",
    field: "visit",
    timezone: "UTC",
  });
  const setDate = (value: string) =>
    mutate("contacts", {
      id,
      action: "set_field",
      kind: "custom",
      field: "visit",
      value,
    });
  await setDate("2026-11-14T12:01");
  await drainContactEvents();
  const first = (await rows("trigger_schedules"))[0];
  expect(first.due).toBe(Date.now() + 60000);
  await setDate("2026-11-14T12:02");
  await drainContactEvents();
  const current = (await rows("trigger_schedules"))[0];
  expect(current.token).not.toBe(first.token);
  await t.mutation(internal.triggers.fireDate, {
    workspace: ws.id,
    id: first.id,
    token: first.token,
  });
  expect(await rows("jobs")).toHaveLength(0);
  await t.mutation(internal.triggers.fireDate, {
    workspace: ws.id,
    id: current.id,
    token: current.token,
  });
  expect(await rows("jobs")).toHaveLength(0);
  vi.setSystemTime(current.due);
  await t.mutation(internal.triggers.fireDate, {
    workspace: ws.id,
    id: current.id,
    token: current.token,
  });
  await t.mutation(internal.triggers.fireDate, {
    workspace: ws.id,
    id: current.id,
    token: current.token,
  });
  expect(await rows("jobs")).toHaveLength(1);
  await mutate("automations", { ...published, intent: "pause" });
});
it("schedules fixed dates through a workspace-scoped sweep and rejects callbacks after pause or a changed revision", async () => {
  const { ws } = await setup();
  await person(ws.id);
  const published = await flow("date-time", {
    dateTime: "2026-11-14T12:01",
    timezone: "UTC",
  });
  await t.mutation(internal.triggers.dateSweep, {
    workspace: ws.id,
    automationId: published.id,
    revisionId: published.publishedRevisionId,
    cursor: null,
  });
  const timer = (await rows("trigger_schedules"))[0];
  expect(timer).toBeTruthy();
  await mutate("automations", { ...published, intent: "pause" });
  vi.setSystemTime(timer.due);
  await t.mutation(internal.triggers.fireDate, {
    workspace: ws.id,
    id: timer.id,
    token: timer.token,
  });
  expect(await rows("jobs")).toHaveLength(0);
});
it("sequence steps use the saved subscription snapshot and stop after unsubscribe", async () => {
  const { ws } = await setup();
  const id = await person(ws.id);
  const target = await flow("instagram-message");
  const sequence = await mutate("sequences", {
    name: "Welcome",
    enabled: true,
    steps: [
      { automationId: target.id, delaySeconds: 60 },
      { automationId: target.id, delaySeconds: 60 },
    ],
  });
  await mutate("contacts", {
    id,
    action: "sequence",
    sequenceId: sequence.id,
    remove: false,
  });
  const member = (await rows("sequence_memberships"))[0];
  const args = {
    workspace: ws.id,
    membershipId: member.id,
    token: member.token,
    step: 0,
    due: member.started + 60000,
  };
  await t.mutation(internal.triggers.sequenceStep, args);
  expect(await rows("jobs")).toHaveLength(0);
  vi.setSystemTime(args.due);
  await t.mutation(internal.triggers.sequenceStep, args);
  await t.mutation(internal.triggers.sequenceStep, args);
  expect(await rows("jobs")).toHaveLength(1);
  await mutate("contacts", {
    id,
    action: "sequence",
    sequenceId: sequence.id,
    remove: true,
  });
  vi.setSystemTime(args.due + 60000);
  await t.mutation(internal.triggers.sequenceStep, {
    ...args,
    step: 1,
    due: args.due + 60000,
  });
  expect(await rows("jobs")).toHaveLength(1);
});
it("prevents self-triggering loops and foreign-workspace contact/sequence writes", async () => {
  const { ws } = await setup();
  const id = await person(ws.id);
  const target = await flow("system-field", { field: "email" });
  await t.mutation(internal.triggers.contactChanged, {
    event: {
      workspace: ws.id,
      contactId: id,
      eventId: "cycle",
      chain: [target.id],
      fields: { email: "x@example.com" },
    },
  });
  expect(await rows("jobs")).toHaveLength(0);
  const bob = t.withIdentity({ subject: "other" });
  await bob.mutation(update, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name: "Other" },
  });
  await expect(
    bob.mutation(update, {
      name: "contacts",
      method: "POST",
      body: {
        id,
        action: "set_field",
        kind: "custom",
        field: "score",
        value: "stolen",
      },
    }),
  ).rejects.toThrow(/not found/i);
  expect(await bob.query(get, { name: "sequences" })).toEqual([]);
});

it("continues a data collection instead of restarting an any-message trigger on its answer", async () => {
  await setup();
  const initial = await flow("instagram-message");
  await mutate("automations", {
    ...initial,
    intent: "publish",
    messageNodes: [
      {
        id: "private-reply",
        name: "Question",
        sendMode: "within_window",
        blocks: [
          {
            id: "question",
            type: "collection",
            field: "email",
            prompt: "Your email?",
            retry: "Use an email",
          },
        ],
        quickReplies: [],
      },
      {
        id: "thanks",
        name: "Thanks",
        sendMode: "within_window",
        blocks: [
          {
            id: "text",
            type: "text",
            text: "Thank you {{email}}",
            buttons: [],
          },
        ],
        quickReplies: [],
      },
    ],
    graph: {
      version: 1,
      positions: {},
      edges: [
        { id: "entry", source: "comment-trigger", target: "private-reply" },
        {
          id: "answer",
          source: "private-reply",
          sourceHandle: "response",
          target: "thanks",
        },
      ],
    },
  });
  const event = {
    id: "open",
    platform: "instagram",
    accountId: "123",
    senderId: "999",
    timestamp: Date.now(),
    text: "Hello",
    kind: "message",
  };
  await t.mutation(internal.delivery.interact, { events: [event] });
  const first = (await rows("jobs"))[0];
  await t.run(async (ctx) => {
    const { deliveredNode } = await import("../convex/conversation");
    await deliveredNode(new Store(ctx), ctx, first);
  });
  await t.mutation(internal.delivery.interact, {
    events: [{ ...event, id: "answer", text: "jules@example.com" }],
  });
  const jobs = await rows("jobs");
  expect(jobs).toHaveLength(2);
  expect(jobs[1].data.text).toBe("Thank you jules@example.com");
  expect(await rows("runs")).toHaveLength(1);
});

it("bounds a real tag-action cycle across two triggered flows", async () => {
  const { ws } = await setup();
  const id = await person(ws.id);
  const tag = await mutate("tags", { name: "Cycle tag" });
  const a = await flow("tag-applied", { resourceId: tag.id }),
    b = await flow("tag-removed", { resourceId: tag.id });
  for (const [definition, type] of [
    [a, "remove_tag"],
    [b, "add_tag"],
  ] as const)
    await mutate("automations", {
      ...definition,
      intent: "publish",
      messageNodes: [
        {
          id: "private-reply",
          name: "Entry",
          sendMode: "within_window",
          blocks: [
            { id: "entry-text", type: "text", text: "Entry", buttons: [] },
          ],
          quickReplies: [],
        },
        {
          id: "end",
          name: "End",
          sendMode: "within_window",
          blocks: [{ id: "end-text", type: "text", text: "Done", buttons: [] }],
          quickReplies: [],
        },
      ],
      steps: [
        {
          id: "change-tag",
          name: "Change tag",
          type: "actions",
          actions: [{ type, tagId: tag.id }],
        },
      ],
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "entry", source: "comment-trigger", target: "private-reply" },
          {
            id: "action",
            source: "private-reply",
            sourceHandle: "response",
            target: "change-tag",
          },
          {
            id: "finish",
            source: "change-tag",
            sourceHandle: "next",
            target: "end",
          },
        ],
      },
    });
  await mutate("contacts", { id, tagId: tag.id, remove: false });
  await drainContactEvents();
  const first = (await rows("jobs"))[0];
  await t.run(async (ctx) => {
    const { deliveredNode } = await import("../convex/conversation");
    await deliveredNode(new Store(ctx), ctx, first);
  });
  await drainContactEvents();
  const second = (await rows("jobs")).find((job) => job.automationId === b.id)!;
  expect(second).toBeTruthy();
  await t.run(async (ctx) => {
    const { deliveredNode } = await import("../convex/conversation");
    await deliveredNode(new Store(ctx), ctx, second);
  });
  await drainContactEvents();
  expect(await rows("jobs")).toHaveLength(4);
  expect(await rows("runs")).toHaveLength(2);
});

it("uses only the private reply for Live when post and Live triggers share a public response", async () => {
  await setup();
  const initial = await flow("instagram-live");
  await mutate("automations", {
    ...initial,
    intent: "publish",
    entryTriggers: [
      newEntryTrigger("instagram-live"),
      newEntryTrigger("instagram-comment"),
    ],
    publicReply: "Public response",
    replyVariants: ["Public response"],
  });
  const e = {
    id: "live",
    platform: "instagram",
    accountId: "123",
    authorId: "999",
    username: "Jules",
    postId: "media",
    text: "hello",
    timestamp: Date.now(),
    isLive: true,
  };
  await t.mutation(internal.delivery.ingest, { events: [e] });
  expect(await rows("jobs")).toHaveLength(1);
  expect((await rows("jobs"))[0].data.action).toBe("dm");
  await t.mutation(internal.delivery.ingest, {
    events: [{ ...e, id: "post", isLive: false }],
  });
  expect(await rows("jobs")).toHaveLength(3);
});

it("starts a multi-entry automation once when one message also creates its contact", async () => {
  await setup();
  const original = await flow("instagram-message");
  await mutate("automations", {
    ...original,
    intent: "publish",
    entryTriggers: [
      newEntryTrigger("instagram-message"),
      newEntryTrigger("contact-created"),
    ],
  });
  await t.mutation(internal.delivery.interact, {
    events: [
      {
        id: "same-origin",
        platform: "instagram",
        accountId: "123",
        senderId: "999",
        timestamp: Date.now(),
        text: "Hello",
        kind: "message",
      },
    ],
  });
  await drainContactEvents();
  expect(await rows("runs")).toHaveLength(1);
  expect(await rows("jobs")).toHaveLength(1);
});

it("persists the confirmed custom referral parameter before the flow starts, deduplicates delivery, and preserves existing fields", async () => {
  const { ws } = await setup("facebook");
  const id = await person(ws.id, {
    platform: "facebook",
    author_id: "999",
    custom_fields: { existing: "keep" },
  });
  await flow("facebook-referral", {
    ref: "generated",
    customRef: "summer_campaign",
    payloadField: "referral_source",
  });
  const events = extractMessaging({
    object: "page",
    entry: [
      {
        id: "123",
        messaging: [
          {
            sender: { id: "999" },
            recipient: { id: "123" },
            timestamp: Date.now(),
            referral: {
              ref: "summer_campaign",
              source: "SHORTLINK",
              type: "OPEN_THREAD",
            },
          },
        ],
      },
    ],
  });
  await t.mutation(internal.delivery.interact, { events });
  await t.mutation(internal.delivery.interact, { events });
  const contact = (await rows("contacts")).find((p) => p.id === id)!;
  expect(contact.custom_fields).toEqual({
    existing: "keep",
    referral_source: "summer_campaign",
  });
  expect(await rows("jobs")).toHaveLength(1);
  expect(await rows("runs")).toHaveLength(1);
});
