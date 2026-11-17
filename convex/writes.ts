import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import { currentDocument } from "../lib/automation-document";
import { contactEvents } from "./contact_events";
import { cancelPending, pauseChannelFlows } from "./stop_controls";
import type { MutationName, MutationResults } from "../lib/backend-contracts";
import { Store, fail, now, uuid } from "./store";
import {
  save,
  assertDraftVersion,
  cancelFlow,
  workspaceAutomationInput,
} from "./automations";
import { templates, recipeDraft } from "../lib/templates";
import { automationSchema } from "../lib/automation";
import type { Automation } from "../lib/types";
import {
  sequenceSchema,
  editableSystemFields,
  customFieldKey,
} from "../lib/triggers";
import { nameVariables } from "../lib/message-variables";
import { subscribeSequence } from "./sequence_runtime";

export async function write(
  s: Store,
  ws: string,
  name: string,
  method: string,
  body: any,
  q: Record<string, string>,
  actor: string,
): Promise<MutationResults[Exclude<MutationName, "workspaces">]> {
  if (name === "automations") {
    if (method === "POST") return save(s, ws, body);
    const row = await s.get(
      "automations",
      String(method === "DELETE" ? q.id || "" : body.id || ""),
      ws,
    );
    if (!row) fail("Automation not found.", 404);
    const old = row.data as Automation;
    if (method === "DELETE") {
      if (q.permanent === "true") {
        if (!old.deletedAt) fail("Move this automation to Trash first.", 409);
        await s.remove(row);
        for (const r of await s.indexed("revisions", "by_flow", {
          workspace: ws,
          automation_id: old.id,
        }))
          await s.remove(r);
      } else
        await s.patch(row, {
          data: {
            ...old,
            status: "paused",
            deletedAt: now(),
            updatedAt: now(),
          },
        });
      await cancelFlow(s, ws, old.id, "Automation removed.");
      await s.audit(
        ws,
        q.permanent === "true" ? "automation.delete" : "automation.trash",
        old.id,
      );
      return { ok: true };
    }
    if (
      method !== "PATCH" ||
      !["rename", "move", "duplicate"].includes(body.action)
    )
      fail("Choose an automation and a valid library action.");
    if (old.deletedAt) fail("Restore the automation before editing it.", 409);
    if (body.action !== "duplicate")
      assertDraftVersion(old, body.expectedVersion ?? body.draftVersion);
    let result = {
      ...old,
      updatedAt: now(),
      draftVersion: (old.draftVersion || 0) + 1,
    };
    if (body.action === "rename") {
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.trim().length > 100
      )
        fail("Use a name of 1–100 characters.");
      result.name = body.name.trim();
    } else if (body.action === "move") {
      if (
        typeof body.folderId !== "string" ||
        (body.folderId && !(await s.get("folders", body.folderId, ws)))
      )
        fail("Choose a folder in this workspace.");
      result.folderId = body.folderId;
    } else
      result = {
        ...old,
        id: uuid(),
        draftVersion: 1,
        name: `${old.name.slice(0, 90)} (copy)`,
        status: "draft",
        published: undefined,
        publishedAt: undefined,
        publishedRevisionId: undefined,
        createdAt: now(),
        updatedAt: now(),
      };
    await s.put("automations", { id: result.id, workspace: ws, data: result });
    await s.audit(ws, `automation.${body.action}`, result.id);
    return result;
  }
  if (name === "folders" || name === "tags") {
    if (method === "DELETE") {
      const id = q.id || "";
      if (name === "folders") {
        const folder = await s.get("folders", id, ws);
        if (!folder) fail("Folder not found.", 404);
        const parentId = folder.parentId || "";
        for (const r of await s.all("automations", ws))
          if (r.data.folderId === id)
            await s.patch(r, {
              data: {
                ...r.data,
                folderId: parentId,
                draftVersion: (r.data.draftVersion || 0) + 1,
              },
            });
        for (const child of await s.all("folders", ws))
          if (child.parentId === id) await s.patch(child, { parentId });
      }
      if (name === "tags")
        for (const r of await s.indexed("contact_tags", "by_tag", {
          workspace: ws,
          tag_id: id,
        }))
          await contactEvents(s).removeTag(r);
      await s.remove(await s.get(name, id, ws));
      await s.audit(
        ws,
        name === "folders" ? "folder.delete" : "tag.delete",
        id,
      );
      return { ok: true };
    }
    const value = typeof body.name === "string" ? body.name.trim() : "";
    if (!value || value.length > (name === "folders" ? 100 : 60))
      fail(
        `Use a ${name === "folders" ? "folder" : "tag"} name between 1 and ${name === "folders" ? 100 : 60} characters.`,
      );
    if (
      name === "folders" &&
      body.id &&
      !(await s.get(name, String(body.id), ws))
    )
      fail("Folder not found.", 404);
    const id = name === "folders" && body.id ? String(body.id) : uuid();
    const existing = name === "folders" ? await s.get(name, id, ws) : null;
    const parentId =
      name === "folders"
        ? existing
          ? existing.parentId || ""
          : body.parentId || ""
        : "";
    if (
      name === "folders" &&
      (typeof parentId !== "string" ||
        (parentId && !(await s.get("folders", parentId, ws))))
    )
      fail("Parent folder not found.", 404);
    if (
      (await s.all(name, ws)).some(
        (r) =>
          r.name === value &&
          r.id !== id &&
          (name !== "folders" ||
            (("parentId" in r ? r.parentId : "") || "") === parentId),
      )
    )
      fail(
        `A ${name === "folders" ? "folder" : "tag"} with this name already exists.`,
        409,
      );
    const result = {
      id,
      name: value,
      ...(name === "folders" ? { parentId } : {}),
    };
    await s.put(name, { ...result, workspace: ws });
    await s.audit(ws, name === "folders" ? "folder.save" : "tag.create", id);
    return result;
  }
  if (name === "contacts") {
    if (["set_field", "sequence"].includes(body.action)) {
      const person =
        typeof body.id === "string"
          ? await s.get("contacts", body.id, ws)
          : null;
      if (!person) fail("Contact not found.", 404);
      if (body.action === "sequence") {
        if (
          typeof body.sequenceId !== "string" ||
          typeof body.remove !== "boolean"
        )
          fail("Choose a sequence and subscription action.");
        await subscribeSequence(s, ws, person.id, body.sequenceId, body.remove);
        await s.audit(
          ws,
          body.remove
            ? "contact.sequence.unsubscribe"
            : "contact.sequence.subscribe",
          person.id,
        );
      } else {
        if (
          typeof body.field !== "string" ||
          typeof body.value !== "string" ||
          body.value.length > 1000
        )
          fail("Provide a field and a value of at most 1,000 characters.");
        if (body.kind === "custom") {
          if (!customFieldKey.test(body.field))
            fail(
              "Use a lowercase custom field key of 1–60 letters, numbers or underscores.",
            );
          const fields = { ...person.custom_fields, [body.field]: body.value };
          if (Object.keys(fields).length > 100)
            fail("A contact can have up to 100 custom fields.");
          await contactEvents(s).change(person, {
            custom_fields: fields,
            updated: now(),
          });
        } else {
          if (
            body.kind !== "system" ||
            !editableSystemFields.includes(body.field)
          )
            fail("This system field cannot be changed manually.");
          if (body.field === "timezone" && body.value) {
            try {
              new Intl.DateTimeFormat("en", { timeZone: body.value }).format();
            } catch {
              fail("Choose a valid IANA timezone.");
            }
          }
          if (
            body.field === "email" &&
            body.value &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(body.value)
          )
            fail("Enter a valid email address.");
          const fields = {
            ...person.fields,
            [body.field]: body.value,
            ...(body.field === "full_name" ? nameVariables(body.value) : {}),
          };
          await contactEvents(s).change(person, {
            fields,
            ...(body.field === "full_name" ? { name: body.value } : {}),
            updated: now(),
          });
        }
        await s.audit(ws, "contact.field", person.id);
      }
      return { ok: true };
    }
    if (typeof body.id !== "string" || typeof body.tagId !== "string")
      fail("Provide contact and tag IDs.");
    if (!(await s.get("contacts", body.id, ws)))
      fail("Contact not found.", 404);
    if (!(await s.get("tags", body.tagId, ws))) fail("Tag not found.", 404);
    if (typeof body.remove !== "boolean")
      fail("Specify whether to remove the tag.");
    const id = JSON.stringify([ws, body.id, body.tagId]);
    if (body.remove)
      await contactEvents(s).removeTag(await s.get("contact_tags", id, ws));
    else
      await contactEvents(s).applyTag({
        id,
        workspace: ws,
        contact_id: body.id,
        tag_id: body.tagId,
      });
    await s.audit(ws, body.remove ? "contact.untag" : "contact.tag", body.id);
    return { ok: true };
  }
  if (name === "sequences") {
    if (method === "DELETE") {
      const sequence = await s.get("sequences", q.id || "", ws);
      if (!sequence) fail("Sequence not found.", 404);
      for (const member of await s.indexed(
        "sequence_memberships",
        "by_sequence",
        { workspace: ws, sequence_id: sequence.id },
      ))
        await contactEvents(s).unsubscribe(member);
      await s.remove(sequence);
      await s.audit(ws, "sequence.delete", sequence.id);
      return { ok: true };
    }
    const parsed = sequenceSchema.safeParse(body);
    if (!parsed.success)
      fail(parsed.error.issues.map((issue) => issue.message).join(" "));
    const value = parsed.data;
    if (value.id && !(await s.get("sequences", value.id, ws)))
      fail("Sequence not found.", 404);
    for (const step of value.steps) {
      const flow = await s.get("automations", step.automationId, ws);
      if (!flow || flow.data.deletedAt || flow.data.status !== "active")
        fail(
          "Choose live automations in this workspace for every sequence step.",
        );
    }
    const sequence = { ...value, id: value.id || uuid() };
    await s.put("sequences", {
      id: sequence.id,
      workspace: ws,
      data: sequence,
    });
    await s.audit(ws, "sequence.save", sequence.id);
    return sequence;
  }
  if (name === "settings") {
    if (
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.trim().length > 100 ||
      typeof body.timezone !== "string" ||
      typeof body.collapsedNav !== "boolean"
    )
      fail(
        "Provide a workspace name, valid timezone and navigation preference.",
      );
    // IANA validation also runs in the Next.js boundary; Intl is supported here.
    try {
      new Intl.DateTimeFormat("en", { timeZone: body.timezone }).format();
    } catch {
      fail("Select a valid IANA timezone.");
    }
    const data = {
      name: body.name.trim(),
      timezone: body.timezone,
      collapsedNav: body.collapsedNav,
    };
    await s.put("workspace_settings", { id: ws, workspace: ws, data });
    await s.patch((await s.get("workspaces", ws))!, { name: data.name });
    await s.audit(ws, "workspace.settings", ws);
    return data;
  }
  if (name === "channels") {
    const id = String(method === "DELETE" ? q.id || "" : body.id || ""),
      r = await s.get("channels", id, ws);
    if (!r) fail("Account not found.", 404);
    if (method !== "DELETE" && !["enable", "disable"].includes(body.action))
      fail("Unknown channel action.");
    if (method === "DELETE" || body.action === "disable") {
      await cancelPending(s, {
        workspace: ws,
        channelId: id,
        error:
          method === "DELETE" ? "Account disconnected." : "Channel disabled.",
      });
      const fence = await s.get(
        "stop_fences",
        JSON.stringify([ws, "channel", id]),
        ws,
      );
      await pauseChannelFlows(s, {
        workspace: ws,
        channelId: id,
        cutoff: fence!.cutoff,
        cursor: null,
      });
    }
    const data = { ...r.data, enabled: body.action === "enable" };
    if (method === "DELETE") {
      const workspace = await s.get("workspaces", ws);
      if (!workspace?.channel_id && (await s.all("channels", ws)).length === 1)
        await s.patch(workspace!, { channel_id: id });
      await s.remove(r);
    } else await s.patch(r, { data });
    await s.audit(
      ws,
      method === "DELETE" ? "channel.remove" : `channel.${body.action}`,
      id,
    );
    return method === "DELETE" ? { ok: true } : data;
  }
  if (name === "templates") {
    body = await workspaceAutomationInput(s, ws, body);
    const template = templates.find((t) => t.id === body.templateId);
    if (!template) fail("Choose a supported template.");
    if (!["instagram", "facebook"].includes(body.platform))
      fail("Choose a supported channel.");
    if (
      typeof body.link !== "string" ||
      (template.requiresLink && !body.link.trim())
    )
      fail("Provide the destination URL.");
    if (typeof body.keyword !== "string" || body.keyword.length > 60)
      fail("Use a keyword of at most 60 characters.");
    const parsed = automationSchema.safeParse({
      ...recipeDraft(template.id),
      name: body.name,
      platform: body.platform,
      channelId: body.channelId || "",
      keywords: template.keyword ? [body.keyword.trim()] : [],
      link: body.link.trim(),
    });
    if (!parsed.success)
      fail(
        parsed.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("\n"),
      );
    const c = parsed.data.channelId
      ? await s.get("channels", parsed.data.channelId, ws)
      : null;
    if (parsed.data.channelId && c?.data.platform !== parsed.data.platform)
      fail("Choose an account in this workspace.");
    const flow = currentDocument({
        ...parsed.data,
        draftVersion: 1,
        id: uuid(),
        status: "draft" as const,
        createdAt: now(),
        updatedAt: now(),
      }),
      installationId = uuid();
    await s.insert("automations", { id: flow.id, workspace: ws, data: flow });
    await s.insert("template_installations", {
      id: installationId,
      workspace: ws,
      template_id: template.id,
      version: template.version,
      automation_id: flow.id,
      created: now(),
    });
    await s.audit(ws, "template.install", installationId);
    return { automation: flow, installationId };
  }
  if (name === "operations") {
    if (body.action === "cancel") {
      if (
        !Array.isArray(body.ids) ||
        !body.ids.length ||
        body.ids.length > 100 ||
        body.ids.some(
          (id: unknown) => typeof id !== "string" || !id || id.length > 500,
        )
      )
        fail("Select 1–100 pending deliveries.");
      const ids = [...new Set<string>(body.ids)];
      for (const id of ids) {
        const r = await s.get("jobs", id, ws);
        if (!r || r.status !== "pending")
          fail(
            "A selected delivery is unavailable or no longer pending. Refresh before cancelling.",
            409,
          );
        await s.patch(r, {
          status: "cancelled",
          error: "Pending delivery cancelled by an operator.",
        });
        await (s.ctx as MutationCtx).scheduler.runAfter(
          0,
          internal.job_dependencies.resolve,
          { workspace: ws, parent: id },
        );
        await s.audit(ws, "delivery.cancel", `${id} (${actor})`);
      }
      return { cancelled: ids.length };
    }
    if (
      !["sent", "cancelled"].includes(body.outcome) ||
      typeof body.note !== "string" ||
      !body.note.trim() ||
      body.note.length > 500
    )
      fail(
        "Choose a verified outcome and provide evidence (1–500 characters). Exclude credentials.",
      );
    const r = await s.get("jobs", String(body.id || ""), ws);
    if (!r || r.status !== "review")
      fail("Review item not found or already resolved.", 409);
    await s.insert("delivery_reviews", {
      id: uuid(),
      workspace: ws,
      job_id: r.id,
      actor,
      reason: r.error,
      note: body.note.trim(),
      outcome: body.outcome,
      created: now(),
    });
    await s.patch(r, { status: body.outcome });
    await (s.ctx as MutationCtx).scheduler.runAfter(
      0,
      internal.job_dependencies.resolve,
      { workspace: ws, parent: r.id },
    );
    await s.audit(ws, `delivery.review.${body.outcome}`, r.id);
    return { ok: true };
  }
  if (name === "contacts.export") {
    await s.audit(ws, "contacts.export", String(body.count));
    return { ok: true };
  }
  fail("Unknown mutation.", 404);
}
