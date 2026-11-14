import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  matches,
  extractComments,
  automationSchema,
  type CommentEvent,
} from "../lib/automation";
import type { Automation } from "../lib/types";
import { publicationIssues } from "../lib/publication";
import { encrypt, decrypt, validSignature } from "../lib/security";
process.env.AUTH_PROVIDER = "legacy";
process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
process.env.META_APP_SECRET = "test-meta-secret";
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
test("empty trigger drafts save but cannot publish or match an event; legacy triggers remain configured", () => {
  const empty = { ...rule, commentTriggerConfigured: false, keywords: [] };
  assert.equal(automationSchema.safeParse(empty).success, true);
  assert.equal(matches(empty, event), false);
  assert.ok(
    publicationIssues(empty, []).some(
      (issue) => issue.message === "Add a trigger before publishing.",
    ),
  );
  assert.equal(matches(rule, event), true);
  assert.equal(
    automationSchema.safeParse({ ...empty, commentTriggerConfigured: true })
      .success,
    false,
  );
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
test("message variable validation rejects unsupported fields and expanded overflow", () => {
  assert.equal(
    automationSchema.safeParse({ ...rule, dm: "Hi {{unsupported_field}}" })
      .success,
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
