// Independent review: corrected-behavior probe. One case currently fails.
import { afterEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "../../../convex/schema";
import { api, internal } from "../../../convex/_generated/api";
import { automationSchema } from "../../../lib/automation";
import { Store } from "../../../convex/store";
import { newEntryTrigger } from "../../../lib/triggers";
const modules = import.meta.glob("../../../convex/**/*.ts");
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
async function fixture() {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_PROVIDER", "clerk");
  vi.stubEnv("DELIVERY_MODE", "disabled");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("Network forbidden");
    }),
  );
  const t = convexTest(schema, modules),
    alice = t.withIdentity({ subject: "hardening-owner" });
  const created = await alice.mutation(api.navigation.createWorkspace, {
    name: "Hardening",
  });
  if (!("id" in created)) throw new Error("Workspace fixture failed");
  const workspace = created.id;
  await t.run((ctx) =>
    new Store(ctx).insert("channels", {
      id: "instagram:123",
      workspace,
      pageId: "777",
      token: "unusable",
      data: {
        id: "instagram:123",
        platform: "instagram",
        accountId: "123",
        pageId: "777",
        name: "Fixture",
        username: "fixture",
        connectedAt: new Date().toISOString(),
      },
    }),
  );
  const document = automationSchema.parse({
    name: "Flow",
    platform: "instagram",
    channelId: "instagram:123",
    trigger: "any",
    keywords: [],
    publicReply: "Thanks",
    dm: "Original",
    link: "",
    status: "draft",
  });
  const draft = await alice.mutation(api.workspace.saveDraft, {
    workspace,
    document,
    expectedVersion: 0,
  });
  const live = await alice.mutation(api.workspace.publishDraft, {
    workspace,
    document: automationSchema.parse(draft),
    expectedVersion: draft.draftVersion!,
  });
  return { t, alice, workspace, live, document };
}

it.each([false, true])(
  "cross-review: queued contact event with no stop, epoch present=%s",
  async (withEpoch) => {
    const { t, alice, workspace, live } = await fixture();
    await alice.mutation(api.workspace.publishDraft, {
      workspace,
      expectedVersion: live.draftVersion!,
      document: automationSchema.parse({
        ...live,
        publicReply: "",
        graph: undefined,
        messageNodes: live.messageNodes!.map((node) => ({
          ...node,
          sendMode: "within_window",
        })),
        entryTriggers: [newEntryTrigger("contact-created")],
      }),
    });
    await t.run((ctx) =>
      new Store(ctx).insert("contacts", {
        id: "legacy-queued-person",
        workspace,
        platform: "instagram",
        account_id: "123",
        author_id: "999",
        messaging_id: "999",
        last_interaction: Date.now(),
        name: "Person",
        subscription: "unknown",
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
      }),
    );
    expect(
      await t.run((ctx) => ctx.db.query("stop_fences").collect()),
    ).toHaveLength(0);
    await t.mutation(internal.triggers.contactChanged, {
      event: {
        workspace,
        contactId: "legacy-queued-person",
        eventId: "legacy-queued-event",
        chain: [],
        created: true,
        fields: {},
        customFields: {},
        ...(withEpoch ? { stopEpochs: { [live.id]: "[0,0]" } } : {}),
      },
    });
    expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(
      1,
    );
  },
);
