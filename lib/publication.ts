import { automationSchema } from "./automation";
import { commentGraphIssue } from "./comment-graph";
import type { Automation, Channel } from "./types";
import { triggerIssue } from "./triggers";
export type PublicationIssue = {
  message: string;
  step: number;
  field?: string;
};
export function publicationIssues(
  a: Partial<Automation>,
  channels: Channel[],
): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  const parsed = automationSchema.safeParse(a);
  if (!parsed.success)
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] || "");
      issues.push({
        message: issue.message,
        step: ["dm", "link", "firstNameFallback", "messageNodes"].includes(key)
          ? 2
          : ["publicReply", "replyVariants"].includes(key)
            ? 1
            : 0,
      });
    }
  const graph = commentGraphIssue(a);
  if (graph) issues.push({ message: graph, step: 0 });
  const entry = triggerIssue(a, Date.now());
  if (entry && entry !== graph) issues.push({ message: entry, step: 0 });
  const channel = channels.find(
    (c) => c.id === a.channelId && c.platform === a.platform,
  );
  if (!channel)
    issues.push({
      message: "Reconnect this workspace's account before publishing.",
      step: 0,
    });
  else if (channel.enabled === false)
    issues.push({
      message:
        "This workspace's account is disabled. Enable it in Settings → Account first.",
      step: 0,
    });
  else if (channel.health === "error")
    issues.push({
      message:
        channel.healthMessage || "Reconnect the channel before publication.",
      step: 0,
    });
  return issues;
}
