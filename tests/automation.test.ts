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
process.env.AUTH_PROVIDER = "legacy";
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
    "DELETE FROM template_installations; DELETE FROM delivery_attempts; DELETE FROM delivery_reviews; DELETE FROM jobs; DELETE FROM events; DELETE FROM automations; DELETE FROM channels; DELETE FROM revisions; DELETE FROM contacts; DELETE FROM contact_tags; DELETE FROM tags; DELETE FROM runs; DELETE FROM folders; DELETE FROM audit;",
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
test("preserves parent IDs while matching top-level comments by default", () => {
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
  assert.equal(ig.length, 2);
  assert.equal(ig[1].parentId, "c1");
  assert.equal(matches(rule, ig[1]), false);
  assert.equal(matches({ ...rule, firstLevelOnly: false }, ig[1]), true);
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

const postRule = (a: Partial<Automation>, intent?: string) =>
  routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify({ ...a, intent }),
    }),
  );
test("exclusions win over inclusions and any-comment matching, including normalized Unicode", () => {
  assert.equal(
    matches(
      { ...rule, excludedKeywords: ["NO LINK"] },
      { ...event, text: "NO LINK please" },
    ),
    false,
  );
  assert.equal(
    matches(
      { ...rule, trigger: "any", excludedKeywords: ["stop"] },
      { ...event, text: "STOP" },
    ),
    false,
  );
  assert.equal(
    matches({ ...rule, excludedKeywords: ["ＬＩＮＫ"] }, event),
    false,
  );
  assert.equal(matches({ ...rule, triggerEnabled: false }, event), false);
  assert.equal(
    matches({ ...rule, deletedAt: new Date().toISOString() }, event),
    false,
  );
});
test("saving an active draft does not alter published matching, queued content or future live content", async () => {
  seed();
  const published = await (await postRule(rule, "publish")).json();
  enqueue([event]);
  const saved = await (
    await postRule(
      {
        ...published,
        dm: "Draft only",
        keywords: ["NEW"],
        channelId: "different",
      },
      "save",
    )
  ).json();
  assert.equal(saved.status, "active");
  assert.equal(saved.published.dm, rule.dm);
  enqueue([{ ...event, id: "second" }]);
  const jobs = db.prepare("SELECT data FROM jobs").all() as { data: string }[];
  assert.equal(jobs.length, 4);
  assert.ok(
    jobs
      .filter((j) => JSON.parse(j.data).action === "dm")
      .every((j) => JSON.parse(j.data).text === rule.dm + "\n\n" + rule.link),
  );
  assert.ok(
    jobs.every(
      (j) => JSON.parse(j.data).revisionId === published.publishedRevisionId,
    ),
  );
  const calls: unknown[] = [];
  await processJobs((async (...args: unknown[]) => {
    calls.push(args);
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(calls.length, 4);
});
test("publish creates immutable revisions and queued jobs retain their original revision after republish", async () => {
  seed();
  const p1 = await (await postRule(rule, "publish")).json();
  enqueue([event]);
  const p2 = await (
    await postRule({ ...p1, dm: "New publication" }, "publish")
  ).json();
  assert.notEqual(p1.publishedRevisionId, p2.publishedRevisionId);
  enqueue([{ ...event, id: "new-comment" }]);
  const jobs = (
    db
      .prepare(
        "SELECT data FROM jobs WHERE json_extract(data,'$.action')='dm' ORDER BY rowid",
      )
      .all() as { data: string }[]
  ).map((x) => JSON.parse(x.data));
  assert.equal(jobs[0].revisionId, p1.publishedRevisionId);
  assert.equal(jobs[1].revisionId, p2.publishedRevisionId);
  assert.equal(jobs[0].text, rule.dm + "\n\n" + rule.link);
  assert.equal(jobs[1].text, "New publication\n\n" + rule.link);
  assert.equal(
    (db.prepare("SELECT COUNT(*) AS n FROM revisions").get() as { n: number })
      .n,
    2,
  );
});
test("restore revision changes draft only and resume uses published scope for conflict checking", async () => {
  seed();
  const p1 = await (await postRule(rule, "publish")).json();
  const p2 = await (
    await postRule({ ...p1, dm: "Second published text" }, "publish")
  ).json();
  const restored = await routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify({
        ...p2,
        intent: "revision",
        revisionId: p1.publishedRevisionId,
      }),
    }),
  );
  const draft = await restored.json();
  assert.equal(draft.dm, rule.dm);
  assert.equal(draft.published.dm, "Second published text");
  const paused = await (await postRule(draft, "pause")).json();
  const resumed = await (
    await postRule({ ...paused, postId: "999" }, "resume")
  ).json();
  assert.equal(resumed.status, "active");
  assert.equal(resumed.published.postId, "");
});
test("variant selection and first-name fallback are fixed at enqueue and retained through transient retries", async () => {
  seed({
    ...rule,
    replyVariants: ["Hello {{first_name}}!", "Thanks {{first_name}}!"],
    dm: "Private {{first_name}}",
    firstNameFallback: "friend",
  });
  enqueue([event]);
  const row = db
    .prepare(
      "SELECT id,data FROM jobs WHERE json_extract(data,'$.action')='reply'",
    )
    .get() as { id: string; data: string };
  const text = JSON.parse(row.data).text;
  assert.ok(["Hello friend!", "Thanks friend!"].includes(text));
  await processJobs((async () => {
    throw new MetaError("Transient", true);
  }) as Parameters<typeof processJobs>[0]);
  db.prepare("UPDATE jobs SET due=?").run(Date.now() - 1);
  const calls: unknown[][] = [];
  await processJobs((async (...args: unknown[]) => {
    calls.push(args);
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal((calls[0][3] as { message: string }).message, text);
  assert.equal(
    (
      db.prepare("SELECT data FROM jobs WHERE id=?").get(row.id) as {
        data: string;
      }
    ).data,
    row.data,
  );
});
test("uncertain errors can never retry even if marked transient", async () => {
  seed();
  enqueue([event]);
  await processJobs((async () => {
    throw new MetaError("Ambiguous", true, true);
  }) as Parameters<typeof processJobs>[0]);
  assert.ok(activity().every((a) => a.status === "review"));
});
test("matched contacts and runs are deduplicated without inferring a subscription or merging channels", async () => {
  seed();
  enqueue([event, event, { ...event, id: "another" }]);
  const { contacts, flowMetrics } = await import("../lib/contacts");
  assert.equal(contacts("owner").total, 1);
  assert.equal(contacts("owner").items[0].subscription, "unknown");
  assert.equal(contacts("beta").total, 0);
  assert.equal(flowMetrics("owner", id).runs, 2);
  assert.equal(flowMetrics("owner", id).uniqueContacts, 1);
  enqueue([{ ...event, id: "anonymous", authorId: "" }]);
  assert.equal(contacts("owner").total, 1);
  assert.equal(flowMetrics("owner", id).runs, 3);
});
test("Trash cancels pending sends and restore never reactivates or resurrects jobs", async () => {
  seed();
  enqueue([event]);
  const remove = await routes.DELETE(
    new Request(`http://localhost:3000/api/automations?id=${id}`, {
      method: "DELETE",
    }),
  );
  assert.equal(remove.status, 200);
  const deleted = automations()[0];
  assert.ok(deleted.deletedAt);
  assert.equal(deleted.status, "paused");
  assert.ok(activity().every((a) => a.status === "cancelled"));
  const result = await (await postRule(deleted, "restore")).json();
  assert.equal(result.deletedAt, undefined);
  assert.equal(result.status, "paused");
  assert.ok(activity().every((a) => a.status === "cancelled"));
});
test("trigger disable cancels jobs and cannot be bypassed by saving an active draft", async () => {
  seed();
  enqueue([event]);
  const p = await (
    await postRule({ ...rule, triggerEnabled: false }, "trigger")
  ).json();
  assert.ok(activity().every((a) => a.status === "cancelled"));
  const saved = await (
    await postRule({ ...p, triggerEnabled: true }, "save")
  ).json();
  assert.equal(saved.triggerEnabled, false);
  enqueue([{ ...event, id: "disabled" }]);
  assert.equal(activity().length, 2);
});
test("channel disable retains encrypted credentials and requires individual automation resumption", async () => {
  seed();
  enqueue([event]);
  const channelsRoute = await import("../app/api/channels/route");
  const original = (
    db.prepare("SELECT token FROM channels").get() as { token: string }
  ).token;
  const response = await channelsRoute.POST(
    new Request("http://localhost:3000/api/channels", {
      method: "POST",
      body: JSON.stringify({ id: channel.id, action: "disable" }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(channels()[0].enabled, false);
  assert.equal(automations()[0].status, "paused");
  assert.ok(activity().every((a) => a.status === "cancelled"));
  assert.equal(
    (db.prepare("SELECT token FROM channels").get() as { token: string }).token,
    original,
  );
});
test("review resolution records evidence without creating a job or sending again", async () => {
  seed();
  enqueue([event]);
  await processJobs((async () => {
    throw new MetaError("Timeout", false, true);
  }) as Parameters<typeof processJobs>[0]);
  const ops = await import("../app/api/operations/route");
  const job = activity()[0];
  const response = await ops.POST(
    new Request("http://localhost:3000/api/operations", {
      method: "POST",
      body: JSON.stringify({
        id: job.id,
        outcome: "cancelled",
        note: "Checked provider conversation; close without resending.",
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(activity().length, 2);
  const replay = await ops.POST(
    new Request("http://localhost:3000/api/operations", {
      method: "POST",
      body: JSON.stringify({
        id: job.id,
        outcome: "sent",
        note: "Second review",
      }),
    }),
  );
  assert.equal(replay.status, 409);
  await processJobs((async () => {
    throw new Error("Resolved uncertain job must not send");
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(activity().filter((a) => a.status === "review").length, 1);
});

test("guided flow projection and graph evaluator agree with enqueued node messages", async () => {
  const { commentFlow, evaluateCommentFlow } = await import("../lib/flow");
  const graph = commentFlow(rule);
  assert.deepEqual(
    graph.nodes.map((n) => n.id),
    ["comment-trigger", "public-response", "private-reply"],
  );
  assert.equal(graph.edges.length, 2);
  assert.deepEqual(
    commentFlow({ ...rule, publicReply: "" }).nodes.map((n) => n.id),
    ["comment-trigger", "private-reply"],
  );
  const evaluated = evaluateCommentFlow(rule, event);
  seed();
  enqueue([event]);
  const jobs = (
    db.prepare("SELECT data FROM jobs ORDER BY rowid").all() as {
      data: string;
    }[]
  ).map((r) => JSON.parse(r.data));
  assert.deepEqual(
    jobs.map((j) => ({ action: j.action, text: j.text, nodeId: j.nodeId })),
    evaluated.messages,
  );
  const miss = evaluateCommentFlow(
    { ...rule, excludedKeywords: ["link"] },
    event,
  );
  assert.equal(miss.messages.length, 0);
  assert.match(miss.reason!, /Excluded/);
});
test("message variable validation rejects unsupported fields and expanded overflow", () => {
  assert.equal(
    automationSchema.safeParse({ ...rule, dm: "Hi {{email}}" }).success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      dm: "{{first_name}}".repeat(60),
      firstNameFallback: "x".repeat(60),
    }).success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      dm: "Hi {{first_name}}",
      firstNameFallback: "friend",
    }).success,
    true,
  );
});

test("contact CSV export quotes cells and neutralizes spreadsheet formulas", async () => {
  const { csvCell, csvDocument } = await import("../lib/export");
  assert.equal(csvCell('=IMPORTDATA("secret")'), '"\'=IMPORTDATA(""secret"")"');
  assert.equal(csvCell("ordinary, name"), '"ordinary, name"');
  assert.ok(csvDocument([["name"], ["@SUM(1)"]]).includes('"\'@SUM(1)"'));
});
test("media pagination returns only account-scoped data and opaque cursors, never provider next URLs", async () => {
  seed();
  const channelsRoute = await import("../app/api/channels/route");
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    requests.push(new URL(String(input)));
    return Response.json({
      data: [{ id: "456", caption: "Fixture" }],
      paging: {
        next: "https://graph.facebook.com/next?access_token=must-not-return",
        cursors: { after: "opaque+/cursor" },
      },
    });
  }) as typeof fetch;
  try {
    const response = await channelsRoute.GET(
      new Request(
        `http://localhost:3000/api/channels?media=${encodeURIComponent(channel.id)}&after=${encodeURIComponent("prior+cursor")}`,
      ),
    );
    const result = await response.json();
    assert.equal(result.after, "opaque+/cursor");
    assert.ok(!JSON.stringify(result).includes("must-not-return"));
    assert.equal(requests[0].searchParams.get("after"), "prior+cursor");
    assert.equal(requests[0].hostname, "graph.facebook.com");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("restoring a historical draft cannot re-enable a disabled live trigger", async () => {
  seed();
  const published = await (await postRule(rule, "publish")).json();
  const disabled = await (
    await postRule({ ...published, triggerEnabled: false }, "trigger")
  ).json();
  const response = await routes.POST(
    new Request("http://localhost:3000/api/automations", {
      method: "POST",
      body: JSON.stringify({
        ...disabled,
        intent: "revision",
        revisionId: published.publishedRevisionId,
      }),
    }),
  );
  assert.equal(response.status, 200);
  const restored = await response.json();
  assert.equal(restored.triggerEnabled, false);
  assert.equal(restored.status, "active");
  enqueue([event]);
  assert.equal(activity().length, 0);
});

test("node positions and connections round-trip through drafts and immutable published revisions", async () => {
  seed();
  const graph = {
    version: 1,
    positions: {
      "comment-trigger": { x: 128, y: 224 },
      "private-reply": { x: 640, y: 320 },
    },
    edges: [
      { id: "dm", source: "comment-trigger", target: "private-reply" },
      { id: "public", source: "comment-trigger", target: "public-response" },
    ],
  };
  const published = await (
    await postRule({ ...rule, graph } as Automation, "publish")
  ).json();
  assert.deepEqual(published.graph, graph);
  assert.deepEqual(published.published.graph, graph);
  const changed = {
    ...graph,
    positions: { ...graph.positions, "private-reply": { x: 800, y: 400 } },
  };
  const saved = await (
    await postRule({ ...published, graph: changed }, "save")
  ).json();
  assert.deepEqual(saved.graph, changed);
  assert.deepEqual(saved.published.graph, graph);
  const { commentFlow } = await import("../lib/flow");
  assert.equal(
    commentFlow(saved).nodes.find((n) => n.id === "private-reply")!.x,
    800,
  );
});
test("disconnected response drafts save but cannot publish or enqueue an invalid flow", async () => {
  seed();
  const published = await (await postRule(rule, "publish")).json();
  const disconnected = { version: 1, positions: {}, edges: [] };
  const response = await postRule(
    { ...published, graph: disconnected } as Automation,
    "save",
  );
  assert.equal(response.status, 200);
  const draft = await response.json();
  assert.deepEqual(draft.graph, disconnected);
  const publish = await postRule(draft, "publish");
  assert.equal(publish.status, 409);
  assert.match((await publish.json()).error, /Connect the comment trigger/);
  // Saving this broken draft cannot disconnect the currently live revision.
  enqueue([event]);
  assert.equal(activity().length, 2);
  const { evaluateCommentFlow } = await import("../lib/flow");
  assert.equal(
    evaluateCommentFlow({ ...draft, status: "active" }, event).messages.length,
    0,
  );
});
test("graph schema rejects invalid connections, duplicate targets and unsafe positions", () => {
  const graph = {
    version: 1,
    positions: {},
    edges: [{ id: "dm", source: "comment-trigger", target: "private-reply" }],
  };
  assert.equal(automationSchema.safeParse({ ...rule, graph }).success, true);
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      graph: {
        ...graph,
        edges: [...graph.edges, { ...graph.edges[0], id: "duplicate" }],
      },
    }).success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      graph: { ...graph, positions: { "private-reply": { x: 1e30, y: 0 } } },
    }).success,
    false,
  );
  assert.equal(
    automationSchema.safeParse({
      ...rule,
      graph: {
        ...graph,
        edges: [
          { id: "wrong", source: "private-reply", target: "comment-trigger" },
        ],
      },
    }).success,
    false,
  );
});

test("delivery history filters all retained records and cannot expose another workspace", async () => {
  const { operationHistory, deliveryDetail } =
    await import("../lib/operations");
  for (let i = 0; i < 125; i++) {
    db.prepare(
      "INSERT INTO jobs(id,data,status,due,created,workspace) VALUES(?,?,?,?,?,?)",
    ).run(
      `history-${i}`,
      JSON.stringify({
        automationId: id,
        automationName: i === 0 ? "Old needle %_" : "Recent flow",
        platform: "instagram",
        action: "dm",
        channelId: channel.id,
        accountId: channel.accountId,
      }),
      "sent",
      Date.now(),
      new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      "owner",
    );
  }
  db.prepare(
    "INSERT INTO jobs(id,data,status,due,created,workspace) VALUES(?,?,?,?,?,?)",
  ).run(
    "foreign",
    JSON.stringify({ automationName: "Old needle %_", platform: "instagram" }),
    "sent",
    Date.now(),
    new Date().toISOString(),
    "foreign",
  );
  const result = operationHistory(
    "owner",
    new URLSearchParams({ search: "%_", status: "sent" }),
  );
  assert.equal(result.total, 1);
  assert.equal(result.activity[0].id, "history-0");
  const page = operationHistory("owner", new URLSearchParams({ page: "3" }));
  assert.equal(page.total, 125);
  assert.equal(page.activity.length, 25);
  assert.equal(page.pages, 3);
  assert.throws(() => deliveryDetail("owner", "foreign"), /not found/);
  assert.throws(
    () => operationHistory("owner", new URLSearchParams({ page: "NaN" })),
    /Invalid page/,
  );
  assert.throws(
    () => operationHistory("owner", new URLSearchParams({ from: "bad" })),
    /ISO timestamp/,
  );
});
test("pending cancellation is atomic, scoped and never changes processing or review outcomes", async () => {
  const { cancelPending } = await import("../lib/operations");
  seed();
  enqueue([event]);
  const jobs = activity();
  db.prepare("UPDATE jobs SET status='processing' WHERE id=?").run(jobs[1].id);
  assert.throws(
    () =>
      cancelPending(
        "owner",
        jobs.map((j) => j.id),
        "operator",
      ),
    /no longer pending/,
  );
  assert.equal(activity().find((j) => j.id === jobs[0].id)?.status, "pending");
  assert.throws(
    () => cancelPending("foreign", [jobs[0].id], "operator"),
    /unavailable/,
  );
  assert.equal(cancelPending("owner", [jobs[0].id], "operator").cancelled, 1);
  await processJobs((async () => {
    assert.fail("Cancelled jobs cannot send");
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(
    activity().find((j) => j.id === jobs[1].id)?.status,
    "processing",
  );
});
test("attempts preserve provider IDs and uncertainty while reviews retain original evidence", async () => {
  const { deliveryDetail, resolveDelivery } = await import("../lib/operations");
  seed();
  enqueue([event]);
  await processJobs((async (path: string) => {
    if (path.endsWith("messages"))
      throw new MetaError("Original uncertainty", false, true);
    return { id: "provider-public-id" };
  }) as Parameters<typeof processJobs>[0]);
  const uncertain = activity().find((r) => r.status === "review")!;
  resolveDelivery(
    "owner",
    uncertain.id,
    "cancelled",
    "Verified without resending",
    "test-reviewer",
  );
  const detail = deliveryDetail("owner", uncertain.id);
  assert.equal(detail.delivery.error, "Original uncertainty");
  assert.equal(detail.attempts[0].outcome, "review");
  assert.equal(detail.reviews[0].actor, "test-reviewer");
  assert.equal(detail.reviews[0].reason, "Original uncertainty");
  assert.throws(
    () => resolveDelivery("owner", uncertain.id, "sent", "Again", "reviewer"),
    /already resolved/,
  );
  const sent = activity().find((r) => r.status === "sent")!;
  assert.equal(
    deliveryDetail("owner", sent.id).attempts[0].providerId,
    "provider-public-id",
  );
});
test("readiness reports actual scoped acceptance evidence independently of identity checks", async () => {
  const { workspaceReadiness } = await import("../lib/readiness");
  seed();
  enqueue([event]);
  await processJobs((async () => ({ id: "provider-id" })) as Parameters<
    typeof processJobs
  >[0]);
  const result = workspaceReadiness("owner");
  assert.equal(result.evidence.accepted, 2);
  assert.ok(result.evidence.lastAcceptedAt);
  assert.equal(result.evidence.receipts, "unavailable");
  assert.equal(result.channels[0].identity.state, "unknown");
  assert.equal(result.channels[0].messagingPermission, "unverified");
  assert.equal(workspaceReadiness("foreign").evidence.accepted, 0);
});
test("library queries all pages with scoped metrics and literal search", async () => {
  const { libraryQuery } = await import("../lib/library");
  for (let i = 0; i < 45; i++)
    saveAutomation({
      ...rule,
      id: `flow-${i}`,
      name: `Name ${String(i).padStart(2, "0")}`,
      status: "draft",
    });
  saveAutomation({ ...rule, id: "foreign-flow", name: "Name 99" }, "foreign");
  const result = libraryQuery(
    "owner",
    new URLSearchParams({ page: "3", sort: "name", direction: "asc" }),
  );
  assert.equal(result.total, 45);
  assert.equal(result.rows.length, 5);
  assert.equal(result.rows[0].name, "Name 40");
  assert.equal(
    libraryQuery("owner", new URLSearchParams({ search: "Name 44" })).total,
    1,
  );
  assert.equal(
    libraryQuery("owner", new URLSearchParams({ search: "Name %" })).total,
    0,
  );
  assert.throws(
    () => libraryQuery("owner", new URLSearchParams({ sort: "bad" })),
    /Invalid library/,
  );
});
test("library metadata and stale operational requests preserve latest drafts and immutable revisions", async () => {
  const { libraryAction } = await import("../lib/library");
  seed();
  const published = await (
    await routes.POST(
      new Request("http://localhost:3000/api/automations", {
        method: "POST",
        body: JSON.stringify({ ...rule, intent: "publish" }),
      }),
    )
  ).json();
  saveAutomation({ ...published, dm: "New draft content" });
  const renamed = libraryAction("owner", {
    id,
    action: "rename",
    name: "Renamed",
  });
  assert.equal(renamed.dm, "New draft content");
  assert.equal(renamed.published?.name, rule.name);
  const paused = await (
    await routes.POST(
      new Request("http://localhost:3000/api/automations", {
        method: "POST",
        body: JSON.stringify({ ...published, intent: "pause" }),
      }),
    )
  ).json();
  assert.equal(paused.dm, "New draft content");
  assert.equal(paused.name, "Renamed");
  const copy = libraryAction("owner", { id, action: "duplicate" });
  assert.equal(copy.status, "draft");
  assert.equal(copy.published, undefined);
  assert.equal(copy.dm, "New draft content");
  assert.throws(
    () => libraryAction("foreign", { id, action: "rename", name: "Stolen" }),
    /not found/,
  );
  assert.throws(
    () =>
      libraryAction("owner", {
        id,
        action: "move",
        folderId: "foreign-folder",
      }),
    /this workspace/,
  );
});
test("a slow identity check preserves a concurrent channel disable", async () => {
  seed();
  const route = await import("../app/api/channels/route");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    const c = channels()[0];
    db.prepare("UPDATE channels SET data=? WHERE id=?").run(
      JSON.stringify({ ...c, enabled: false }),
      c.id,
    );
    return Response.json({ id: c.accountId });
  }) as typeof fetch;
  try {
    const response = await route.POST(
      new Request("http://localhost:3000/api/channels", {
        method: "POST",
        body: JSON.stringify({ id: channel.id, action: "check" }),
      }),
    );
    assert.equal(response.status, 200);
    assert.equal(channels()[0].enabled, false);
    assert.equal(channels()[0].health, "healthy");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("catalog installation validates dependencies and creates only inactive versioned drafts", async () => {
  const { installTemplate, installedTemplates } =
    await import("../lib/template-install");
  seed();
  const result = installTemplate("owner", {
    templateId: "guide",
    platform: "instagram",
    name: "Guide draft",
    keyword: "GUIDE",
    link: "https://example.com/guide",
    channelId: channel.id,
  });
  assert.equal(result.automation.status, "draft");
  assert.equal(result.automation.published, undefined);
  assert.equal(result.automation.keywords[0], "GUIDE");
  assert.equal(installedTemplates("owner").length, 1);
  assert.equal(installedTemplates("foreign").length, 0);
  assert.equal(activity().length, 0);
  assert.throws(
    () =>
      installTemplate("foreign", {
        templateId: "guide",
        platform: "instagram",
        name: "Bad",
        keyword: "GUIDE",
        link: "https://example.com",
        channelId: channel.id,
      }),
    /this workspace/,
  );
  assert.throws(
    () =>
      installTemplate("owner", {
        templateId: "guide",
        platform: "instagram",
        name: "Bad",
        keyword: "GUIDE",
        link: "",
      }),
    /destination URL/,
  );
  assert.throws(
    () =>
      installTemplate("owner", {
        templateId: "ai",
        platform: "instagram",
        name: "Unsupported",
        keyword: "",
        link: "",
      }),
    /supported template/,
  );
});
test("unexpected transport failures after dispatch are uncertain and never replayed", async () => {
  seed();
  enqueue([event]);
  let calls = 0;
  await processJobs((async () => {
    calls++;
    throw new Error("Unexpected transport failure");
  }) as Parameters<typeof processJobs>[0]);
  assert.ok(activity().every((job) => job.status === "review"));
  await processJobs((async () => {
    calls++;
    return {};
  }) as Parameters<typeof processJobs>[0]);
  assert.equal(calls, 2);
});
test("contact export retains UTC column positions and names workspace-zone columns distinctly", async () => {
  const contactsRoute = await import("../app/api/contacts/route");
  const response = await contactsRoute.GET(
    new Request("http://localhost:3000/api/contacts?format=csv"),
  );
  assert.equal(response.status, 200);
  const header = (await response.text()).split("\r\n")[0];
  assert.ok(
    header.indexOf("First observed (UTC)") <
      header.indexOf("First observed (workspace: UTC)"),
  );
  assert.equal((header.match(/First observed \(UTC\)/g) || []).length, 1);
});
