import { afterEach, expect, it, vi } from "vitest";
import type { FunctionReference } from "convex/server";
import type { Workspace } from "../lib/backend-contracts";
import type { ContactsPage } from "../lib/backend-types";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { internal } from "../convex/_generated/api";
import { Store } from "../convex/store";

const rawGet = internal.api.get as FunctionReference<
  "query",
  "internal",
  { name: string; q?: Record<string, string> },
  any
>;
const createWorkspace = internal.api.update as FunctionReference<
  "mutation",
  "internal",
  {
    name: "workspaces";
    method: string;
    body: { action: "create"; name: string };
  },
  Workspace
>;
const modules = import.meta.glob("../convex/**/*.ts");

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("bounded backfill makes exact reports independent of retained histories above 10000 rows", async () => {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  const t = convexTest(schema, modules),
    alice = t.withIdentity({ subject: "report-owner" });
  const workspace = await alice.mutation(createWorkspace, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name: "Reporting fixture" },
  });
  await t.run(async (ctx) => {
    for (let i = 0; i < 10001; i++) {
      const created = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
      await ctx.db.insert("jobs", {
        id: `history-${i}`,
        workspace: workspace.id,
        created,
        status: "sent",
        attempts: 1,
        due: 0,
        error: "",
        automationId: "retained-flow",
        channelId: "fixture",
        data: {
          automationId: "retained-flow",
          action: "dm",
          platform: "instagram",
        },
      });
      await ctx.db.insert("contacts", {
        id: `person-${i}`,
        workspace: workspace.id,
        created,
        updated: created,
        name: `Person ${i}`,
        platform: "instagram",
        account_id: "fixture",
        author_id: String(i),
        subscription: "unknown",
      });
    }
    await ctx.db.insert("jobs", {
      id: "other-tenant",
      workspace: "unowned",
      created: "2099-01-01T00:00:00.000Z",
      status: "pending",
      attempts: 0,
      due: 0,
      error: "",
      automationId: "foreign",
      channelId: "foreign",
      data: {},
    });
  });
  const read = (name: string, q: Record<string, string> = {}) =>
    alice.query(rawGet, { name, q });
  await expect(read("contactCount")).rejects.toThrow("being reconciled");
  await expect(read("stats")).rejects.toThrow("being reconciled");
  await expect(read("shell")).resolves.toMatchObject({
    settings: { name: "Reporting fixture" },
    channels: [],
  });
  const recent = await read("activity");
  expect(recent).toHaveLength(100);
  expect(recent[0].id).toBe("history-10000");
  const contacts = await read("contacts", { browse: "1" });
  expect(contacts.items).toHaveLength(25);
  expect(contacts.isDone).toBe(false);
  const next = await read("contacts", { browse: "1", cursor: contacts.cursor });
  expect(next.items).toHaveLength(25);
  expect(
    new Set([...contacts.items, ...next.items].map((p) => p.id)).size,
  ).toBe(50);
  const history = await read("operations", {
    browse: "1",
    status: "sent",
    from: "2026-01-01T02:46:35Z",
  });
  expect(history.activity.map((r: { id: string }) => r.id)).toEqual([
    "history-10000",
    "history-9999",
    "history-9998",
    "history-9997",
    "history-9996",
    "history-9995",
  ]);
  expect(history.isDone).toBe(true);
  expect(history.queue).toEqual([]);
  const batch = await t.mutation(internal.reporting.backfill, {
    table: 0,
    cursor: null,
  });
  expect(batch.count).toBe(64);
  expect(batch.done).toBe(false);
  expect(batch.cursor).toBeTruthy();
  // Full 10001-row reconciliation runs against the actual indexed local
  // backend in scripts/reporting-capacity.mjs; convex-test emulates indexes.
  const logs = await read("operations", { browse: "1", view: "logs" });
  expect(logs.logs[0].action).toBe("workspace.create");
  expect(JSON.stringify(logs)).not.toContain("other-tenant");
}, 120000);

it("empty filtered cursor pages expose continuation and tag queries stay workspace scoped", async () => {
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  const t = convexTest(schema, modules),
    alice = t.withIdentity({ subject: "alice" });
  const w = await alice.mutation(createWorkspace, {
    name: "workspaces",
    method: "POST",
    body: { action: "create", name: "Cursor fixture" },
  });
  await t.run(async (ctx) => {
    const s = new Store(ctx);
    for (let i = 0; i < 300; i++)
      await s.insert("contacts", {
        id: `person-${i}`,
        workspace: w.id,
        created: "2026-01-01",
        updated: `2026-01-${String(i + 1).padStart(2, "0")}`,
        name: i === 0 ? "Rare match" : "Other",
        platform: "instagram",
        account_id: "fixture",
        author_id: String(i),
        subscription: "unknown",
      });
    await s.insert("contact_tags", {
      id: "foreign-link",
      workspace: "foreign",
      contact_id: "person-0",
      tag_id: "tag",
    });
  });
  const first: ContactsPage = await alice.query(rawGet, {
    name: "contacts",
    q: { browse: "1", search: "Rare" },
  });
  expect(first.items).toEqual([]);
  expect(first.isDone).toBe(false);
  const second: ContactsPage = await alice.query(rawGet, {
    name: "contacts",
    q: { browse: "1", search: "Rare", cursor: first.cursor },
  });
  expect(second.items.map((p: { name: string }) => p.name)).toEqual([
    "Rare match",
  ]);
  expect(second.isDone).toBe(true);
  const tag: ContactsPage = await alice.query(rawGet, {
    name: "contacts",
    q: { browse: "1", tag: "tag" },
  });
  expect(tag.items).toEqual([]);
});
