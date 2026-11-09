import { randomUUID } from "node:crypto";
import { db, saveAutomation, channels, audit } from "./db";
import { automationSchema } from "./automation";
import { templates, recipeDraft } from "./templates";
import { OperationError } from "./operations";
import type { Automation } from "./types";
export function installTemplate(
  workspace: string,
  input: Record<string, unknown>,
) {
  const template = templates.find((t) => t.id === input.templateId);
  if (!template) throw new OperationError("Choose a supported template.");
  if (!["instagram", "facebook"].includes(String(input.platform)))
    throw new OperationError("Choose a supported channel.");
  if (
    typeof input.link !== "string" ||
    (template.requiresLink && !input.link.trim())
  )
    throw new OperationError("Provide the destination URL.");
  if (typeof input.keyword !== "string" || input.keyword.length > 60)
    throw new OperationError("Use a keyword of at most 60 characters.");
  const parsed = automationSchema.safeParse({
    ...recipeDraft(template.id),
    name: input.name,
    platform: input.platform,
    channelId: input.channelId || "",
    keywords: template.keyword ? [input.keyword.trim()] : [],
    link: input.link.trim(),
  });
  if (!parsed.success)
    throw new OperationError(
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("\n"),
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    if (
      parsed.data.channelId &&
      !channels(workspace).some(
        (c) =>
          c.id === parsed.data.channelId && c.platform === parsed.data.platform,
      )
    )
      throw new OperationError("Choose an account in this workspace.");
    const created = new Date().toISOString(),
      installationId = randomUUID();
    const flow: Automation = {
      ...parsed.data,
      id: randomUUID(),
      status: "draft",
      createdAt: created,
      updatedAt: created,
    };
    saveAutomation(flow, workspace);
    db.prepare("INSERT INTO template_installations VALUES(?,?,?,?,?,?)").run(
      installationId,
      workspace,
      template.id,
      template.version,
      flow.id,
      created,
    );
    audit(workspace, "template.install", installationId);
    db.exec("COMMIT");
    return { automation: flow, installationId };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function installedTemplates(workspace: string) {
  return db
    .prepare(
      "SELECT i.id,i.template_id AS templateId,i.version,i.automation_id AS automationId,i.created,json_extract(a.data,'$.name') AS name,json_extract(a.data,'$.deletedAt') AS deletedAt FROM template_installations i LEFT JOIN automations a ON a.id=i.automation_id AND a.workspace=i.workspace WHERE i.workspace=? ORDER BY i.created DESC,i.id",
    )
    .all(workspace);
}
