import { v } from "convex/values";
export const messagingEvent = v.object({
  id: v.string(),
  platform: v.union(v.literal("instagram"), v.literal("facebook")),
  accountId: v.string(),
  senderId: v.string(),
  timestamp: v.number(),
  text: v.string(),
  payload: v.optional(v.string()),
  variables: v.optional(v.record(v.string(), v.string())),
  optinStatus: v.optional(
    v.union(v.literal("subscribed"), v.literal("unsubscribed")),
  ),
  kind: v.optional(
    v.union(
      v.literal("message"),
      v.literal("ad"),
      v.literal("story"),
      v.literal("shop"),
      v.literal("referral"),
      v.literal("postback"),
    ),
  ),
  ref: v.optional(v.string()),
  adId: v.optional(v.string()),
  storyId: v.optional(v.string()),
  productId: v.optional(v.string()),
  opensWindow: v.optional(v.boolean()),
});

// Current payloads have a fixed structural envelope. Historical records may
// omit fields introduced later; missing data is handled conservatively at send.
import { messageNodeInput, contentBlockInput } from "./domain_validators";
const jobFields = {
  revisionId: v.optional(v.string()),
  automationId: v.optional(v.string()),
  automationName: v.optional(v.string()),
  channelId: v.optional(v.string()),
  accountId: v.optional(v.string()),
  platform: v.optional(v.union(v.literal("instagram"), v.literal("facebook"))),
  commentId: v.optional(v.string()),
  comment: v.optional(v.string()),
  username: v.optional(v.string()),
  action: v.optional(v.union(v.literal("dm"), v.literal("reply"))),
  text: v.optional(v.string()),
  nodeId: v.optional(v.string()),
  eventTime: v.optional(v.number()),
  liveComment: v.optional(v.boolean()),
  triggerType: v.optional(v.string()),
  sendMode: v.optional(
    v.union(v.literal("private_reply"), v.literal("within_window")),
  ),
  sessionId: v.optional(v.string()),
  recipientId: v.optional(v.string()),
  afterJob: v.optional(v.string()),
  delayMs: v.optional(v.number()),
  lastInNode: v.optional(v.boolean()),
  collection: v.optional(contentBlockInput),
  dynamicUrl: v.optional(v.string()),
  variables: v.optional(v.record(v.string(), v.string())),
  contentNode: v.optional(messageNodeInput),
  contentBlockId: v.optional(v.string()),
  fallback: v.optional(v.string()),
  aiPrompt: v.optional(v.string()),
  aiInput: v.optional(v.string()),
  // Opaque provider JSON is validated by the provider-content boundary, not by
  // the persisted domain schema. It is never executable workflow data.
  message: v.optional(v.any()),
};
export const jobPayload = v.union(
  v.object({ ...jobFields, payloadVersion: v.optional(v.literal(0)) }),
  v.object({
    ...jobFields,
    payloadVersion: v.literal(1),
    revisionId: v.string(),
    automationId: v.string(),
    automationName: v.string(),
    channelId: v.string(),
    accountId: v.string(),
    platform: v.union(v.literal("instagram"), v.literal("facebook")),
    action: v.union(v.literal("dm"), v.literal("reply")),
    text: v.string(),
    eventTime: v.number(),
  }),
);

export const mediaResult = v.object({
  data: v.array(
    v.object({
      id: v.string(),
      caption: v.optional(v.string()),
      message: v.optional(v.string()),
      media_url: v.optional(v.string()),
      thumbnail_url: v.optional(v.string()),
      permalink: v.optional(v.string()),
      full_picture: v.optional(v.string()),
      permalink_url: v.optional(v.string()),
      timestamp: v.optional(v.string()),
      created_time: v.optional(v.string()),
    }),
  ),
  after: v.union(v.string(), v.null()),
});
import { storedAutomation } from "./domain_validators";
export const sessionPayload = v.object({
  flow: storedAutomation,
  base: jobPayload,
  variables: v.record(v.string(), v.string()),
  contactId: v.optional(v.union(v.string(), v.null())),
  lastInteraction: v.number(),
  currentNodeId: v.string(),
  ready: v.boolean(),
  waiting: v.union(
    v.null(),
    v.object({
      type: v.literal("collection"),
      field: v.union(
        v.literal("email"),
        v.literal("phone"),
        v.literal("full_name"),
        v.literal("last_text_input"),
      ),
      retry: v.string(),
      id: v.optional(v.string()),
      prompt: v.optional(v.string()),
    }),
    contentBlockInput,
    v.object({
      type: v.literal("smart_delay"),
      stopEpoch: v.optional(v.string()),
      token: v.string(),
      due: v.number(),
      sendHours: v.union(
        v.null(),
        v.object({ start: v.string(), end: v.string() }),
      ),
      timezone: v.string(),
    }),
  ),
  eventChain: v.optional(v.array(v.string())),
  executedSteps: v.optional(v.number()),
  stepError: v.optional(v.string()),
});
