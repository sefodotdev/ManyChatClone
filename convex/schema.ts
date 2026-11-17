import {
  storedAutomation,
  automationSnapshot,
  sequenceInput,
} from "./domain_validators";
import { messagingEvent, jobPayload, sessionPayload } from "./validators";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const id = { id: v.string() };
const scoped = { ...id, workspace: v.string() };
const created = { created: v.string() };

export default defineSchema({
  automations: defineTable({ ...scoped, data: storedAutomation })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"]),
  channels: defineTable({
    ...scoped,
    data: v.any(),
    token: v.string(),
    pageId: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_page", ["pageId"]),
  revisions: defineTable({
    ...scoped,
    ...created,
    automation_id: v.string(),
    data: automationSnapshot,
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_flow", ["workspace", "automation_id", "created"]),
  pending: defineTable({ ...scoped, data: v.string(), expires: v.number() })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_expiry", ["expires"]),
  stop_fences: defineTable({
    ...scoped,
    cutoff: v.number(),
    generation: v.optional(v.number()),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"]),
  report_totals: defineTable({
    ...id,
    workspace: v.string(),
    scope: v.string(),
    metric: v.string(),
    sort: v.number(),
    count: v.number(),
  })
    .index("by_stable_id", ["id"])
    .index("by_scope", ["workspace", "scope", "metric", "sort"]),
  report_ledger: defineTable({
    ...id,
    workspace: v.string(),
    entries: v.array(
      v.object({ scope: v.string(), metric: v.string(), sort: v.number() }),
    ),
  }).index("by_stable_id", ["id"]),
  report_state: defineTable({
    ready: v.boolean(),
    completed: v.optional(v.array(v.number())),
  }),
  inbox: defineTable({
    ...id,
    workspace: v.string(),
    channelId: v.string(),
    event: messagingEvent,
    status: v.union(v.literal("pending"), v.literal("processed")),
    received: v.number(),
  })
    .index("by_stable_id", ["id"])
    .index("by_channel_status", ["channelId", "status", "received"]),
  ingress_lanes: defineTable({
    ...id,
    token: v.string(),
    expires: v.number(),
  }).index("by_stable_id", ["id"]),
  events: defineTable({ ...id, created: v.number() }).index("by_stable_id", [
    "id",
  ]),
  jobs: defineTable({
    ...scoped,
    ...created,
    data: jobPayload,
    status: v.string(),
    attempts: v.number(),
    due: v.number(),
    error: v.string(),
    automationId: v.string(),
    channelId: v.string(),
    afterJob: v.optional(v.union(v.string(), v.null())),
  })
    .index("by_after", ["workspace", "afterJob"])
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "created"])
    .index("by_status_due", ["status", "due"])
    .index("by_workspace_status", ["workspace", "status", "created"])
    .index("by_workspace_flow", ["workspace", "automationId", "created"])
    .index("by_flow", ["workspace", "automationId"])
    .index("by_channel", ["workspace", "channelId"])
    .index("by_flow_status", ["workspace", "automationId", "status"])
    .index("by_channel_status", ["workspace", "channelId", "status"])
    .index("by_status_channel_due", ["status", "channelId", "due"])
    .index("by_status_dependency", ["status", "afterJob"])
    .index("by_status_channel_dependency_due", [
      "status",
      "channelId",
      "afterJob",
      "due",
    ]),
  message_sessions: defineTable({
    ...scoped,
    channelId: v.string(),
    recipientId: v.string(),
    updated: v.number(),
    expires: v.number(),
    data: sessionPayload,
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_recipient", ["channelId", "recipientId"])
    .index("by_expiry", ["expires"]),
  contacts: defineTable({
    ...scoped,
    ...created,
    platform: v.string(),
    account_id: v.string(),
    author_id: v.string(),
    name: v.string(),
    subscription: v.string(),
    fields: v.optional(v.record(v.string(), v.string())),
    randomizerChoices: v.optional(v.record(v.string(), v.string())),
    messaging_id: v.optional(v.string()),
    last_interaction: v.optional(v.number()),
    custom_fields: v.optional(v.record(v.string(), v.string())),
    updated: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "updated"])
    .index("by_person", ["workspace", "platform", "account_id", "author_id"])
    .index("by_messaging", [
      "workspace",
      "platform",
      "account_id",
      "messaging_id",
    ]),
  tags: defineTable({ ...scoped, name: v.string() })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "name"]),
  sequences: defineTable({
    ...scoped,
    data: v.object({
      ...sequenceInput.fields,
      id: v.string(),
      createdAt: v.optional(v.string()),
      updatedAt: v.optional(v.string()),
    }),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"]),
  sequence_memberships: defineTable({
    ...scoped,
    contact_id: v.string(),
    sequence_id: v.string(),
    token: v.string(),
    step: v.number(),
    started: v.number(),
    status: v.string(),
    steps: v.array(
      v.object({ automationId: v.string(), delaySeconds: v.number() }),
    ),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_contact", ["workspace", "contact_id"])
    .index("by_sequence", ["workspace", "sequence_id"]),
  trigger_schedules: defineTable({
    ...scoped,
    stopEpoch: v.optional(v.string()),
    automationId: v.string(),
    revisionId: v.string(),
    triggerId: v.string(),
    contactId: v.string(),
    due: v.number(),
    token: v.string(),
    status: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_contact", ["workspace", "contactId"]),
  contact_tags: defineTable({
    ...scoped,
    contact_id: v.string(),
    tag_id: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_contact", ["workspace", "contact_id"])
    .index("by_tag", ["workspace", "tag_id"]),
  runs: defineTable({
    ...scoped,
    ...created,
    automation_id: v.string(),
    revision_id: v.string(),
    contact_id: v.union(v.string(), v.null()),
    triggerType: v.optional(v.string()),
    outcome: v.optional(v.string()),
    reason: v.optional(v.string()),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "created"])
    .index("by_flow", ["workspace", "automation_id"])
    .index("by_contact", ["workspace", "contact_id"]),
  folders: defineTable({
    ...scoped,
    name: v.string(),
    parentId: v.optional(v.string()),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "name"]),
  workspace_settings: defineTable({
    ...scoped,
    data: v.object({
      name: v.optional(v.string()),
      timezone: v.optional(v.string()),
      collapsedNav: v.optional(v.boolean()),
    }),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"]),
  audit: defineTable({
    ...scoped,
    ...created,
    action: v.string(),
    resource: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "created"]),
  workspaces: defineTable({
    ...id,
    ...created,
    slug: v.string(),
    name: v.string(),
    salt: v.string(),
    password_hash: v.string(),
    channel_id: v.optional(v.string()),
  })
    .index("by_stable_id", ["id"])
    .index("by_slug", ["slug"])
    .index("by_channel", ["channel_id"]),
  account_pending: defineTable({
    ...id,
    user_id: v.string(),
    data: v.string(),
    expires: v.number(),
  })
    .index("by_stable_id", ["id"])
    .index("by_user", ["user_id"])
    .index("by_expiry", ["expires"]),
  account_assets: defineTable({
    ...id,
    user_id: v.string(),
    platform: v.string(),
    account_id: v.string(),
    pageId: v.string(),
    data: v.any(),
    token: v.string(),
    updated: v.string(),
    attempt: v.optional(v.string()),
    attempt_expires: v.optional(v.number()),
  })
    .index("by_stable_id", ["id"])
    .index("by_user", ["user_id"]),
  app_users: defineTable({
    ...id,
    ...created,
    active_workspace: v.union(v.string(), v.null()),
  }).index("by_stable_id", ["id"]),
  workspace_memberships: defineTable({
    ...scoped,
    ...created,
    user_id: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_user", ["user_id"])
    .index("by_user_workspace", ["user_id", "workspace"]),
  sessions: defineTable({ ...scoped, expires: v.number() })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_expiry", ["expires"]),
  limits: defineTable({ ...id, attempts: v.number(), reset: v.number() })
    .index("by_stable_id", ["id"])
    .index("by_expiry", ["reset"]),
  delivery_attempts: defineTable({
    ...scoped,
    job_id: v.string(),
    attempt: v.number(),
    started: v.string(),
    finished: v.union(v.string(), v.null()),
    outcome: v.string(),
    error: v.string(),
    provider_id: v.union(v.string(), v.null()),
    dispatched: v.optional(v.boolean()),
    executionToken: v.optional(v.string()),
    dispatchConfirmed: v.optional(v.boolean()),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_job", ["workspace", "job_id", "attempt"]),
  delivery_reviews: defineTable({
    ...scoped,
    ...created,
    job_id: v.string(),
    actor: v.string(),
    reason: v.string(),
    note: v.string(),
    outcome: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace"])
    .index("by_job", ["workspace", "job_id"]),
  template_installations: defineTable({
    ...scoped,
    ...created,
    template_id: v.string(),
    version: v.number(),
    automation_id: v.string(),
  })
    .index("by_stable_id", ["id"])
    .index("by_workspace", ["workspace", "created"]),
  runtime_state: defineTable({
    ...id,
    updated: v.string(),
    cursor: v.optional(v.string()),
  }).index("by_stable_id", ["id"]),
  delivery_lanes: defineTable({
    ...id,
    nextAt: v.number(),
    job: v.union(v.string(), v.null()),
  }).index("by_stable_id", ["id"]),
  migration_batches: defineTable({
    ...id,
    digest: v.string(),
    count: v.number(),
    created: v.string(),
  }).index("by_stable_id", ["id"]),
});
