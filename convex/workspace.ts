import {
  query,
  mutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { v, type PropertyValidators, type ObjectType } from "convex/values";
import { Store, requireWorkspace, clean, fail } from "./store";
import { read } from "./reads";
import { write } from "./writes";
import { save } from "./automations";
import { draftInput, sequenceInput } from "./domain_validators";
import type { Automation } from "../lib/types";
import type { AutomationDetail, ContactDetail } from "../lib/backend-contracts";
import type {
  LibraryResult,
  ContactsPage,
  OperationsPage,
  DeliveryDetail,
} from "../lib/backend-types";
const credential = v.optional(
  v.object({ gateway: v.string(), session: v.string() }),
);
const scope = { workspace: v.string(), credential };
function scopedQuery<A extends PropertyValidators, R>(
  args: A,
  run: (s: Store, ws: string, a: ObjectType<A>) => Promise<R>,
) {
  return query({
    args: { ...args, ...scope },
    handler: async (ctx: QueryCtx, a) => {
      const ws = await requireWorkspace(ctx, a.credential, a.workspace);
      return clean(await run(new Store(ctx), ws.id, a as ObjectType<A>));
    },
  });
}
function scopedMutation<A extends PropertyValidators, R>(
  args: A,
  run: (s: Store, ws: string, a: ObjectType<A>, actor: string) => Promise<R>,
) {
  return mutation({
    args: { ...args, ...scope },
    handler: async (ctx: MutationCtx, a) => {
      const ws = await requireWorkspace(ctx, a.credential, a.workspace);
      const actor =
        (await ctx.auth.getUserIdentity())?.subject ||
        "Workspace operator (legacy access)";
      return clean(await run(new Store(ctx), ws.id, a as ObjectType<A>, actor));
    },
  });
}
export const listAutomations = scopedQuery(
  {},
  (s, ws) => read(s, ws, "automations", {}) as Promise<Automation[]>,
);
export const automationRecord = scopedQuery(
  { id: v.string() },
  (s, ws, a) =>
    read(s, ws, "automations", { id: a.id, record: "1" }) as Promise<{
      automation: Automation;
    }>,
);
export const automationDetail = scopedQuery(
  { id: v.string() },
  (s, ws, a) =>
    read(s, ws, "automations", { id: a.id }) as Promise<AutomationDetail>,
);
const libraryFilters = {
  search: v.optional(v.string()),
  page: v.optional(v.string()),
  status: v.optional(v.string()),
  platform: v.optional(v.string()),
  trigger: v.optional(v.string()),
  sort: v.optional(v.string()),
  direction: v.optional(v.string()),
  trash: v.optional(v.string()),
  folder: v.optional(v.string()),
};
export const automationLibrary = scopedQuery(
  libraryFilters,
  (s, ws, a) =>
    read(s, ws, "automations", {
      ...a,
      view: "library",
    }) as Promise<LibraryResult>,
);
export const shell = scopedQuery({}, (s, ws) => read(s, ws, "shell", {}));
export const settings = scopedQuery({}, (s, ws) => read(s, ws, "settings", {}));
export const channels = scopedQuery({}, (s, ws) => read(s, ws, "channels", {}));
export const stats = scopedQuery({}, (s, ws) => read(s, ws, "stats", {}));
export const readiness = scopedQuery({}, (s, ws) =>
  read(s, ws, "readiness", {}),
);
export const dashboard = scopedQuery({}, (s, ws) =>
  read(s, ws, "dashboard", {}),
);
export const activity = scopedQuery({}, (s, ws) => read(s, ws, "activity", {}));
export const contactCount = scopedQuery({}, async (s, ws) => ({
  total: await read(s, ws, "contactCount", {}),
}));
export const tags = scopedQuery({}, (s, ws) => read(s, ws, "tags", {}));
export const folders = scopedQuery({}, (s, ws) => read(s, ws, "folders", {}));
export const sequences = scopedQuery({}, (s, ws) =>
  read(s, ws, "sequences", {}),
);
export const installedTemplates = scopedQuery({}, (s, ws) =>
  read(s, ws, "templates", {}),
);
export const contacts = scopedQuery(
  {
    search: v.optional(v.string()),
    tag: v.optional(v.string()),
    cursor: v.optional(v.string()),
  },
  (s, ws, a) =>
    read(s, ws, "contacts", { ...a, browse: "1" }) as Promise<ContactsPage>,
);
export const contactDetail = scopedQuery(
  { id: v.string() },
  (s, ws, a) => read(s, ws, "contacts", { id: a.id }) as Promise<ContactDetail>,
);
const operationFilters = {
  status: v.optional(v.string()),
  platform: v.optional(v.string()),
  automation: v.optional(v.string()),
  search: v.optional(v.string()),
  from: v.optional(v.string()),
  to: v.optional(v.string()),
  action: v.optional(v.string()),
  logs: v.optional(v.string()),
  cursor: v.optional(v.string()),
};
export const operations = scopedQuery(
  operationFilters,
  (s, ws, a) =>
    read(s, ws, "operations", {
      ...a,
      view: a.logs === "1" ? "logs" : "deliveries",
      browse: "1",
    }) as Promise<OperationsPage>,
);
export const deliveryDetail = scopedQuery(
  { id: v.string() },
  (s, ws, a) =>
    read(s, ws, "operations", { id: a.id }) as Promise<DeliveryDetail>,
);
export const saveDraft = scopedMutation(
  { document: draftInput, expectedVersion: v.number() },
  (s, ws, a) =>
    save(s, ws, {
      ...a.document,
      intent: "save",
      expectedVersion: a.expectedVersion,
    }),
);
export const publishDraft = scopedMutation(
  { document: draftInput, expectedVersion: v.number() },
  (s, ws, a) =>
    save(s, ws, {
      ...a.document,
      intent: "publish",
      expectedVersion: a.expectedVersion,
    }),
);
export const restoreRevision = scopedMutation(
  { id: v.string(), revisionId: v.string(), expectedVersion: v.number() },
  async (s, ws, a) => {
    const row = await s.get("automations", a.id, ws);
    if (!row) fail("Automation not found.", 404);
    return save(s, ws, {
      ...row.data,
      intent: "revision",
      revisionId: a.revisionId,
      expectedVersion: a.expectedVersion,
    });
  },
);
export const setAutomationState = scopedMutation(
  {
    id: v.string(),
    state: v.union(
      v.literal("pause"),
      v.literal("resume"),
      v.literal("restore"),
    ),
  },
  async (s, ws, a) => {
    const row = await s.get("automations", a.id, ws);
    if (!row) fail("Automation not found.", 404);
    return save(s, ws, { ...row.data, intent: a.state });
  },
);
export const setTrigger = scopedMutation(
  { id: v.string(), enabled: v.boolean() },
  async (s, ws, a) => {
    const row = await s.get("automations", a.id, ws);
    if (!row) fail("Automation not found.", 404);
    return save(s, ws, {
      ...row.data,
      intent: "trigger",
      triggerEnabled: a.enabled,
    });
  },
);
export const renameAutomation = scopedMutation(
  { id: v.string(), name: v.string(), expectedVersion: v.number() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "automations",
      "PATCH",
      { ...a, action: "rename" },
      {},
      actor,
    ) as Promise<Automation>,
);
export const moveAutomation = scopedMutation(
  { id: v.string(), folderId: v.string(), expectedVersion: v.number() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "automations",
      "PATCH",
      { ...a, action: "move" },
      {},
      actor,
    ) as Promise<Automation>,
);
export const duplicateAutomation = scopedMutation(
  { id: v.string() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "automations",
      "PATCH",
      { ...a, action: "duplicate" },
      {},
      actor,
    ) as Promise<Automation>,
);
export const deleteAutomation = scopedMutation(
  { id: v.string(), permanent: v.boolean() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "automations",
      "DELETE",
      {},
      { id: a.id, permanent: String(a.permanent) },
      actor,
    ) as Promise<{ ok: boolean }>,
);
export const saveSettings = scopedMutation(
  { name: v.string(), timezone: v.string(), collapsedNav: v.boolean() },
  (s, ws, a, actor) =>
    write(s, ws, "settings", "POST", a, {}, actor) as Promise<
      import("../lib/types").WorkspaceSettings
    >,
);
export const setChannelEnabled = scopedMutation(
  { id: v.string(), enabled: v.boolean() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "channels",
      "POST",
      { id: a.id, action: a.enabled ? "enable" : "disable" },
      {},
      actor,
    ) as Promise<import("../lib/types").Channel>,
);
export const disconnectChannel = scopedMutation(
  { id: v.string() },
  (s, ws, a, actor) =>
    write(s, ws, "channels", "DELETE", {}, { id: a.id }, actor) as Promise<{
      ok: boolean;
    }>,
);
export const saveFolder = scopedMutation(
  {
    id: v.optional(v.string()),
    name: v.string(),
    parentId: v.optional(v.string()),
  },
  (s, ws, a, actor) =>
    write(s, ws, "folders", "POST", a, {}, actor) as Promise<
      import("../lib/types").Folder
    >,
);
export const deleteFolder = scopedMutation(
  { id: v.string() },
  (s, ws, a, actor) =>
    write(s, ws, "folders", "DELETE", {}, { id: a.id }, actor) as Promise<{
      ok: boolean;
    }>,
);
export const createTag = scopedMutation(
  { name: v.string() },
  (s, ws, a, actor) =>
    write(s, ws, "tags", "POST", a, {}, actor) as Promise<{
      id: string;
      name: string;
    }>,
);
export const deleteTag = scopedMutation(
  { id: v.string() },
  (s, ws, a, actor) =>
    write(s, ws, "tags", "DELETE", {}, { id: a.id }, actor) as Promise<{
      ok: boolean;
    }>,
);
export const setContactTag = scopedMutation(
  { id: v.string(), tagId: v.string(), remove: v.boolean() },
  (s, ws, a, actor) =>
    write(s, ws, "contacts", "POST", a, {}, actor) as Promise<{ ok: boolean }>,
);
export const setContactField = scopedMutation(
  {
    id: v.string(),
    kind: v.union(v.literal("system"), v.literal("custom")),
    field: v.string(),
    value: v.string(),
  },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "contacts",
      "POST",
      { ...a, action: "set_field" },
      {},
      actor,
    ) as Promise<{ ok: boolean }>,
);
export const setContactSequence = scopedMutation(
  { id: v.string(), sequenceId: v.string(), remove: v.boolean() },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "contacts",
      "POST",
      { ...a, action: "sequence" },
      {},
      actor,
    ) as Promise<{ ok: boolean }>,
);
export const saveSequence = scopedMutation(
  { sequence: sequenceInput },
  (s, ws, a, actor) =>
    write(s, ws, "sequences", "POST", a.sequence, {}, actor) as Promise<
      import("../lib/triggers").Sequence
    >,
);
export const deleteSequence = scopedMutation(
  { id: v.string() },
  (s, ws, a, actor) =>
    write(s, ws, "sequences", "DELETE", {}, { id: a.id }, actor) as Promise<{
      ok: boolean;
    }>,
);
export const installTemplate = scopedMutation(
  {
    templateId: v.string(),
    name: v.string(),
    platform: v.union(v.literal("instagram"), v.literal("facebook")),
    channelId: v.optional(v.string()),
    keyword: v.string(),
    link: v.string(),
  },
  (s, ws, a, actor) =>
    write(s, ws, "templates", "POST", a, {}, actor) as Promise<{
      automation: Automation;
      installationId: string;
    }>,
);
export const cancelDelivery = scopedMutation(
  { ids: v.array(v.string()) },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "operations",
      "POST",
      { ...a, action: "cancel" },
      {},
      actor,
    ) as Promise<{ cancelled: number }>,
);
export const resolveDelivery = scopedMutation(
  {
    id: v.string(),
    outcome: v.union(v.literal("sent"), v.literal("cancelled")),
    note: v.string(),
  },
  (s, ws, a, actor) =>
    write(
      s,
      ws,
      "operations",
      "POST",
      { ...a, action: "resolve" },
      {},
      actor,
    ) as Promise<{ ok: boolean }>,
);
export const recordExport = scopedMutation(
  { count: v.number() },
  (s, ws, a, actor) =>
    write(s, ws, "contacts.export", "POST", a, {}, actor) as Promise<{
      ok: boolean;
    }>,
);
