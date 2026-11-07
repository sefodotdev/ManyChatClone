import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import {
  matches,
  extractComments,
  automationSchema,
  type CommentEvent,
} from "../lib/automation";
import type { Automation, Channel } from "../lib/types";
const dir = mkdtempSync(join(tmpdir(), "manychat-tests-"));
process.env.DATABASE_PATH = join(dir, "test.sqlite");
process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
process.env.META_APP_SECRET = "test-meta-secret";
process.env.META_API_VERSION = "v27.0";
delete process.env.OWNER_PASSWORD;
const {
  db,
  saveAutomation,
  saveChannel,
  automations,
  channels,
  activity,
  stats,
} = await import("../lib/db");
const { encrypt, decrypt, validSignature } = await import("../lib/security");
const { enqueue, processJobs } = await import("../lib/jobs");
const { MetaError } = await import("../lib/meta");
const routes = await import("../app/api/automations/route");
const webhook = await import("../app/api/meta/webhook/route");
const id = "8beec6b5-1749-484b-a391-45e596437059";
const rule: Automation = {
  id,
  name: "Comment to DM",
  platform: "instagram",
  channelId: "instagram:123",
  postId: "",
  trigger: "keywords",
  keywords: ["LINK"],
  publicReply: "Sent you a DM!",
  dm: "Here is your link.",
  link: "https://example.com",
  status: "active",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
const event: CommentEvent = {
  id: "comment-1",
  accountId: "123",
  platform: "instagram",
  postId: "456",
  text: "I want the link!",
  username: "jules",
  authorId: "999",
  timestamp: Date.now(),
};
const channel: Channel = {
  id: rule.channelId,
  platform: "instagram",
  accountId: "123",
  pageId: "777",
  name: "Test Brand",
  username: "test.brand",
  connectedAt: new Date().toISOString(),
};
function seed(a = rule, c = channel) {
  saveAutomation(a);
  db.prepare("INSERT INTO channels(id,data,token) VALUES(?,?,?)").run(
    c.id,
    JSON.stringify(c),
    encrypt("test-page-token"),
  );
}
function bodyOf(rule: Automation) {
  return JSON.parse(JSON.stringify(rule));
}
beforeEach(() => {
  db.exec(
    "DELETE FROM jobs; DELETE FROM events; DELETE FROM automations; DELETE FROM channels;",
  );
});
after(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
test("keyword matches whole words, phrases and Unicode, without matching substrings", () => {
  assert.equal(matches(rule, event), true);
  assert.equal(matches(rule, { ...event, text: "I like links" }), false);
  assert.equal(
    matches(
      { ...rule, keywords: ["free guide"] },
      { ...event, text: "Please send the FREE GUIDE!" },
    ),
    true,
  );
  assert.equal(
    matches(
      { ...rule, keywords: ["دليل"] },
      { ...event, text: "اريد دليل من فضلك" },
    ),
    true,
  );
  assert.equal(
    matches({ ...rule, keywords: ["C++"] }, { ...event, text: "I want C++!" }),
    true,
  );
});
test("any-comment rules honor platform, post, and enabled status", () => {
  assert.equal(
    matches({ ...rule, trigger: "any" }, { ...event, text: "Great!" }),
    true,
  );
  assert.equal(matches({ ...rule, status: "paused" }, event), false);
  assert.equal(matches({ ...rule, postId: "other" }, event), false);
  assert.equal(matches({ ...rule, platform: "facebook" }, event), false);
});
test("validates keyword requirements, unsafe links and complete DM length", () => {
  assert.equal(
    automationSchema.safeParse({ ...rule, keywords: [] }).success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({ ...rule, link: "javascript:alert(1)" })
      .success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      dm: "a".repeat(900),
      link: "https://example.com/" + "x".repeat(200),
    }).success,
    false,
  );
  assert.equal(automationSchema.safeParse(rule).success, true);
});
test("parses batched Instagram and Facebook top-level comments only", () => {
  const ig = extractComments({
    object: "instagram",
    entry: [
      {
        id: "123",
        time: Math.floor(Date.now() / 1000),
        changes: [
          {
            field: "comments",
            value: {
              id: "c1",
              text: "link",
              from: { id: "999", username: "jules" },
              media: { id: "456" },
            },
          },
          {
            field: "comments",
            value: {
              id: "c2",
              text: "link",
              parent_id: "c1",
              media: { id: "456" },
            },
          },
        ],
      },
    ],
  });
  assert.equal(ig.length, 1);
  assert.equal(ig[0].postId, "456");
  assert.equal(ig[0].username, "jules");
  const fb = extractComments({
    object: "page",
    entry: [
      {
        id: "777",
        changes: [
          {
            field: "feed",
            value: {
              item: "comment",
              verb: "add",
              comment_id: "c3",
              post_id: "777_456",
              parent_id: "777_456",
              message: "link",
              from: { id: "999", name: "Jules" },
            },
          },
          {
            field: "feed",
            value: {
              item: "comment",
              verb: "remove",
              comment_id: "c4",
              message: "link",
            },
          },
        ],
      },
    ],
  });
  assert.equal(fb.length, 1);
  assert.equal(fb[0].platform, "facebook");
  assert.equal(fb[0].postId, "777_456");
});
test("encrypts tokens with authenticated encryption and rejects tampering", () => {
  const sealed = encrypt("secret-token");
  assert.equal(decrypt(sealed), "secret-token");
  assert.ok(!sealed.includes("secret-token"));
  const bytes = Buffer.from(sealed, "base64url");
  bytes[20] ^= 1;
  assert.throws(() => decrypt(bytes.toString("base64url")));
});
test("validates webhook signatures against the raw body", () => {
  const body = '{"object":"instagram"}';
  const signature =
    "sha256=" +
    createHmac("sha256", process.env.META_APP_SECRET!)
      .update(body)
      .digest("hex");
  assert.equal(validSignature(body, signature), true);
  assert.equal(validSignature(body + " ", signature), false);
  assert.equal(validSignature(body, null), false);
});
test("deduplicates webhook batches and creates one public reply and one DM", () => {
  seed();
  enqueue([event, event]);
  enqueue([event]);
  assert.equal(activity().length, 2);
  assert.deepEqual(
    activity()
      .map((a) => a.action)
      .sort(),
    ["dm", "reply"],
  );
});
test("ignores owner comments, unconnected accounts, stale events, and nonmatches", () => {
  seed();
  enqueue([
    { ...event, id: "own", authorId: "123" },
    { ...event, id: "page-own", authorId: "777" },
    { ...event, id: "other", accountId: "unknown" },
    { ...event, id: "old", timestamp: Date.now() - 8 * 86400000 },
    { ...event, id: "miss", text: "Nice post!" },
  ]);
  assert.equal(activity().length, 0);
});
test("delivers Instagram public and private replies using correct Graph payloads", async () => {
  seed();
  enqueue([event]);
  const calls: unknown[][] = [];
  await processJobs((async (...args: unknown[]) => {
    calls.push(args);
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], [
    "comment-1/replies",
    "test-page-token",
    "POST",
    { message: "Sent you a DM!" },
  ]);
  assert.deepEqual(calls[1], [
    "123/messages",
    "test-page-token",
    "POST",
    {
      recipient: { comment_id: "comment-1" },
      message: { text: "Here is your link.\n\nhttps://example.com" },
    },
  ]);
  assert.ok(activity().every((a) => a.status === "sent"));
  await processJobs((async () => {
    throw new Error("Should never send twice");
  }) as Parameters<typeof processJobs>[0]);
  assert.ok(activity().every((a) => a.status === "sent"));
});
test("delivers Facebook private replies through the Page messages endpoint", async () => {
  const a = {
    ...rule,
    platform: "facebook" as const,
    channelId: "facebook:777",
    publicReply: "",
  };
  const c = {
    ...channel,
    id: a.channelId,
    platform: "facebook" as const,
    accountId: "777",
  };
  seed(a, c);
  enqueue([{ ...event, platform: "facebook", accountId: "777" }]);
  let call: unknown[] = [];
  await processJobs((async (...args: unknown[]) => {
    call = args;
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(call[0], "777/messages");
  assert.deepEqual(call[3], {
    recipient: { comment_id: "comment-1" },
    message: { text: "Here is your link.\n\nhttps://example.com" },
  });
});
test("pausing cancels queued deliveries", async () => {
  seed();
  enqueue([event]);
  saveAutomation({ ...rule, status: "paused" });
  await processJobs((async () => {
    throw new Error("Paused automation sent");
  }) as Parameters<typeof processJobs>[0]);
  assert.ok(activity().every((a) => a.status === "cancelled"));
});
test("retries explicit transient failures with backoff and finishes after recovery", async () => {
  seed({ ...rule, publicReply: "" });
  enqueue([event]);
  await processJobs((async () => {
    throw new MetaError("Rate limited", true);
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(activity()[0].status, "pending");
  const row = db.prepare("SELECT due,attempts FROM jobs").get() as {
    due: number;
    attempts: number;
  };
  assert.ok(row.due > Date.now());
  assert.equal(row.attempts, 1);
  db.prepare("UPDATE jobs SET due=?").run(Date.now() - 1);
  await processJobs((async () => ({})) as Parameters<typeof processJobs>[0]);
  assert.equal(activity()[0].status, "sent");
});
test("uncertain or interrupted sends require review rather than a duplicate retry", async () => {
  seed({ ...rule, publicReply: "" });
  enqueue([event]);
  await processJobs((async () => {
    throw new MetaError("Network timeout", false, true);
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(activity()[0].status, "review");
  db.prepare("UPDATE jobs SET status='processing',due=?").run(
    Date.now() - 180000,
  );
  await processJobs();
  assert.equal(activity()[0].status, "review");
});
test("API persists drafts and rejects activation without a connected account", async () => {
  const draft = bodyOf({ ...rule, status: "draft" });
  delete draft.id;
  const saved = await routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify(draft),
    }),
  );
  assert.equal(saved.status, 200);
  const result = await saved.json();
  assert.ok(result.id);
  const denied = await routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify({ ...result, status: "active" }),
    }),
  );
  assert.equal(denied.status, 409);
});
test("API rejects overlapping active automations on the same account", async () => {
  seed();
  const second = bodyOf(rule);
  delete second.id;
  second.name = "Second rule";
  const response = await routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify(second),
    }),
  );
  assert.equal(response.status, 409);
});
test("webhook endpoint rejects forged requests and persists signed events", async () => {
  seed();
  const body = JSON.stringify({
    object: "instagram",
    entry: [
      {
        id: "123",
        time: Math.floor(Date.now() / 1000),
        changes: [
          {
            field: "comments",
            value: {
              id: "signed-comment",
              text: "LINK",
              from: { id: "999" },
              media: { id: "456" },
            },
          },
        ],
      },
    ],
  });
  const invalid = await webhook.POST(
    new Request("http://localhost:3000/api/meta/webhook", {
      method: "POST",
      body,
    }),
  );
  assert.equal(invalid.status, 401);
  assert.equal(activity().length, 0);
  const signature =
    "sha256=" +
    createHmac("sha256", process.env.META_APP_SECRET!)
      .update(body)
      .digest("hex");
  const valid = await webhook.POST(
    new Request("http://localhost:3000/api/meta/webhook", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": signature },
    }),
  );
  assert.equal(valid.status, 200);
  assert.equal(activity().length, 2);
});

test("all-time totals are independent of the recent delivery limit", () => {
  seed();
  const insert = db.prepare(
    "INSERT INTO jobs(id,data,status,due,created) VALUES(?,?,'sent',?,?)",
  );
  for (let i = 0; i < 120; i++)
    insert.run(
      "total-" + i,
      JSON.stringify({
        automationId: id,
        automationName: "Test",
        platform: "instagram",
        username: "test",
        comment: "link",
        action: "dm",
      }),
      Date.now(),
      new Date().toISOString(),
    );
  assert.equal(activity().length, 100);
  assert.equal(stats().sentDm, 120);
  assert.equal(stats().byAutomation[id], 120);
});

test("workspace queries and writes cannot overwrite another workspace", () => {
  seed();
  const second = {
    ...rule,
    id: "d2e9c31e-fd86-4667-9fd6-99722b03b2e4",
    name: "Private beta rule",
  };
  saveAutomation(second, "beta");
  assert.equal(automations("owner").length, 1);
  assert.equal(automations("beta").length, 1);
  assert.equal(automations("beta")[0].name, second.name);
  assert.equal(saveAutomation({ ...rule, name: "Attack" }, "beta").changes, 0);
  assert.equal(automations("owner")[0].name, rule.name);
  assert.equal(
    saveChannel({ ...channel, name: "Attack" }, encrypt("other-token"), "beta")
      .changes,
    0,
  );
  assert.equal(channels("beta").length, 0);
  assert.equal(channels("owner")[0].name, channel.name);
});
test("webhook jobs remain with the workspace that owns the connected account", async () => {
  const betaRule = { ...rule, id: "cb953194-4804-4e6f-aa51-8e7861295846" };
  saveChannel(channel, encrypt("beta-token"), "beta");
  saveAutomation(betaRule, "beta");
  saveAutomation({ ...rule, name: "Other workspace attack" }, "owner");
  enqueue([event]);
  assert.equal(activity("owner").length, 0);
  assert.equal(activity("beta").length, 2);
  const calls: unknown[][] = [];
  await processJobs((async (...args: unknown[]) => {
    calls.push(args);
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c[1] === "beta-token"));
  assert.equal(stats("beta").sentDm, 1);
  assert.equal(stats("owner").sentDm, 0);
});
test("a queued job cannot read another workspace account token", async () => {
  seed();
  enqueue([event]);
  db.prepare("UPDATE jobs SET workspace='other'").run();
  let sent = false;
  await processJobs((async () => {
    sent = true;
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(sent, false);
  assert.ok(activity("other").every((a) => a.status === "cancelled"));
});
test("tester passwords use salted hashes and reject incorrect passwords", async () => {
  const { createWorkspace, verifyPassword, validWorkspace } =
    await import("../lib/accounts");
  const created = await createWorkspace(
    "test-password-workspace",
    "a-long-test-password",
  );
  const stored = db
    .prepare("SELECT salt,password_hash FROM workspaces WHERE id=?")
    .get(created.id) as { salt: string; password_hash: string };
  assert.notEqual(stored.password_hash, "a-long-test-password");
  assert.equal(
    await verifyPassword(
      "a-long-test-password",
      stored.salt,
      stored.password_hash,
    ),
    true,
  );
  assert.equal(
    await verifyPassword(
      "incorrect-password",
      stored.salt,
      stored.password_hash,
    ),
    false,
  );
  assert.equal(validWorkspace("owner"), false);
  assert.equal(validWorkspace("../escape"), false);
  assert.equal(validWorkspace("test-studio"), true);
});
