import "server-only";
import { runOperation } from "./operation-server";
import { automationSchema } from "./automation";
import type { Input } from "./operations";
import { ConvexError } from "convex/values";
function invalidAction(message: string): never {
  throw new ConvexError({ message, status: 400 });
}
const pick = (value: Record<string, any>, names: string[]) =>
  Object.fromEntries(
    names
      .filter((key) => value[key] !== undefined)
      .map((key) => [key, value[key]]),
  );
// Compatibility adapter for existing REST routes. Each branch invokes a concrete
// typed operation. This adapter is server-only and never a Convex public contract.
export async function legacyOperation(
  name: string,
  kind: string,
  body: unknown,
  q: Record<string, string>,
) {
  const b = body as Record<string, any>;
  if (kind === "query") {
    switch (name) {
      case "activeWorkspace":
        return runOperation("currentWorkspace", {});
      case "identity":
        return runOperation("identity", {});
      case "account":
        return runOperation("account", {});
      case "automations":
        if (q.id)
          return q.record === "1"
            ? runOperation("automationRecord", { id: q.id })
            : runOperation("automationDetail", { id: q.id });
        return q.view === "library"
          ? runOperation(
              "automationLibrary",
              pick(q, [
                "search",
                "page",
                "status",
                "platform",
                "trigger",
                "sort",
                "direction",
                "trash",
                "folder",
              ]),
            )
          : runOperation("listAutomations", {});
      case "templates":
        return runOperation("installedTemplates", {});
      case "contacts": {
        if (q.id) return runOperation("contactDetail", { id: q.id });
        if (q.export === "1") {
          const items = [];
          let cursor: string | undefined;
          for (;;) {
            const page = await runOperation("contacts", {
              ...(cursor ? { cursor } : {}),
            });
            items.push(...page.items);
            if (page.isDone) break;
            cursor = page.cursor;
          }
          return {
            items,
            timezone: (await runOperation("settings", {})).timezone,
          };
        }
        return runOperation("contacts", pick(q, ["search", "tag", "cursor"]));
      }
      case "operations":
        return q.id
          ? runOperation("deliveryDetail", { id: q.id })
          : runOperation(
              "operations",
              pick({ ...q, ...(q.view === "logs" ? { logs: "1" } : {}) }, [
                "status",
                "platform",
                "automation",
                "search",
                "from",
                "to",
                "action",
                "logs",
                "cursor",
              ]),
            );
      case "contactCount":
        return (await runOperation("contactCount", {})).total;
      case "shell":
      case "settings":
      case "channels":
      case "stats":
      case "readiness":
      case "dashboard":
      case "activity":
      case "tags":
      case "folders":
      case "sequences":
        return runOperation(name, {});
    }
  }
  if (kind === "mutation") {
    switch (name) {
      case "workspaces":
        if (!["switch", "create"].includes(b.action))
          invalidAction("Invalid workspace action.");
        return b.action === "switch"
          ? runOperation("switchWorkspace", { id: b.id })
          : runOperation("createWorkspace", { name: b.name });
      case "automations": {
        if (q.method === "DELETE")
          return runOperation("deleteAutomation", {
            id: q.id,
            permanent: q.permanent === "true",
          });
        if (q.method === "PATCH") {
          if (!["rename", "move", "duplicate"].includes(b.action))
            invalidAction("Unknown automation action.");
          if (b.action === "duplicate")
            return runOperation("duplicateAutomation", { id: b.id });
          const expectedVersion = b.expectedVersion ?? b.draftVersion;
          return b.action === "rename"
            ? runOperation("renameAutomation", {
                id: b.id,
                name: b.name,
                expectedVersion,
              })
            : runOperation("moveAutomation", {
                id: b.id,
                folderId: b.folderId,
                expectedVersion,
              });
        }
        const expectedVersion = b.expectedVersion ?? b.draftVersion ?? 0;
        if (
          b.intent &&
          ![
            "save",
            "publish",
            "pause",
            "resume",
            "restore",
            "trigger",
            "revision",
          ].includes(b.intent)
        )
          invalidAction("Unknown automation action.");
        if (["pause", "resume", "restore"].includes(b.intent))
          return runOperation("setAutomationState", {
            id: b.id,
            state: b.intent,
          });
        if (b.intent === "trigger")
          return runOperation("setTrigger", {
            id: b.id,
            enabled: b.triggerEnabled,
          });
        if (b.intent === "revision")
          return runOperation("restoreRevision", {
            id: b.id,
            revisionId: b.revisionId,
            expectedVersion,
          });
        const document = automationSchema.parse(b);
        return b.intent === "publish" || (!b.intent && b.status === "active")
          ? runOperation("publishDraft", { document, expectedVersion })
          : runOperation("saveDraft", { document, expectedVersion });
      }
      case "settings":
        return runOperation("saveSettings", b as Input<"saveSettings">);
      case "channels":
        if (q.method !== "DELETE" && !["enable", "disable"].includes(b.action))
          invalidAction("Unknown channel action.");
        return q.method === "DELETE"
          ? runOperation("disconnectChannel", { id: q.id })
          : runOperation("setChannelEnabled", {
              id: b.id,
              enabled: b.action === "enable",
            });
      case "contacts":
        if (
          b.action !== undefined &&
          !["set_field", "sequence"].includes(b.action)
        )
          invalidAction("Unknown contact action.");
        if (b.action === "set_field")
          return runOperation(
            "setContactField",
            pick(b, [
              "id",
              "kind",
              "field",
              "value",
            ]) as Input<"setContactField">,
          );
        if (b.action === "sequence")
          return runOperation(
            "setContactSequence",
            pick(b, [
              "id",
              "sequenceId",
              "remove",
            ]) as Input<"setContactSequence">,
          );
        return runOperation(
          "setContactTag",
          pick(b, ["id", "tagId", "remove"]) as Input<"setContactTag">,
        );
      case "folders":
        return q.method === "DELETE"
          ? runOperation("deleteFolder", { id: q.id })
          : runOperation("saveFolder", b as Input<"saveFolder">);
      case "tags":
        return q.method === "DELETE"
          ? runOperation("deleteTag", { id: q.id })
          : runOperation("createTag", { name: b.name });
      case "sequences":
        return q.method === "DELETE"
          ? runOperation("deleteSequence", { id: q.id })
          : runOperation("saveSequence", {
              sequence: b as Input<"saveSequence">["sequence"],
            });
      case "templates":
        return runOperation("installTemplate", b as Input<"installTemplate">);
      case "operations":
        if (b.action !== undefined && !["cancel", "resolve"].includes(b.action))
          invalidAction("Unknown delivery action.");
        return b.action === "cancel"
          ? runOperation("cancelDelivery", { ids: b.ids })
          : runOperation("resolveDelivery", {
              id: b.id,
              outcome: b.outcome,
              note: b.note,
            });
      case "contacts.export":
        return runOperation("recordExport", { count: b.count });
    }
  }
  const actionNames = {
    "channels.media": "media",
    "channels.check": "checkChannel",
    "account.connect": "connectAccount",
    "account.oauth.start": "startAccountOAuth",
    "account.oauth.exchange": "exchangeAccountOAuth",
    "oauth.start": "startOAuth",
    "oauth.exchange": "exchangeOAuth",
    "oauth.pages": "oauthPages",
    "oauth.select": "selectOAuthPage",
    "workspaces.claim": "claimWorkspace",
    "session.login": "login",
    "session.logout": "logout",
    webhook: "webhook",
  } as const;
  if (name in actionNames) {
    const operation = actionNames[name as keyof typeof actionNames];
    const input = { ...b };
    if (operation === "login") input.workspace ??= "owner";
    delete input.action;
    if (operation === "startOAuth") delete input.method;
    return runOperation(operation, input as Input<typeof operation>);
  }
  throw new Error(`Unsupported backend operation: ${name}`);
}
