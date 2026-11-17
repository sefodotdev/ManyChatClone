import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { createHmac } from "node:crypto";
import schema from "../convex/schema";
import { internal } from "../convex/_generated/api";
import { enqueueNode } from "../convex/conversation";
import { Store } from "../convex/store";
import { encrypt } from "../lib/security";
import { newEntryTrigger } from "../lib/triggers";
import type { Platform } from "../lib/types";
import type { VariableValues } from "../lib/message-variables";

const modules = import.meta.glob("../convex/**/*.ts");
let t: ReturnType<typeof convexTest>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  vi.stubEnv("DELIVERY_MODE", "disabled");
  vi.stubEnv("APP_ENVIRONMENT", "test");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", "a".repeat(64));
  vi.stubEnv("META_APP_SECRET", "profile-test-secret");
  vi.stubEnv("META_API_VERSION", "v27.0");
  vi.stubEnv("META_USER_LOCALE_ENABLED", "false");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({})),
  );
  t = convexTest(schema, modules);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const text =
  "{{first_name}}|{{last_name}}|{{full_name}}|{{email}}|{{phone}}|{{last_text_input}}|{{subscribed}}|{{subscription_status}}|{{contact_id}}|{{locale}}|{{timezone}}";
async function setup(platform: Platform, collection = false, comment = false) {
  const owner = t.withIdentity({ subject: "personalization-owner" });
  const ws = (await owner.mutation(internal.api.update, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name: "Personalization" },
  })) as any;
  await t.run(async (ctx) => {
    await new Store(ctx).insert("channels", {
      id: `${platform}:123`,
      workspace: ws.id,
      pageId: "777",
      data: {
        id: `${platform}:123`,
        platform,
        accountId: "123",
        enabled: true,
      },
      token: encrypt("profile-token"),
    });
  });
  const flow = (await owner.mutation(internal.api.update, {
    name: "automations",
    method: "POST",
    body: {
      name: "Personalized replies",
      platform,
      channelId: `${platform}:123`,
      postId: "",
      trigger: "any",
      keywords: [],
      publicReply: "",
      dm: text,
      link: "",
      status: "draft",
      intent: "publish",
      firstNameFallback: "friend",
      entryTriggers: [
        newEntryTrigger(`${platform}-${comment ? "comment" : "message"}`),
      ],
      ...(collection
        ? {
            messageNodes: [
              {
                id: "private-reply",
                name: "Email",
                sendMode: "within_window",
                quickReplies: [],
                blocks: [
                  {
                    id: "email",
                    type: "collection",
                    field: "email",
                    prompt: "Email?",
                    retry: text,
                  },
                ],
              },
              {
                id: "thanks",
                name: "Thanks",
                sendMode: "within_window",
                quickReplies: [],
                blocks: [
                  { id: "thanks-text", type: "text", text, buttons: [] },
                ],
              },
            ],
            graph: {
              version: 1,
              positions: {},
              edges: [
                {
                  id: "root",
                  source: "comment-trigger",
                  target: "private-reply",
                },
                {
                  id: "answer",
                  source: "private-reply",
                  sourceHandle: "response",
                  target: "thanks",
                },
              ],
            },
          }
        : {}),
    },
  })) as any;
  return { ws, flow };
}
async function incoming(
  platform: Platform,
  id = "first",
  value = "hello",
  signature?: string,
  timestamp = Date.now(),
) {
  const raw = JSON.stringify({
    object: platform === "facebook" ? "page" : "instagram",
    entry: [
      {
        id: "123",
        messaging: [
          {
            sender: { id: "999" },
            recipient: { id: "123" },
            timestamp,
            message: { mid: id, text: value },
          },
        ],
      },
    ],
  });
  const result = await t.action(internal.integrations.execute, {
    name: "webhook",
    body: {
      raw,
      signature:
        signature ??
        `sha256=${createHmac("sha256", "profile-test-secret").update(raw).digest("hex")}`,
    },
  });
  await t.action(internal.ingress_enrichment.drain, {
    channelId: `${platform}:123`,
  });
  return result;
}
async function contact(
  workspace: string,
  platform: Platform,
  fields: VariableValues,
  id = "known-contact",
) {
  await t.run(async (ctx) => {
    await new Store(ctx).insert("contacts", {
      id,
      workspace,
      platform,
      account_id: "123",
      author_id: "999",
      messaging_id: "999",
      subscription: "subscribed",
      name: "Saved Name",
      fields,
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
    });
  });
}
const jobs = () => t.run((ctx) => ctx.db.query("jobs").collect());
const profiles = {
  instagram: { name: "Jules Smith", username: "jules_handle" },
  facebook: { first_name: "Jules", last_name: "Smith" },
};

it.each(["instagram", "facebook"] as const)(
  "personalizes the very first %s DM before starting its automation",
  async (platform) => {
    await setup(platform);
    vi.mocked(fetch).mockResolvedValue(Response.json(profiles[platform]));
    await incoming(platform);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [job] = await jobs();
    expect(job.data.message.text).toMatch(
      /^Jules\|Smith\|Jules Smith\|\|\|hello\|\|unknown\|[^|]+\|\|$/,
    );
    const [person] = await t.run((ctx) => ctx.db.query("contacts").collect());
    expect(person.fields).toMatchObject({
      first_name: "Jules",
      last_name: "Smith",
      full_name: "Jules Smith",
    });
    expect(job.data.recipientId).toBe("999");
    expect(job.data.sendMode).toBe("within_window");
    await incoming(platform);
    expect(await jobs()).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);

it.each(["instagram", "facebook"] as const)(
  "uses all saved %s fields even without a previous message session",
  async (platform) => {
    const { ws } = await setup(platform);
    await contact(ws.id, platform, {
      first_name: "Saved",
      last_name: "Name",
      full_name: "Saved Name",
      email: "saved@example.com",
      phone: "+201234567890",
      subscribed: "2026-11-01",
      locale: "en_US",
      timezone: "Africa/Cairo",
    });
    await incoming(platform);
    expect(fetch).not.toHaveBeenCalled();
    expect((await jobs())[0].data.message.text).toBe(
      "Saved|Name|Saved Name|saved@example.com|+201234567890|hello|2026-11-01|subscribed|known-contact|en_US|Africa/Cairo",
    );
  },
);

it.each(["instagram", "facebook"] as const)(
  "keeps %s replies working when Meta denies optional profile access",
  async (platform) => {
    await setup(platform);
    vi.mocked(fetch).mockResolvedValue(
      Response.json(
        { error: { code: 200, message: "Permission denied" } },
        { status: 403 },
      ),
    );
    await incoming(platform);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await jobs())[0].data.message.text).toMatch(
      /^friend\|\|\|\|\|hello\|\|unknown\|/,
    );
  },
);

it.each(["instagram", "facebook"] as const)(
  "refreshes %s collection retries and follow-ups from current contact fields",
  async (platform) => {
    const { ws } = await setup(platform, true);
    await incoming(platform);
    const [first] = await jobs();
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      const person = (await s.all("contacts", ws.id))[0];
      await s.patch(person, {
        fields: {
          ...person.fields,
          first_name: "Updated",
          last_name: "Name",
          full_name: "Updated Name",
          phone: "+201234567890",
          locale: "en_US",
          timezone: "Africa/Cairo",
        },
      });
      const session = (await s.get(
        "message_sessions",
        first.data.sessionId,
        ws.id,
      ))!;
      await s.patch(session, {
        data: {
          ...session.data,
          ready: true,
          waiting: { type: "collection", field: "email", retry: text },
        },
      });
    });
    await incoming(platform, "invalid", "not-an-email");
    const retry = (await jobs()).find((job) => job.id.endsWith(":retry"))!;
    expect(retry.data.text).toMatch(
      /^Updated\|Name\|Updated Name\|\|\+201234567890\|not-an-email\|/,
    );
    await incoming(platform, "valid", "new@example.com");
    const thanks = (await jobs()).find((job) => job.data.nodeId === "thanks")!;
    expect(thanks.data.message.text).toMatch(
      /^Updated\|Name\|Updated Name\|new@example.com\|\+201234567890\|new@example.com\|/,
    );
    const person = (
      await t.run((ctx) => ctx.db.query("contacts").collect())
    )[0];
    expect(person.fields.locale).toBe("en_US");
    expect(person.fields.timezone).toBe("Africa/Cairo");
  },
);

it("does not fetch profiles for forged signatures, stale events, or disconnected accounts", async () => {
  await setup("instagram");
  await expect(
    incoming("instagram", "forged", "hello", "invalid"),
  ).rejects.toThrow(/signature/);
  await incoming(
    "instagram",
    "stale",
    "hello",
    undefined,
    Date.now() - 2 * 86400000,
  );
  await incoming(
    "instagram",
    "future",
    "hello",
    undefined,
    Date.now() + 600000,
  );
  await t.run(async (ctx) => {
    const s = new Store(ctx),
      channel = (await s.get("channels", "instagram:123"))!;
    await s.patch(channel, { data: { ...channel.data, enabled: false } });
  });
  await incoming("instagram", "disabled");
  expect(fetch).not.toHaveBeenCalled();
  expect(await jobs()).toHaveLength(0);
});

it("persists a newly available profile even while a conversation has no next message to send", async () => {
  await setup("instagram");
  await incoming("instagram");
  vi.mocked(fetch).mockResolvedValue(Response.json(profiles.instagram));
  await incoming("instagram", "second", "new input");
  const [session] = await t.run((ctx) =>
    ctx.db.query("message_sessions").collect(),
  );
  expect(session.data.variables).toMatchObject({
    first_name: "Jules",
    last_name: "Smith",
    full_name: "Jules Smith",
    last_text_input: "new input",
  });
  expect(await jobs()).toHaveLength(1);
});

it("does not use a different workspace's cached profile for the same sender ID", async () => {
  const { ws } = await setup("instagram");
  await contact("other-workspace", "instagram", {
    first_name: "Foreign",
    full_name: "Foreign Contact",
    email: "private@example.com",
  });
  vi.mocked(fetch).mockResolvedValue(Response.json(profiles.instagram));
  await incoming("instagram");
  const [job] = await jobs();
  expect(job.workspace).toBe(ws.id);
  expect(job.data.message.text).toMatch(/^Jules\|Smith\|Jules Smith\|\|/);
});

it("enriches Facebook locale only when enabled and does not request it for Instagram", async () => {
  vi.stubEnv("META_USER_LOCALE_ENABLED", "true");
  const { ws } = await setup("facebook");
  await contact(ws.id, "facebook", {
    first_name: "Jules",
    last_name: "Smith",
    full_name: "Jules Smith",
  });
  vi.mocked(fetch).mockImplementation(async (url) => {
    expect(new URL(String(url)).searchParams.get("fields")).toBe(
      "first_name,last_name,locale",
    );
    return Response.json({ ...profiles.facebook, locale: "fr_FR" });
  });
  await incoming("facebook");
  expect((await jobs())[0].data.message.text).toMatch(/\|fr_FR\|$/);
  const instagram = await setup("instagram");
  await contact(
    instagram.ws.id,
    "instagram",
    {
      first_name: "Jules",
      last_name: "Smith",
      full_name: "Jules Smith",
    },
    "instagram-contact",
  );
  await incoming("instagram");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("refreshes saved fields when a subsequent node is enqueued without a new incoming message", async () => {
  const { ws } = await setup("instagram", true);
  await incoming("instagram");
  await t.run(async (ctx) => {
    const s = new Store(ctx);
    const person = (await s.all("contacts", ws.id))[0];
    await s.patch(person, {
      fields: {
        ...person.fields,
        first_name: "Current",
        email: "current@example.com",
      },
    });
    const session = (await s.all("message_sessions", ws.id))[0];
    await enqueueNode(s, ctx, session, "thanks", "continuation");
  });
  expect(
    (await jobs()).find((job) => job.data.nodeId === "thanks")!.data.message
      .text,
  ).toMatch(/^Current\|\|\|current@example.com\|/);
});

it.each(["instagram", "facebook"] as const)(
  "renders %s comment names when provided and uses the fallback without profile consent",
  async (platform) => {
    await setup(platform, false, true);
    const raw = JSON.stringify({
      object: platform === "facebook" ? "page" : "instagram",
      entry: [
        {
          id: "123",
          time: Math.floor(Date.now() / 1000),
          changes: [
            {
              field: platform === "facebook" ? "feed" : "comments",
              value:
                platform === "facebook"
                  ? {
                      item: "comment",
                      verb: "add",
                      comment_id: "comment",
                      post_id: "post",
                      message: "hello",
                      from: { id: "999", name: "Jules Smith" },
                    }
                  : {
                      id: "comment",
                      text: "hello",
                      media: { id: "post" },
                      from: { id: "999", username: "jules_handle" },
                    },
            },
          ],
        },
      ],
    });
    await t.action(internal.integrations.execute, {
      name: "webhook",
      body: {
        raw,
        signature: `sha256=${createHmac("sha256", "profile-test-secret").update(raw).digest("hex")}`,
      },
    });
    const [job] = await jobs();
    expect(job.data.sendMode).toBe("private_reply");
    expect(job.data.message.text).toMatch(
      platform === "facebook"
        ? /^Jules\|Smith\|Jules Smith\|/
        : /^friend\|\|\|/,
    );
    expect(fetch).not.toHaveBeenCalled();
  },
);
