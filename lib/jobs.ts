import { randomInt } from "node:crypto";
import { recordContact } from "./contacts";
import {
  db,
  allAutomations,
  allChannels,
  automations,
  liveAutomation,
} from "./db";
import type { Channel } from "./types";
import { deliveryRequest } from "./capabilities";
import { decrypt } from "./security";
import { graph, MetaError } from "./meta";
import { type CommentEvent } from "./automation";
import { evaluateCommentFlow } from "./flow";
export type Job = {
  revisionId?: string;
  nodeId?: string;
  automationId: string;
  automationName: string;
  channelId: string;
  accountId: string;
  platform: "instagram" | "facebook";
  commentId: string;
  comment: string;
  username: string;
  action: "reply" | "dm";
  text: string;
  eventTime: number;
};
export function enqueue(events: CommentEvent[]) {
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const e of events) {
      if (Date.now() - e.timestamp > 7 * 86400000) continue;
      // A verified inbound account maps to exactly one workspace. Do not scan
      // other tenants' rules or credentials while ingesting a webhook.
      const account = db
        .prepare("SELECT data,workspace FROM channels WHERE id=?")
        .get(`${e.platform}:${e.accountId}`) as
        { data: string; workspace: string } | undefined;
      const c = account
        ? {
            ...(JSON.parse(account.data) as Channel),
            workspaceId: account.workspace,
          }
        : undefined;
      if (
        !c ||
        c.enabled === false ||
        e.authorId === c.accountId ||
        e.authorId === c.pageId
      )
        continue;
      const eventKey = `${e.platform}:${e.accountId}:${e.id}`;
      if (
        !db
          .prepare("INSERT OR IGNORE INTO events(id,created) VALUES(?,?)")
          .run(eventKey, Date.now()).changes
      )
        continue;
      // One automation per comment avoids sending multiple initial private replies.
      const a = automations(c.workspaceId)
        .map(liveAutomation)
        .find(
          (a) =>
            a.channelId === c.id && evaluateCommentFlow(a, e).reason === null,
        );
      if (!a) continue;
      const contactId = recordContact(c.workspaceId, e);
      const revisionId = a.publishedRevisionId || `legacy:${a.id}`;
      db.prepare(
        "INSERT OR IGNORE INTO runs(id,workspace,automation_id,revision_id,contact_id,created) VALUES(?,?,?,?,?,?)",
      ).run(
        eventKey,
        c.workspaceId,
        a.id,
        revisionId,
        contactId,
        new Date().toISOString(),
      );
      const evaluated = evaluateCommentFlow(a, e, randomInt);
      for (const { action, text, nodeId } of evaluated.messages) {
        const j: Job = {
          revisionId,
          automationId: a.id,
          automationName: a.name,
          channelId: c.id,
          accountId: c.accountId,
          platform: c.platform,
          commentId: e.id,
          comment: e.text,
          username: e.username,
          action,
          text,
          nodeId,
          eventTime: e.timestamp,
        };
        db.prepare(
          "INSERT OR IGNORE INTO jobs(id,data,due,created,workspace) VALUES(?,?,?,?,?)",
        ).run(
          `${eventKey}:${action}`,
          JSON.stringify(j),
          Date.now(),
          new Date().toISOString(),
          c.workspaceId,
        );
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export async function processJobs(send: typeof graph = graph) {
  // A lease lets a worker restart after a crash. Interrupted sends are held for review,
  // because Meta does not offer idempotency keys for these sends.
  db.prepare(
    "UPDATE jobs SET status='review', error='Delivery was interrupted. Check Meta before sending again.' WHERE status='processing' AND due<?",
  ).run(Date.now() - 120000);
  for (let i = 0; i < 20; i++) {
    const row = db
      .prepare(
        "UPDATE jobs SET status='processing', attempts=attempts+1, due=? WHERE id=(SELECT id FROM jobs WHERE status='pending' AND due<=? ORDER BY due LIMIT 1) RETURNING id,data,attempts,workspace",
      )
      .get(Date.now(), Date.now()) as
      | { id: string; data: string; attempts: number; workspace: string }
      | undefined;
    if (!row) break;
    const j: Job = JSON.parse(row.data);
    try {
      const a = allAutomations().find(
          (a) => a.id === j.automationId && a.workspaceId === row.workspace,
        ),
        c = allChannels().find(
          (c) => c.id === j.channelId && c.workspaceId === row.workspace,
        );
      if (
        !a ||
        a.status !== "active" ||
        a.deletedAt ||
        a.triggerEnabled === false ||
        !c ||
        c.enabled === false
      ) {
        db.prepare(
          "UPDATE jobs SET status='cancelled',error='Automation paused, deleted, or channel disconnected.' WHERE id=?",
        ).run(row.id);
        continue;
      }
      if (Date.now() - j.eventTime > 7 * 86400000)
        throw new Error("The seven-day private reply window has expired.");
      const secret = db
        .prepare("SELECT token FROM channels WHERE id=? AND workspace=?")
        .get(c.id, row.workspace) as { token: string };
      const token = decrypt(secret.token);
      const request = deliveryRequest(j);
      await send(request.path, token, "POST", request.body);
      db.prepare("UPDATE jobs SET status='sent',error='' WHERE id=?").run(
        row.id,
      );
    } catch (error) {
      const retry =
        error instanceof MetaError &&
        !error.uncertain &&
        error.retryable &&
        row.attempts < 5;
      const review = error instanceof MetaError && error.uncertain;
      db.prepare("UPDATE jobs SET status=?,error=?,due=? WHERE id=?").run(
        retry ? "pending" : review ? "review" : "failed",
        error instanceof Error ? error.message : "Delivery failed.",
        Date.now() + Math.pow(2, row.attempts) * 15000,
        row.id,
      );
    }
  }
}
