import type { QueryName, QueryResults } from "../lib/backend-contracts";
import type { LibraryResult } from "../lib/backend-types";
import type { Automation, Channel, FlowMetrics, Contact } from "../lib/types";
import { Store, fail, now, type Row } from "./store";
import { operationQuery, OperationError } from "../lib/operation-filters";
import { deliveryMode } from "../lib/delivery-mode";
import { deliverySendMode } from "../lib/capabilities";
import { reconnectNotice } from "../lib/meta-connection";

export function deliveryRow(r: Row) {
  const j = r.data;
  return {
    id: r.id,
    automationId: j.automationId,
    automationName: j.automationName,
    platform: j.platform,
    username: j.username,
    comment: j.comment,
    action: j.action,
    ...(j.action === "dm" ? { sendMode: deliverySendMode(j) } : {}),
    status: r.status,
    error: r.error,
    text: j.text,
    revisionId: j.revisionId,
    attempts: r.attempts,
    createdAt: r.created,
    channelId: j.channelId,
    accountId: j.accountId,
    nodeId: j.nodeId,
    ...(r.status === "pending" ? { dueAt: new Date(r.due).toISOString() } : {}),
  };
}
export function metrics(runs: Row[], jobs: Row[]): FlowMetrics {
  return {
    runs: runs.length,
    uniqueContacts: new Set(runs.map((r) => r.contact_id).filter(Boolean)).size,
    repliesAccepted: jobs.filter(
      (j) => j.status === "sent" && j.data.action === "reply",
    ).length,
    dmsAccepted: jobs.filter(
      (j) => j.status === "sent" && j.data.action === "dm",
    ).length,
    failed: jobs.filter((j) => j.status === "failed").length,
    review: jobs.filter((j) => j.status === "review").length,
  };
}
export async function settings(s: Store, ws: string) {
  const row = await s.get("workspace_settings", ws, ws),
    w = await s.get("workspaces", ws);
  return {
    name: w?.name || "My workspace",
    timezone: "UTC",
    collapsedNav: false,
    ...row?.data,
  };
}
export async function contact(s: Store, ws: string, r: Row): Promise<Contact> {
  const links = await s.indexed("contact_tags", "by_contact", {
    workspace: ws,
    contact_id: r.id,
  });
  const memberships = await s.indexed("sequence_memberships", "by_contact", {
    workspace: ws,
    contact_id: r.id,
  });
  const sequences = (
    await Promise.all(
      memberships.map(async (member) => {
        const sequence = await s.get("sequences", member.sequence_id, ws);
        return sequence
          ? {
              id: sequence.id,
              name: sequence.data.name,
              status:
                member.step >= member.steps.length ? "completed" : "subscribed",
            }
          : null;
      }),
    )
  ).filter((value) => value !== null);
  const tags = (
    await Promise.all(links.map((l) => s.get("tags", l.tag_id, ws)))
  )
    .filter((t) => t !== null)
    .map((t) => ({ id: t.id, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    id: r.id,
    platform: r.platform,
    accountId: r.account_id,
    authorId: r.author_id,
    name: r.name,
    subscription: r.subscription,
    fields: r.fields || {},
    customFields: r.custom_fields || {},
    sequences,
    lastInteraction: r.last_interaction || 0,
    createdAt: r.created,
    updatedAt: r.updated,
    tags,
  };
}
export async function readiness(s: Store, ws: string) {
  const jobs = await s.all("jobs", ws),
    attempts = await s.all("delivery_attempts", ws),
    reviews = await s.all("delivery_reviews", ws);
  const heartbeat = await s.get("runtime_state", "delivery-worker");
  const evidence = (channelId?: string) => {
    const rows = jobs.filter((j) => !channelId || j.channelId === channelId),
      ids = new Set(rows.map((j) => j.id));
    return {
      accepted: rows.filter((j) => j.status === "sent").length,
      lastAcceptedAt:
        [
          ...attempts
            .filter((a) => ids.has(a.job_id) && a.outcome === "sent")
            .map((a) => a.finished),
          ...reviews
            .filter((r) => ids.has(r.job_id) && r.outcome === "sent")
            .map((r) => r.created),
        ]
          .filter(Boolean)
          .sort()
          .at(-1) || null,
      lastAcceptedJobCreatedAt:
        rows
          .filter((j) => j.status === "sent")
          .map((j) => j.created)
          .sort()
          .at(-1) || null,
      pending: rows.filter((j) => j.status === "pending").length,
      review: rows.filter((j) => j.status === "review").length,
      failed: rows.filter((j) => j.status === "failed").length,
      receipts: "unavailable" as const,
    };
  };
  const people = await s.all("contacts", ws);
  return {
    fetchedAt: now(),
    worker: {
      lastSeen: heartbeat?.updated || null,
      healthy:
        !!heartbeat && Date.now() - Date.parse(heartbeat.updated) < 120000,
    },
    delivery: deliveryMode(),
    evidence: evidence(),
    channels: (await s.all("channels", ws)).map((r) => {
      const c = r.data as Channel;
      return {
        channelId: c.id,
        enabled: c.enabled !== false,
        identity: {
          state: c.health || "unknown",
          checkedAt: c.checkedAt || null,
        },
        webhook: c.subscription || null,
        messagingPermission: "unverified" as const,
        contacts: people.filter(
          (p) => p.platform === c.platform && p.account_id === c.accountId,
        ).length,
        evidence: evidence(c.id),
      };
    }),
  };
}
export function read<N extends QueryName>(
  s: Store,
  ws: string,
  name: N,
  q: Record<string, string>,
): Promise<QueryResults[N]>;
export async function read(
  s: Store,
  ws: string,
  name: string,
  q: Record<string, string>,
): Promise<
  QueryResults[Exclude<QueryName, "account" | "activeWorkspace" | "identity">]
> {
  if (name === "settings") return settings(s, ws);
  if (name === "sequences")
    return (await s.all("sequences", ws)).map((row) => row.data);
  if (name === "shell")
    return {
      settings: await settings(s, ws),
      channels: await read(s, ws, "channels", {}),
    };
  if (name === "channels")
    return (await s.all("channels", ws)).map((r) => ({
      ...r.data,
      reconnect: reconnectNotice(r.data),
    }));
  if (name === "activity")
    return (
      await s.ctx.db
        .query("jobs")
        .withIndex("by_workspace", (q) => q.eq("workspace", ws))
        .order("desc")
        .take(100)
    ).map(deliveryRow);
  if (name === "stats") {
    const result = {
      sentDm: 0,
      sentReply: 0,
      byAutomation: {} as Record<string, number>,
    };
    for (const r of await s.indexed("jobs", "by_workspace_status", {
      workspace: ws,
      status: "sent",
    }))
      if (r.status === "sent") {
        if (r.data.action === "dm") {
          result.sentDm++;
          result.byAutomation[r.automationId] =
            (result.byAutomation[r.automationId] || 0) + 1;
        } else result.sentReply++;
      }
    return result;
  }
  if (name === "readiness") return readiness(s, ws);
  if (name === "contactCount") return (await s.all("contacts", ws)).length;
  if (name === "dashboard")
    return {
      settings: await settings(s, ws),
      contactCount: await read(s, ws, "contactCount", {}),
      readiness: await readiness(s, ws),
      stats: await read(s, ws, "stats", {}),
      automations: (await s.all("automations", ws))
        .reverse()
        .map((r) => r.data as Automation),
      channels: await read(s, ws, "channels", {}),
      activity: await read(s, ws, "activity", {}),
    };
  if (name === "folders" || name === "tags") {
    const rows = await s.all(name, ws);
    const links = name === "tags" ? await s.all("contact_tags", ws) : [];
    return rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        ...(name === "tags"
          ? { usage: links.filter((l) => l.tag_id === r.id).length }
          : { parentId: ("parentId" in r ? r.parentId : "") || "" }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  if (name === "automations") {
    if (q.id) {
      const a = await s.get("automations", q.id, ws);
      if (!a) fail("Automation not found.", 404);
      if (q.record === "1") return { automation: a.data };
      return {
        automation: a.data,
        metrics: metrics(
          await s.indexed("runs", "by_flow", {
            workspace: ws,
            automation_id: q.id,
          }),
          await s.indexed("jobs", "by_flow", {
            workspace: ws,
            automationId: q.id,
          }),
        ),
        revisions: (
          await s.ctx.db
            .query("revisions")
            .withIndex("by_flow", (range) =>
              range.eq("workspace", ws).eq("automation_id", q.id),
            )
            .order("desc")
            .take(50)
        ).map((r) => ({ id: r.id, data: r.data, created: r.created })),
      };
    }
    const all = (await s.all("automations", ws))
      .reverse()
      .map((r) => r.data as Automation);
    if (q.view !== "library") return all;
    const pageInput = Number(q.page || 1),
      search = (q.search || "").trim(),
      status = q.status || "all",
      platform = q.platform || "all",
      trigger = q.trigger || "all",
      sort = q.sort || "updated",
      direction = q.direction || (sort === "name" ? "asc" : "desc");
    if (
      !Number.isSafeInteger(pageInput) ||
      pageInput < 1 ||
      pageInput > 100000 ||
      search.length > 200 ||
      !["all", "active", "draft", "paused"].includes(status) ||
      !["all", "instagram", "facebook"].includes(platform) ||
      !["all", "enabled", "disabled"].includes(trigger) ||
      !["name", "updated", "sent", "runs"].includes(sort) ||
      !["asc", "desc"].includes(direction)
    )
      fail("Invalid library filters.");
    let rows = all.filter(
      (a) =>
        !!a.deletedAt === (q.trash === "1") &&
        (!q.folder || a.folderId === q.folder) &&
        a.name.toLowerCase().includes(search.toLowerCase()) &&
        (status === "all" || a.status === status) &&
        (platform === "all" || a.platform === platform) &&
        (trigger === "all" ||
          (a.triggerEnabled !== false) === (trigger === "enabled")),
    );
    // Name/date ordering needs metrics only for the visible page. Metric ordering
    // must evaluate all matches and retains the explicit exact-report limit.
    const values: LibraryResult["metrics"] = {};
    const loadMetrics = async (a: Automation) => {
      const m = metrics(
        await s.indexed("runs", "by_flow", {
          workspace: ws,
          automation_id: a.id,
        }),
        await s.indexed("jobs", "by_flow", {
          workspace: ws,
          automationId: a.id,
        }),
      );
      values[a.id] = {
        accepted: m.dmsAccepted,
        runs: m.runs,
        uniqueContacts: m.uniqueContacts,
      };
    };
    if (sort === "sent" || sort === "runs")
      await Promise.all(rows.map(loadMetrics));
    rows.sort((a, b) => {
      const x =
        sort === "name"
          ? a.name.toLowerCase()
          : sort === "updated"
            ? a.updatedAt
            : sort === "sent"
              ? values[a.id].accepted
              : values[a.id].runs;
      const y =
        sort === "name"
          ? b.name.toLowerCase()
          : sort === "updated"
            ? b.updatedAt
            : sort === "sent"
              ? values[b.id].accepted
              : values[b.id].runs;
      return (
        (x < y ? -1 : x > y ? 1 : 0) * (direction === "asc" ? 1 : -1) ||
        a.id.localeCompare(b.id)
      );
    });
    const total = rows.length,
      pages = Math.max(1, Math.ceil(total / 20)),
      page = Math.min(pageInput, pages);
    rows = rows.slice((page - 1) * 20, page * 20);
    if (sort === "name" || sort === "updated")
      await Promise.all(rows.map(loadMetrics));
    return {
      rows,
      metrics: Object.fromEntries(rows.map((a) => [a.id, values[a.id]])),
      total,
      pages,
      page,
    };
  }
  if (name === "contacts") {
    if (q.id) {
      const r = await s.get("contacts", q.id, ws);
      if (!r) fail("Contact not found.", 404);
      return {
        contact: await contact(s, ws, r),
        runs: (
          await s.indexed("runs", "by_contact", {
            workspace: ws,
            contact_id: q.id,
          })
        )
          .reverse()
          .slice(0, 100)
          .map((r) => ({
            id: r.id,
            automationId: r.automation_id,
            revisionId: r.revision_id,
            created: r.created,
            ...(r.outcome ? { outcome: r.outcome } : {}),
            ...(r.reason ? { reason: r.reason } : {}),
            ...(r.triggerType ? { triggerType: r.triggerType } : {}),
          })),
      };
    }
    if (q.browse === "1") {
      const needle = (q.search || "").slice(0, 100).toLowerCase();
      const opts = {
        cursor: q.cursor || null,
        numItems: needle ? 250 : 25,
        maximumRowsRead: 250,
        maximumBytesRead: 1_000_000,
      };
      if (q.tag) {
        const result = await s.ctx.db
          .query("contact_tags")
          .withIndex("by_tag", (range) =>
            range.eq("workspace", ws).eq("tag_id", q.tag),
          )
          .order("desc")
          .paginate(opts);
        const people = await Promise.all(
          result.page.map((link) => s.get("contacts", link.contact_id, ws)),
        );
        const matches = people.filter(
          (r): r is NonNullable<typeof r> =>
            !!r &&
            (!needle ||
              r.name.toLowerCase().includes(needle) ||
              r.author_id.toLowerCase().includes(needle)),
        );
        return {
          items: await Promise.all(matches.map((r) => contact(s, ws, r))),
          cursor: result.continueCursor,
          isDone: result.isDone,
        };
      }
      const result = await s.ctx.db
        .query("contacts")
        .withIndex("by_workspace", (range) => range.eq("workspace", ws))
        .order("desc")
        .paginate(opts);
      const matches = result.page.filter(
        (r) =>
          !needle ||
          r.name.toLowerCase().includes(needle) ||
          r.author_id.toLowerCase().includes(needle),
      );
      return {
        items: await Promise.all(matches.map((r) => contact(s, ws, r))),
        cursor: result.continueCursor,
        isDone: result.isDone,
      };
    }
    const page = Number(q.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
      fail("Invalid page.");
    let rows = (await s.all("contacts", ws)).sort(
      (a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id),
    );
    if (q.export === "1")
      return {
        items: await Promise.all(rows.map((r) => contact(s, ws, r))),
        timezone: (await settings(s, ws)).timezone,
      };
    const needle = (q.search || "").slice(0, 100).toLowerCase();
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(needle) ||
        r.author_id.toLowerCase().includes(needle),
    );
    if (q.tag) {
      const links = await s.indexed("contact_tags", "by_tag", {
        workspace: ws,
        tag_id: q.tag,
      });
      const ids = new Set(links.map((l) => l.contact_id));
      rows = rows.filter((r) => ids.has(r.id));
    }
    return {
      items: await Promise.all(
        rows.slice((page - 1) * 25, page * 25).map((r) => contact(s, ws, r)),
      ),
      total: rows.length,
      page,
    };
  }
  if (name === "templates") {
    const installations = (await s.all("template_installations", ws)).reverse();
    return Promise.all(
      installations.map(async (r) => {
        const a = await s.get("automations", r.automation_id, ws);
        return {
          id: r.id,
          templateId: r.template_id,
          version: r.version,
          automationId: r.automation_id,
          created: r.created,
          name: a?.data.name || null,
          deletedAt: a?.data.deletedAt || null,
        };
      }),
    );
  }
  if (name === "operations") {
    if (q.id) {
      const j = await s.get("jobs", q.id, ws);
      if (!j) fail("Delivery not found.", 404);
      return {
        delivery: deliveryRow(j),
        attempts: (
          await s.indexed("delivery_attempts", "by_job", {
            workspace: ws,
            job_id: q.id,
          })
        ).map((r) => ({
          attempt: r.attempt,
          started: r.started,
          finished: r.finished,
          outcome: r.outcome,
          error: r.error,
          providerId: r.provider_id,
        })),
        reviews: (
          await s.indexed("delivery_reviews", "by_job", {
            workspace: ws,
            job_id: q.id,
          })
        ).map((r) => ({
          actor: r.actor,
          reason: r.reason,
          note: r.note,
          outcome: r.outcome,
          created: r.created,
        })),
      };
    }
    let f: ReturnType<typeof operationQuery>;
    try {
      f = operationQuery(new URLSearchParams(q));
    } catch (e) {
      if (e instanceof OperationError) fail(e.message, e.status);
      throw e;
    }
    if (q.browse === "1") {
      const opts = {
        cursor: q.cursor || null,
        numItems: f.search ? 500 : 50,
        maximumRowsRead: 500,
        maximumBytesRead: 1_000_000,
      };
      const queue = [];
      let queueError: string | undefined;
      try {
        for (const status of ["pending", "processing", "review"]) {
          const jobs = await s.indexed("jobs", "by_workspace_status", {
            workspace: ws,
            status,
          });
          if (jobs.length)
            queue.push({
              status,
              count: jobs.length,
              oldest: jobs[0].created,
              nextDue: Math.min(...jobs.map((j) => j.due)),
            });
        }
      } catch {
        queue.length = 0;
        queueError =
          "Queue totals unavailable: an active outcome exceeds the exact-report limit.";
      }
      // Equality and date bounds run in the index before cursor pagination.
      const historyQuery = f.logs
        ? s.ctx.db.query("audit").withIndex("by_workspace", (range) => {
            const scoped = range.eq("workspace", ws);
            const start = f.from ? scoped.gte("created", f.from) : scoped;
            return f.to ? start.lt("created", f.to) : start;
          })
        : f.status !== "all"
          ? s.ctx.db.query("jobs").withIndex("by_workspace_status", (range) => {
              const scoped = range.eq("workspace", ws).eq("status", f.status);
              const start = f.from ? scoped.gte("created", f.from) : scoped;
              return f.to ? start.lt("created", f.to) : start;
            })
          : f.automation
            ? s.ctx.db.query("jobs").withIndex("by_workspace_flow", (range) => {
                const scoped = range
                  .eq("workspace", ws)
                  .eq("automationId", f.automation);
                const start = f.from ? scoped.gte("created", f.from) : scoped;
                return f.to ? start.lt("created", f.to) : start;
              })
            : s.ctx.db.query("jobs").withIndex("by_workspace", (range) => {
                const scoped = range.eq("workspace", ws);
                const start = f.from ? scoped.gte("created", f.from) : scoped;
                return f.to ? start.lt("created", f.to) : start;
              });
      const result = await historyQuery.order("desc").paginate(opts);
      const rows = (result.page as Row[]).filter((r) => {
        const j = r.data || {};
        return (
          (!f.search ||
            (f.logs
              ? `${r.action} ${r.resource}`
              : `${j.automationName || ""} ${j.username || ""} ${j.comment || ""} ${r.error}`
            )
              .toLowerCase()
              .includes(f.search.toLowerCase())) &&
          (f.logs
            ? !f.action || r.action === f.action
            : (f.platform === "all" || j.platform === f.platform) &&
              (!f.automation || j.automationId === f.automation))
        );
      });
      const heartbeat = await s.get("runtime_state", "delivery-worker");
      return {
        logs: f.logs
          ? rows.map((r) => ({
              id: r.id,
              workspace: r.workspace,
              action: r.action,
              resource: r.resource,
              created: r.created,
            }))
          : [],
        activity: f.logs ? [] : rows.map(deliveryRow),
        cursor: result.continueCursor,
        isDone: result.isDone,
        queue,
        ...(queueError ? { queueError } : {}),
        worker: {
          lastSeen: heartbeat?.updated || null,
          healthy:
            !!heartbeat && Date.now() - Date.parse(heartbeat.updated) < 120000,
        },
        fetchedAt: now(),
      };
    }
    const jobs = await s.all("jobs", ws);
    let rows: Row[] = f.logs ? await s.all("audit", ws) : jobs;
    rows = rows.filter((r) => {
      const j = r.data || {};
      return (
        (!f.from || r.created >= f.from) &&
        (!f.to || r.created < f.to) &&
        (!f.search ||
          (f.logs
            ? `${r.action} ${r.resource}`
            : `${j.automationName || ""} ${j.username || ""} ${j.comment || ""} ${r.error}`
          )
            .toLowerCase()
            .includes(f.search.toLowerCase())) &&
        (f.logs
          ? !f.action || r.action === f.action
          : (f.status === "all" || r.status === f.status) &&
            (f.platform === "all" || j.platform === f.platform) &&
            (!f.automation || j.automationId === f.automation))
      );
    });
    rows.sort(
      (a, b) =>
        b.created.localeCompare(a.created) || b._creationTime - a._creationTime,
    );
    const total = rows.length,
      pages = Math.max(1, Math.ceil(total / 50)),
      page = Math.min(f.page, pages);
    rows = rows.slice((page - 1) * 50, page * 50);
    const queue = Array.from(new Set(jobs.map((j) => j.status))).map(
      (status) => {
        const set = jobs.filter((j) => j.status === status);
        return {
          status,
          count: set.length,
          oldest: set.map((j) => j.created).sort()[0],
          nextDue: Math.min(...set.map((j) => j.due)),
        };
      },
    );
    const heartbeat = await s.get("runtime_state", "delivery-worker");
    return {
      logs: f.logs
        ? rows.map((r) => ({
            id: r.id,
            workspace: r.workspace,
            action: r.action,
            resource: r.resource,
            created: r.created,
          }))
        : [],
      activity: f.logs ? [] : rows.map(deliveryRow),
      page,
      pages,
      total,
      queue,
      worker: {
        lastSeen: heartbeat?.updated || null,
        healthy:
          !!heartbeat && Date.now() - Date.parse(heartbeat.updated) < 120000,
      },
      fetchedAt: now(),
    };
  }
  fail("Unknown query.", 404);
}
