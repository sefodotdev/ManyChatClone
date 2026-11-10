import type { Platform } from "./types";
export const channelCapabilities = {
  instagram: {
    label: "Instagram",
    publicReplyEdge: "replies",
    initialPrivateText: true,
    firstNameFromComment: false,
    commentLikes: false,
    interactiveContinuation: true,
  },
  facebook: {
    label: "Facebook Messenger",
    publicReplyEdge: "comments",
    initialPrivateText: true,
    firstNameFromComment: true,
    commentLikes: false,
    interactiveContinuation: true,
  },
} as const;
// Capabilities describe this implementation, not everything the provider supports.
export function deliveryRequest(job: {
  platform: Platform;
  accountId: string;
  commentId: string;
  action: "reply" | "dm";
  text: string;
  recipientId?: string;
  message?: Record<string, unknown>;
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
      recipient: job.recipientId
        ? { id: job.recipientId }
        : { comment_id: job.commentId },
      ...(job.platform === "facebook" && job.recipientId
        ? { messaging_type: "RESPONSE" }
        : {}),
      ...((
        job.message?.attachment as
          { payload?: { template_type?: string } } | undefined
      )?.payload?.template_type === "notification_messages"
        ? { page: job.accountId }
        : {}),
      message: job.message || { text: job.text },
    },
  };
}
