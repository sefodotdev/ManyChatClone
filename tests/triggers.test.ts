import test from "node:test";
import assert from "node:assert/strict";
import { extractMessaging } from "../lib/messaging-events";
import { extractComments } from "../lib/automation";
import {
  newEntryTrigger,
  messagingTriggerMatches,
  triggerIssue,
  triggerDate,
  triggersOverlap,
  referralUrl,
} from "../lib/triggers";
import { commentDraft } from "../lib/templates";
const envelope = (m: Record<string, unknown>, object = "instagram") => ({
  object,
  entry: [
    {
      id: "123",
      messaging: [
        {
          sender: { id: "999" },
          recipient: { id: "123" },
          timestamp: Date.now(),
          ...m,
        },
      ],
    },
  ],
});
for (const [name, raw, type] of [
  [
    "ordinary message",
    { message: { mid: "m1", text: "Help" } },
    "instagram-message",
  ],
  [
    "story reply",
    {
      message: {
        mid: "m2",
        text: "Help",
        reply_to: { story: { id: "story-1" } },
      },
    },
    "instagram-story",
  ],
  [
    "ad message",
    {
      message: {
        mid: "m3",
        text: "Help",
        referral: { source: "ADS", ad_id: "ad-1", type: "OPEN_THREAD" },
      },
    },
    "instagram-ad",
  ],
  [
    "existing referral",
    { referral: { source: "SHORTLINKS", ref: "guide", type: "OPEN_THREAD" } },
    "instagram-referral",
  ],
  [
    "new referral",
    {
      postback: {
        mid: "m4",
        title: "Get Started",
        payload: "GET_STARTED",
        referral: { source: "SHORTLINK", ref: "guide", type: "OPEN_THREAD" },
      },
    },
    "facebook-referral",
  ],
  [
    "shop product",
    {
      message: {
        mid: "m5",
        text: "Help",
        attachments: [
          { type: "product", payload: { product_id: "product-1" } },
        ],
      },
    },
    "facebook-shop",
  ],
] as const)
  test(`extracts and matches the provider ${name} payload`, () => {
    const e = extractMessaging(
      envelope(raw, type.startsWith("facebook") ? "page" : "instagram"),
    )[0];
    assert.ok(e?.opensWindow);
    assert.equal(
      messagingTriggerMatches({ ...newEntryTrigger(type), ref: "guide" }, e),
      true,
    );
    assert.equal(
      messagingTriggerMatches(
        {
          ...newEntryTrigger(type),
          resourceId: "another-resource",
          ref: "guide",
        },
        e,
      ),
      false,
    );
  });
test("echoes, read receipts, recipient mismatches and non-opening referrals never establish an interaction", () => {
  for (const raw of [
    { message: { is_echo: true, mid: "x", text: "echo" } },
    { read: { watermark: 1 } },
    { message: { mid: "x", text: "foreign" }, recipient: { id: "foreign" } },
    { referral: { ref: "x", source: "SHORTLINK" } },
  ])
    assert.deepEqual(extractMessaging(envelope(raw)), []);
});
test("QR and referral events require their saved exact referral code and skip internal conversation buttons", () => {
  const e = extractMessaging(
    envelope(
      { referral: { ref: "scan", source: "SHORTLINK", type: "OPEN_THREAD" } },
      "page",
    ),
  )[0];
  assert.equal(
    messagingTriggerMatches(
      { ...newEntryTrigger("facebook-qr"), ref: "scan" },
      e,
    ),
    true,
  );
  assert.equal(
    messagingTriggerMatches(
      { ...newEntryTrigger("facebook-qr"), ref: "other" },
      e,
    ),
    false,
  );
  assert.equal(
    messagingTriggerMatches(newEntryTrigger("facebook-message"), {
      ...e,
      kind: "message",
      payload: "mc:session:node:button",
    }),
    false,
  );
  assert.equal(
    referralUrl(
      { ...newEntryTrigger("facebook-qr"), ref: "scan" },
      { platform: "facebook", accountId: "123", username: "" },
    ),
    "https://m.me/123?ref=scan",
  );
});
test("live comments are distinct from post comments and preserve their media identity", () => {
  const [e] = extractComments({
    object: "instagram",
    entry: [
      {
        id: "123",
        time: Date.now() / 1000,
        changes: [
          {
            field: "live_comments",
            value: {
              comment_id: "live-1",
              text: "link",
              media: { id: "media-1" },
              from: { id: "999", username: "jules" },
            },
          },
        ],
      },
    ],
  });
  assert.equal(e.isLive, true);
  assert.equal(e.id, "live-1");
  assert.equal(e.postId, "media-1");
});
test("trigger validation permits incomplete saved settings but publication requires valid references and future dates", () => {
  const a = { ...commentDraft, entryTriggers: [newEntryTrigger("date-time")] };
  assert.match(triggerIssue(a, Date.now())!, /date|time/i);
  const t = {
    ...newEntryTrigger("date-time"),
    dateTime: "2030-01-01T12:00",
    timezone: "Africa/Cairo",
  };
  assert.equal(triggerDate(t, {}), Date.parse("2030-01-01T10:00:00Z"));
  assert.equal(
    triggerDate(
      { ...t, dateMode: "field", field: "visit", offsetMinutes: -30 },
      { visit: "2030-01-01T12:00:00+02:00" },
    ),
    Date.parse("2030-01-01T09:30:00Z"),
  );
  assert.equal(
    triggerIssue(
      { ...a, entryTriggers: [{ ...t, dateTime: "2020-01-01T00:00" }] },
      Date.now(),
    ),
    "Choose a trigger date within the next 365 days.",
  );
});
test("overlap protection distinguishes event types, keyword routes, resources and referral codes", () => {
  const a = {
    ...commentDraft,
    entryTriggers: [
      {
        ...newEntryTrigger("instagram-message"),
        match: "keywords" as const,
        keywords: ["price"],
      },
    ],
  };
  assert.equal(
    triggersOverlap(a, {
      ...a,
      entryTriggers: [{ ...a.entryTriggers[0], keywords: ["guide"] }],
    }),
    false,
  );
  assert.equal(
    triggersOverlap(a, {
      ...a,
      entryTriggers: [newEntryTrigger("instagram-message")],
    }),
    true,
  );
  assert.equal(
    triggersOverlap(a, {
      ...a,
      entryTriggers: [newEntryTrigger("instagram-story")],
    }),
    false,
  );
});

test("custom Ref overrides routing and collision checks, and clearing it restores the generated URL", () => {
  const base = newEntryTrigger("facebook-referral");
  const custom = {
    ...base,
    customRef: "campaign_2026",
    payloadField: "referral_source",
  };
  const channel = {
    platform: "facebook" as const,
    accountId: "123",
    username: "",
  };
  assert.equal(
    referralUrl(custom, channel),
    "https://m.me/123?ref=campaign_2026",
  );
  assert.equal(
    referralUrl({ ...custom, customRef: "" }, channel),
    `https://m.me/123?ref=${base.ref}`,
  );
  const event = extractMessaging(
    envelope(
      {
        referral: {
          ref: custom.customRef,
          source: "SHORTLINK",
          type: "OPEN_THREAD",
        },
      },
      "page",
    ),
  )[0];
  assert.equal(messagingTriggerMatches(custom, event), true);
  assert.equal(messagingTriggerMatches(base, event), false);
  assert.equal(
    triggersOverlap(
      { ...commentDraft, entryTriggers: [custom] },
      {
        ...commentDraft,
        entryTriggers: [
          { ...newEntryTrigger("facebook-qr"), ref: custom.customRef },
        ],
      },
    ),
    true,
  );
  assert.match(
    triggerIssue({
      ...commentDraft,
      platform: "facebook",
      entryTriggers: [{ ...custom, payloadField: "Invalid field" }],
    })!,
    /payload field/i,
  );
});
