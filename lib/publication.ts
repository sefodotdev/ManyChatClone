import { automationSchema } from "./automation";
import { commentGraphIssue } from "./comment-graph";
import type { Automation, Channel } from "./types";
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
        step: ["dm", "link", "firstNameFallback"].includes(key)
          ? 2
          : ["publicReply", "replyVariants"].includes(key)
            ? 1
            : 0,
      });
    }
  const graph = commentGraphIssue(a);
  if (graph) issues.push({ message: graph, step: 0 });
  const channel = channels.find(
    (c) => c.id === a.channelId && c.platform === a.platform,
  );
  if (!channel)
    issues.push({
      message: "Select a connected account before publishing.",
      step: 0,
    });
  else if (channel.enabled === false)
    issues.push({
      message: "The selected channel is disabled. Enable it in Channels first.",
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
