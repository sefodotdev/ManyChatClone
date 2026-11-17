import { afterEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { automationSchema } from "../lib/automation";
import { Store } from "../convex/store";
import { contactEvents } from "../convex/contact_events";
import { encrypt } from "../lib/security";
import { newEntryTrigger } from "../lib/triggers";
import { scheduleContactDate } from "../convex/trigger_runtime";
const modules = import.meta.glob("../convex/**/*.ts");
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
it("binds reads and writes to membership in the specified workspace through a switch and membership revocation", async () => {
  const { t, alice, workspace } = await fixture();
  const other = await alice.mutation(api.navigation.createWorkspace, {
    name: "Other",
  });
  if (!("id" in other)) throw new Error("Fixture failed");
  expect(
    await alice.query(api.navigation.current, { workspace }),
  ).toMatchObject({
    id: workspace,
    name: "Hardening",
  });
  await alice.mutation(api.workspace.saveSettings, {
    workspace,
    name: "Original scope",
    timezone: "UTC",
    collapsedNav: false,
  });
  expect((await alice.query(api.workspace.settings, { workspace })).name).toBe(
    "Original scope",
  );
  expect(
    (await alice.query(api.workspace.settings, { workspace: other.id })).name,
  ).toBe("Other");
  await t.run(async (ctx) => {
    const member = await ctx.db
      .query("workspace_memberships")
      .withIndex("by_user_workspace", (q) =>
        q.eq("user_id", "hardening-owner").eq("workspace", workspace),
      )
      .unique();
    await ctx.db.delete(member!._id);
  });
  await expect(
    alice.query(api.workspace.settings, { workspace }),
  ).rejects.toThrow("Workspace access changed");
  await expect(
    alice.query(api.navigation.current, { workspace }),
  ).rejects.toThrow("Workspace access changed");
  await expect(
    alice.mutation(api.workspace.saveSettings, {
      workspace,
      name: "Forbidden",
      timezone: "UTC",
      collapsedNav: false,
    }),
  ).rejects.toThrow("Workspace access changed");
});
it.each(["switch", "revoke"] as const)(
  "rechecks the original workspace after media I/O when navigation or membership changes (%s)",
  async (change) => {
    const { t, alice, workspace, live } = await fixture();
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "a".repeat(64));
    vi.stubEnv("META_API_VERSION", "v27.0");
    await t.run(async (ctx) => {
      const channel = await new Store(ctx).get(
        "channels",
        live.channelId,
        workspace,
      );
      await ctx.db.patch(channel!._id, {
        token: encrypt("unusable-test-token"),
      });
    });
    let release!: () => void;
    let started!: () => void;
    const waiting = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        started();
        await gate;
        return Response.json({
          data: [{ id: "original-workspace-publication" }],
        });
      }),
    );
    const result = alice.action(api.actions.media, {
      workspace,
      id: live.channelId,
      after: "",
    });
    // Attach the rejection handler before releasing the action.
    const outcome = result.then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    await Promise.race([
      waiting,
      result.then(() => {
        throw new Error(
          "Media action returned before requesting its provider.",
        );
      }),
    ]);
    if (change === "switch") {
      await alice.mutation(api.navigation.createWorkspace, {
        name: "Other media scope",
      });
    } else {
      await t.run(async (ctx) => {
        const membership = await ctx.db
          .query("workspace_memberships")
          .withIndex("by_user_workspace", (q) =>
            q.eq("user_id", "hardening-owner").eq("workspace", workspace),
          )
          .unique();
        await ctx.db.delete(membership!._id);
      });
    }
    release();
    const settled = await outcome;
    if (change === "switch") {
      expect(settled).toEqual({
        value: {
          data: [{ id: "original-workspace-publication" }],
          after: null,
        },
      });
    } else {
      expect("error" in settled && String(settled.error)).toContain(
        "Workspace access changed",
      );
    }
  },
);
it("rejects stale publication and metadata changes, with narrow metadata preserving newer content", async () => {
  const { alice, workspace, live } = await fixture();
  const saved = await alice.mutation(api.workspace.saveDraft, {
    workspace,
    document: automationSchema.parse({ ...live, dm: "New content" }),
    expectedVersion: live.draftVersion!,
  });
  await expect(
    alice.mutation(api.workspace.publishDraft, {
      workspace,
      document: automationSchema.parse(live),
      expectedVersion: live.draftVersion!,
    }),
  ).rejects.toThrow("another tab");
  await expect(
    alice.mutation(api.workspace.renameAutomation, {
      workspace,
      id: live.id,
      name: "Stale",
      expectedVersion: live.draftVersion!,
    }),
  ).rejects.toThrow("another tab");
  const renamed = await alice.mutation(api.workspace.renameAutomation, {
    workspace,
    id: live.id,
    name: "Renamed",
    expectedVersion: saved.draftVersion!,
  });
  expect(renamed.dm).toBe("New content");
  expect(renamed.published!.dm).toBe("Original");
});
it("converts a legacy link-only edit into canonical message content", async () => {
  const { alice, workspace, live } = await fixture();
  const saved = await alice.mutation(api.workspace.saveDraft, {
    workspace,
    expectedVersion: live.draftVersion!,
    document: automationSchema.parse({
      ...live,
      link: "https://example.test/new-destination",
    }),
  });
  expect(saved.messageNodes![0].blocks[0]).toMatchObject({
    type: "text",
    text: "Original\n\nhttps://example.test/new-destination",
  });
  expect(saved.published!.messageNodes![0].blocks[0]).toMatchObject({
    type: "text",
    text: "Original",
  });
});
it.each(["pause", "disable", "disconnect"] as const)(
  "%s stops a 10001-job pending queue in bounded batches and fences old work after resume",
  async (control) => {
    const { t, alice, workspace, live } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 10001; i++)
        await ctx.db.insert("jobs", {
          id: `pending-${i}`,
          workspace,
          created: new Date().toISOString(),
          status: "pending",
          attempts: 0,
          due: 0,
          error: "",
          automationId: live.id,
          channelId: live.channelId,
          data: {},
        });
    });
    if (control === "pause")
      await alice.mutation(api.workspace.setAutomationState, {
        workspace,
        id: live.id,
        state: "pause",
      });
    else if (control === "disable")
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: false,
      });
    else
      await alice.mutation(api.workspace.disconnectChannel, {
        workspace,
        id: live.channelId,
      });
    expect(
      (
        await alice.query(api.workspace.automationRecord, {
          workspace,
          id: live.id,
        })
      ).automation.status,
    ).toBe("paused");
    let rows = await t.run((ctx) => ctx.db.query("jobs").collect());
    expect(rows.filter((r) => r.status === "cancelled")).toHaveLength(64);
    if (control === "disable")
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: true,
      });
    if (control === "disconnect")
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
    await alice.mutation(api.workspace.setAutomationState, {
      workspace,
      id: live.id,
      state: "resume",
    });
    const tail = rows.at(-1)!;
    await t.run((ctx) =>
      ctx.db.patch(tail._id, { status: "processing", attempts: 1 }),
    );
    expect(
      await t.mutation(internal.delivery.prepare, { id: tail.id, attempt: 1 }),
    ).toBeNull();
    rows = await t.run((ctx) => ctx.db.query("jobs").collect());
    expect(rows.find((r) => r.id === tail.id)!.status).toBe("cancelled");
    expect(fetch).not.toHaveBeenCalled();
    const fence = await t.run((ctx) => ctx.db.query("stop_fences").first());
    // A second bounded continuation advances cleanup without reading the history.
    await t.mutation(internal.stop_controls.cleanup, {
      workspace,
      ...(control === "pause"
        ? { flowId: live.id }
        : { channelId: live.channelId }),
      error: "Stopped",
      cutoff: fence!.cutoff,
    });
    expect(
      (await t.run((ctx) => ctx.db.query("jobs").collect())).filter(
        (r) => r.status === "cancelled",
      ),
    ).toHaveLength(129);
  },
  30000,
);
it("finds a ready parent behind 100 dependency-blocked children and preserves concurrency", async () => {
  const { t, workspace, live } = await fixture();
  await t.run(async (ctx) => {
    for (let i = 0; i < 101; i++)
      await ctx.db.insert("jobs", {
        id: i === 100 ? "parent" : `child-${i}`,
        workspace,
        created: new Date().toISOString(),
        status: "pending",
        attempts: 0,
        due: Date.now() - 1000 + i,
        error: "",
        automationId: live.id,
        channelId: live.channelId,
        ...(i < 100 ? { afterJob: "parent" } : {}),
        data: i < 100 ? { afterJob: "parent" } : {},
      });
  });
  await t.mutation(internal.delivery.pump, {});
  const jobs = await t.run((ctx) => ctx.db.query("jobs").collect());
  expect(
    jobs.filter((r) => r.status === "processing").map((r) => r.id),
  ).toEqual(["parent"]);
});
it.each(["sent", "failed", "review", "cancelled", "missing"])(
  "reconciles a historical dependency whose parent was already %s at upgrade",
  async (status) => {
    const { t, workspace, live } = await fixture();
    await t.run(async (ctx) => {
      const row = {
        workspace,
        created: new Date().toISOString(),
        attempts: 0,
        due: 0,
        error: "",
        automationId: live.id,
        channelId: live.channelId,
      };
      if (status !== "missing")
        await ctx.db.insert("jobs", {
          ...row,
          id: "old-parent",
          status,
          data: {},
        });
      await ctx.db.insert("jobs", {
        ...row,
        id: "old-child",
        status: "pending",
        afterJob: "old-parent",
        data: { afterJob: "old-parent" },
      });
    });
    await t.mutation(internal.delivery.pump, {});
    const invoked = new Set<string>();
    for (let count = 0; count < 20; count++) {
      const next = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).find(
          (row) =>
            [
              "job_dependencies:reconcile",
              "job_dependencies:resolve",
              "delivery:pump",
            ].includes(row.name) && !invoked.has(row._id),
        ),
      );
      if (!next) break;
      invoked.add(next._id);
      if (next.name === "delivery:pump")
        await t.mutation(internal.delivery.pump, next.args[0] as never);
      else if (next.name === "job_dependencies:resolve")
        await t.mutation(
          internal.job_dependencies.resolve,
          next.args[0] as never,
        );
      else
        await t.mutation(
          internal.job_dependencies.reconcile,
          next.args[0] as never,
        );
    }
    const child = await t.run((ctx) =>
      new Store(ctx).get("jobs", "old-child", workspace),
    );
    expect(child!.status).toBe(status === "sent" ? "processing" : "cancelled");
  },
);
it("bounds legacy dependency-parent payloads as well as small ready candidates", async () => {
  const { t, workspace, live } = await fixture();
  await t.run(async (ctx) => {
    const base = {
      workspace,
      created: new Date().toISOString(),
      attempts: 0,
      due: 0,
      error: "",
      automationId: live.id,
      channelId: live.channelId,
    };
    for (let i = 0; i < 6; i++) {
      await ctx.db.insert("jobs", {
        ...base,
        id: `wide-parent-${i}`,
        status: "failed",
        data: { text: "x".repeat(350000) },
      });
      await ctx.db.insert("jobs", {
        ...base,
        id: `legacy-child-${i}`,
        status: "pending",
        data: { afterJob: `wide-parent-${i}` },
      });
    }
  });
  await t.mutation(internal.delivery.pump, {});
  const children = (
    await t.run((ctx) => ctx.db.query("jobs").collect())
  ).filter((row) => row.id.startsWith("legacy-child-"));
  expect(children.filter((row) => row.status === "cancelled")).toHaveLength(2);
  expect(children.filter((row) => row.status === "pending")).toHaveLength(4);
});
it("keeps generic persistence silent and makes contact events explicit", async () => {
  const { t, workspace } = await fixture();
  const person = {
    id: "person",
    workspace,
    platform: "instagram",
    account_id: "123",
    author_id: "999",
    name: "Person",
    subscription: "unknown",
    fields: {},
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
  };
  await t.run(async (ctx) => {
    const s = new Store(ctx);
    await s.insert("contacts", person);
    const contact = await s.get("contacts", person.id, workspace);
    await s.patch(contact!, { name: "Raw persistence" });
    expect(
      (await ctx.db.system.query("_scheduled_functions").collect()).some(
        (row) => row.name === "triggers:contactChanged",
      ),
    ).toBe(false);
    await contactEvents(s).change(contact!, {
      fields: { email: "person@example.test" },
    });
  });
});
it("validates versioned stable payloads while retaining historical records", async () => {
  const { t, workspace, live } = await fixture();
  const row = {
    id: "historical",
    workspace,
    created: new Date().toISOString(),
    status: "sent",
    attempts: 1,
    due: 0,
    error: "",
    automationId: live.id,
    channelId: live.channelId,
  };
  await t.run((ctx) => ctx.db.insert("jobs", { ...row, data: {} }));
  await expect(
    t.run((ctx) =>
      ctx.db.insert("jobs", {
        ...row,
        id: "malformed-current",
        data: { payloadVersion: 1 },
      } as never),
    ),
  ).rejects.toThrow();
});
it("recovers an abandoned ingress lease without reordering or duplicate processing", async () => {
  const { t } = await fixture();
  const event = {
    id: "one",
    platform: "instagram" as const,
    accountId: "123",
    senderId: "999",
    timestamp: Date.now(),
    text: "hello",
  };
  await t.mutation(internal.ingress.receive, {
    events: [event, { ...event, id: "two" }],
  });
  await t.mutation(internal.ingress.receive, { events: [event] });
  const first = await t.mutation(internal.ingress.claim, {
    channelId: "instagram:123",
  });
  expect(first?.event.id).toBe("one");
  expect(
    await t.mutation(internal.ingress.claim, { channelId: "instagram:123" }),
  ).toBeNull();
  vi.setSystemTime(Date.now() + 60001);
  await t.mutation(internal.ingress.recover, {
    channelId: "instagram:123",
    token: first!.token,
  });
  const recovered = await t.mutation(internal.ingress.claim, {
    channelId: "instagram:123",
  });
  expect(recovered!.event.id).toBe("one");
  expect(recovered!.token).not.toBe(first!.token);
  await t.mutation(internal.ingress.complete, {
    channelId: "instagram:123",
    id: first!.id,
    token: first!.token,
    event,
  });
  expect(await t.run((ctx) => ctx.db.query("events").collect())).toHaveLength(
    0,
  );
  await t.mutation(internal.ingress.complete, {
    channelId: "instagram:123",
    id: recovered!.id,
    token: recovered!.token,
    event: { ...event, variables: { first_name: "Enriched" } },
  });
  const second = await t.mutation(internal.ingress.claim, {
    channelId: "instagram:123",
  });
  expect(second!.event.id).toBe("two");
  await t.mutation(internal.ingress.complete, {
    channelId: "instagram:123",
    id: second!.id,
    token: second!.token,
    event: second!.event,
  });
  expect(await t.run((ctx) => ctx.db.query("inbox").collect())).toHaveLength(2);
  expect(await t.run((ctx) => ctx.db.query("events").collect())).toHaveLength(
    2,
  );
  expect(
    (await t.run((ctx) => ctx.db.query("contacts").first()))!.fields!
      .first_name,
  ).toBe("Enriched");
});
it("caps global concurrency at four distinct channel lanes across repeated pumps", async () => {
  const { t, workspace, live } = await fixture();
  await t.run(async (ctx) => {
    for (let i = 0; i < 6; i++)
      await ctx.db.insert("jobs", {
        id: `lane-${i}`,
        workspace,
        created: new Date().toISOString(),
        status: "pending",
        attempts: 0,
        due: 0,
        error: "",
        automationId: live.id,
        channelId: `channel-${i}`,
        data: {},
      });
  });
  await t.mutation(internal.delivery.pump, {});
  await t.mutation(internal.delivery.pump, {});
  const processing = await t.run((ctx) =>
    ctx.db
      .query("jobs")
      .withIndex("by_status_due", (q) => q.eq("status", "processing"))
      .collect(),
  );
  expect(processing).toHaveLength(4);
  expect(new Set(processing.map((row) => row.channelId)).size).toBe(4);
});
it.each([false, true])(
  "finishes a bounded scheduling pass and visits ready work before its initial cursor (%s)",
  async (startMiddle) => {
    const { t, workspace, live } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 40; i++)
        await ctx.db.insert("jobs", {
          id: `future-${i}`,
          workspace,
          created: new Date().toISOString(),
          status: "pending",
          attempts: 0,
          due: startMiddle && i === 0 ? 0 : Date.now() + 60000,
          error: "",
          automationId: live.id,
          channelId: `future-lane-${String(i).padStart(2, "0")}`,
          data: {},
        });
      if (startMiddle)
        await ctx.db.insert("runtime_state", {
          id: "queue-cursor",
          updated: new Date().toISOString(),
          cursor: "future-lane-20",
        });
    });
    await t.mutation(internal.delivery.pump, {});
    const invoked = new Set<string>();
    for (let count = 0; count < 10; count++) {
      const next = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).find(
          (row) => row.name === "delivery:pump" && !invoked.has(row._id),
        ),
      );
      if (!next) break;
      invoked.add(next._id);
      await t.mutation(internal.delivery.pump, next.args[0] as never);
    }
    const remaining = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter(
        (row) => row.name === "delivery:pump" && !invoked.has(row._id),
      ),
    );
    expect(remaining).toHaveLength(0);
    expect(
      await t.run((ctx) => ctx.db.query("delivery_attempts").collect()),
    ).toHaveLength(startMiddle ? 1 : 0);
  },
);
it.each(["pause", "disable", "disconnect"] as const)(
  "%s fences a delayed sequence step even after immediate resume/reconnect",
  async (control) => {
    const { t, alice, workspace, live } = await fixture();
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.insert("contacts", {
        id: "sequence-person",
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
      });
      await s.insert("sequences", {
        id: "sequence",
        workspace,
        data: {
          id: "sequence",
          name: "Sequence",
          enabled: true,
          steps: [{ automationId: live.id, delaySeconds: 60 }],
        },
      });
      await s.insert("sequence_memberships", {
        id: "member",
        workspace,
        contact_id: "sequence-person",
        sequence_id: "sequence",
        token: "token",
        step: 0,
        started: Date.now(),
        status: "subscribed",
        steps: [{ automationId: live.id, delaySeconds: 60 }],
      });
    });
    const member = await t.run((ctx) =>
      new Store(ctx).get("sequence_memberships", "member", workspace),
    );
    if (control === "pause")
      await alice.mutation(api.workspace.setAutomationState, {
        workspace,
        id: live.id,
        state: "pause",
      });
    else if (control === "disable")
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: false,
      });
    else
      await alice.mutation(api.workspace.disconnectChannel, {
        workspace,
        id: live.channelId,
      });
    if (control === "disable")
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: true,
      });
    if (control === "disconnect")
      await t.run((ctx) =>
        new Store(ctx).insert("channels", {
          id: live.channelId,
          workspace,
          pageId: "777",
          token: "unusable",
          data: {
            id: live.channelId,
            platform: "instagram",
            accountId: "123",
            pageId: "777",
            name: "Fixture",
            connectedAt: new Date().toISOString(),
          },
        }),
      );
    await alice.mutation(api.workspace.setAutomationState, {
      workspace,
      id: live.id,
      state: "resume",
    });
    vi.setSystemTime(Date.now() + 60001);
    await t.mutation(internal.triggers.sequenceStep, {
      workspace,
      membershipId: member!.id,
      token: member!.token,
      step: 0,
      due: member!.started + 60000,
    });
    expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(
      0,
    );
    expect(fetch).not.toHaveBeenCalled();
  },
);
it.each([
  ["no fence", 1],
  ["current generation", 1],
  ["unrelated flow fence", 1],
  ["unrelated channel fence", 1],
  ["flow stop and resume", 0],
  ["channel stop and resume", 0],
  ["applicable zero-cutoff fence", 0],
] as const)(
  "preserves historical contact events with %s (%i jobs)",
  async (control, expectedJobs) => {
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
        id: "historical-person",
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
    if (control === "flow stop and resume") {
      await alice.mutation(api.workspace.setAutomationState, {
        workspace,
        id: live.id,
        state: "pause",
      });
      await alice.mutation(api.workspace.setAutomationState, {
        workspace,
        id: live.id,
        state: "resume",
      });
    } else if (control === "channel stop and resume") {
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: false,
      });
      await alice.mutation(api.workspace.setChannelEnabled, {
        workspace,
        id: live.channelId,
        enabled: true,
      });
      await alice.mutation(api.workspace.setAutomationState, {
        workspace,
        id: live.id,
        state: "resume",
      });
    } else if (control.includes("fence") && control !== "no fence") {
      const channel = control === "unrelated channel fence";
      const id =
        control === "applicable zero-cutoff fence" ? live.id : "unrelated";
      await t.run((ctx) =>
        new Store(ctx).insert("stop_fences", {
          id: JSON.stringify([workspace, channel ? "channel" : "flow", id]),
          workspace,
          cutoff: control === "applicable zero-cutoff fence" ? 0 : Date.now(),
          generation: 1,
        }),
      );
    }
    const event = {
      workspace,
      contactId: "historical-person",
      eventId: "historical-event",
      chain: [],
      created: true,
      fields: {},
      customFields: {},
      ...(control === "current generation"
        ? { stopEpochs: { [live.id]: "[0,0]" } }
        : {}),
    };
    await t.mutation(internal.triggers.contactChanged, { event });
    await t.mutation(internal.triggers.contactChanged, { event });
    expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(
      expectedJobs,
    );
    expect(
      await t.run((ctx) =>
        new Store(ctx).get("events", `contact:${workspace}:historical-event`),
      ),
    ).not.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  },
);
it("does not replay a queued contact event across pause/resume, but accepts a fresh event", async () => {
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
    contactEvents(new Store(ctx)).create({
      id: "queued-person",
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
  const queued = await t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect()).find(
      (row) => row.name === "triggers:contactChanged",
    )!,
  );
  await alice.mutation(api.workspace.setAutomationState, {
    workspace,
    id: live.id,
    state: "pause",
  });
  await alice.mutation(api.workspace.setAutomationState, {
    workspace,
    id: live.id,
    state: "resume",
  });
  await t.mutation(internal.triggers.contactChanged, queued.args[0] as never);
  expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(0);
  await t.run((ctx) =>
    contactEvents(new Store(ctx)).create({
      id: "fresh-person",
      workspace,
      platform: "instagram",
      account_id: "123",
      author_id: "1000",
      messaging_id: "1000",
      last_interaction: Date.now(),
      name: "Fresh",
      subscription: "unknown",
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
    }),
  );
  const fresh = await t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((row) => row.name === "triggers:contactChanged")
      .at(-1)!,
  );
  await t.mutation(internal.triggers.contactChanged, fresh.args[0] as never);
  expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(1);
});
it.each([false, true])(
  "fences old date tokens and allows explicit rescheduling after resume (%s)",
  async (reschedule) => {
    const { t, alice, workspace, live } = await fixture();
    const trigger = {
      ...newEntryTrigger("date-time"),
      dateTime: new Date(Date.now() + 60000).toISOString(),
      timezone: "UTC",
    };
    const published = await alice.mutation(api.workspace.publishDraft, {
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
        entryTriggers: [trigger],
      }),
    });
    await t.run(async (ctx) => {
      const s = new Store(ctx);
      await s.insert("contacts", {
        id: "date-person",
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
      });
      await scheduleContactDate(
        s,
        ctx,
        published,
        trigger,
        (await s.get("contacts", "date-person", workspace))!,
      );
    });
    const old = await t.run((ctx) => ctx.db.query("trigger_schedules").first());
    await alice.mutation(api.workspace.setAutomationState, {
      workspace,
      id: live.id,
      state: "pause",
    });
    await alice.mutation(api.workspace.setAutomationState, {
      workspace,
      id: live.id,
      state: "resume",
    });
    if (reschedule)
      await t.mutation(internal.triggers.dateSweep, {
        workspace,
        automationId: live.id,
        revisionId: published.publishedRevisionId!,
        cursor: null,
      });
    const current = await t.run((ctx) =>
      ctx.db.query("trigger_schedules").first(),
    );
    vi.setSystemTime(old!.due + 1);
    await t.mutation(internal.triggers.fireDate, {
      workspace,
      id: old!.id,
      token: old!.token,
    });
    expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(
      0,
    );
    if (reschedule) {
      expect(current!.token).not.toBe(old!.token);
      await t.mutation(internal.triggers.fireDate, {
        workspace,
        id: current!.id,
        token: current!.token,
      });
      expect(await t.run((ctx) => ctx.db.query("jobs").collect())).toHaveLength(
        1,
      );
    }
  },
);
it("keeps reconciliation exact across concurrent updates, deletions, repeat pages and unique contacts", async () => {
  const { t, alice, workspace, live } = await fixture();
  await t.run(async (ctx) => {
    for (let i = 0; i < 80; i++)
      await ctx.db.insert("contacts", {
        id: `old-${i}`,
        workspace,
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        name: "Person",
        platform: "instagram",
        account_id: "123",
        author_id: String(i),
        subscription: "unknown",
      });
    await ctx.db.insert("runs", {
      id: "run-one",
      workspace,
      created: new Date().toISOString(),
      automation_id: live.id,
      revision_id: "historical",
      contact_id: "old-0",
    });
    await ctx.db.insert("runs", {
      id: "run-two",
      workspace,
      created: new Date().toISOString(),
      automation_id: live.id,
      revision_id: "historical",
      contact_id: "old-0",
    });
  });
  const first = await t.mutation(internal.reporting.backfill, {
    table: 0,
    cursor: null,
  });
  await t.run(async (ctx) => {
    const s = new Store(ctx);
    await s.remove(await s.get("contacts", "old-0", workspace));
    const existing = await s.get("contacts", "old-79", workspace);
    await s.patch(existing!, { name: "Updated during backfill" });
  });
  let next = first;
  while (!next.done)
    next = await t.mutation(internal.reporting.backfill, {
      table: next.table,
      cursor: next.cursor,
    });
  expect(
    (await alice.query(api.workspace.contactCount, { workspace })).total,
  ).toBe(79);
  expect(
    (
      await alice.query(api.workspace.automationDetail, {
        workspace,
        id: live.id,
      })
    ).metrics,
  ).toMatchObject({ runs: 2, uniqueContacts: 1 });
  await t.run(async (ctx) => {
    const s = new Store(ctx),
      run = await s.get("runs", "run-two", workspace);
    await s.patch(run!, { contact_id: "old-1" });
  });
  expect(
    (
      await alice.query(api.workspace.automationDetail, {
        workspace,
        id: live.id,
      })
    ).metrics.uniqueContacts,
  ).toBe(2);
  await t.mutation(internal.reporting.backfill, { table: 2, cursor: null });
  expect(
    (
      await alice.query(api.workspace.automationDetail, {
        workspace,
        id: live.id,
      })
    ).metrics.uniqueContacts,
  ).toBe(2);
});
