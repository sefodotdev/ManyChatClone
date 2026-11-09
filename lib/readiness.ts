import { db, channels } from "./db";

// Evidence comes only from retained jobs and checks. No provider calls or sends.
export function workspaceReadiness(workspace: string) {
  const now = new Date().toISOString();
  const evidence = (channelId?: string) => {
    const scope = channelId ? " AND json_extract(data,'$.channelId')=?" : "";
    const args = channelId ? [workspace, channelId] : [workspace];
    const outcomes = db
      .prepare(
        `SELECT status,COUNT(*) AS count,MAX(created) AS lastJobCreated FROM jobs WHERE workspace=?${scope} GROUP BY status`,
      )
      .all(...args) as {
      status: string;
      count: number;
      lastJobCreated: string;
    }[];
    const accepted = outcomes.find((r) => r.status === "sent");
    const latestAcceptance = db
      .prepare(
        `SELECT MAX(finished) AS time FROM delivery_attempts WHERE workspace=? AND outcome='sent' AND job_id IN (SELECT id FROM jobs WHERE workspace=?${scope})`,
      )
      .get(workspace, ...args) as { time: string | null };
    const latestReview = db
      .prepare(
        `SELECT MAX(created) AS time FROM delivery_reviews WHERE workspace=? AND outcome='sent' AND job_id IN (SELECT id FROM jobs WHERE workspace=?${scope})`,
      )
      .get(workspace, ...args) as { time: string | null };
    return {
      accepted: accepted?.count || 0,
      lastAcceptedAt:
        [latestAcceptance.time, latestReview.time]
          .filter((s): s is string => !!s)
          .sort()
          .at(-1) || null,
      lastAcceptedJobCreatedAt: accepted?.lastJobCreated || null,
      pending: outcomes.find((r) => r.status === "pending")?.count || 0,
      review: outcomes.find((r) => r.status === "review")?.count || 0,
      failed: outcomes.find((r) => r.status === "failed")?.count || 0,
      receipts: "unavailable" as const,
    };
  };
  const heartbeat = db
    .prepare("SELECT updated FROM runtime_state WHERE id='delivery-worker'")
    .get() as { updated: string } | undefined;
  return {
    fetchedAt: now,
    worker: {
      lastSeen: heartbeat?.updated || null,
      healthy:
        !!heartbeat && Date.now() - Date.parse(heartbeat.updated) < 120000,
    },
    evidence: evidence(),
    channels: channels(workspace).map((c) => ({
      channelId: c.id,
      enabled: c.enabled !== false,
      identity: {
        state: c.health || "unknown",
        checkedAt: c.checkedAt || null,
      },
      webhook: c.subscription || null,
      messagingPermission: "unverified" as const,
      contacts: (
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM contacts WHERE workspace=? AND platform=? AND account_id=?",
          )
          .get(workspace, c.platform, c.accountId) as { n: number }
      ).n,
      evidence: evidence(c.id),
    })),
  };
}
export type WorkspaceReadiness = ReturnType<typeof workspaceReadiness>;
