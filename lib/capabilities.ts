import type { Platform } from "./types";
export const channelCapabilities = {
  instagram: {
    label: "Instagram",
    publicReplyEdge: "replies",
    initialPrivateText: true,
    firstNameFromComment: false,
    commentLikes: false,
    interactiveContinuation: false,
  },
  facebook: {
    label: "Facebook Messenger",
    publicReplyEdge: "comments",
    initialPrivateText: true,
    firstNameFromComment: false,
    commentLikes: false,
    interactiveContinuation: false,
  },
} as const;
// Capabilities describe this implementation, not everything the provider supports.
export function deliveryRequest(job: {
  platform: Platform;
  accountId: string;
  commentId: string;
  action: "reply" | "dm";
  text: string;
}) {
  const adapter = channelCapabilities[job.platform];
  if (job.action === "reply")
    return {
      path: `${job.commentId}/${adapter.publicReplyEdge}`,
      body: { message: job.text },
    };
  return {
    path: `${job.accountId}/messages`,
    body: {
      recipient: { comment_id: job.commentId },
      message: { text: job.text },
    },
  };
}
