import type { Platform } from "./types";
import type { MessageSendMode } from "./message-content";
export function deliverySendMode(job: {
  sendMode?: MessageSendMode;
  recipientId?: string;
}): MessageSendMode {
  return job.sendMode || (job.recipientId ? "within_window" : "private_reply");
}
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
  sendMode?: MessageSendMode;
  message?: Record<string, unknown>;
}) {
  const adapter = channelCapabilities[job.platform];
  if (job.action === "reply")
    return {
      path: `${job.commentId}/${adapter.publicReplyEdge}`,
      body: { message: job.text },
    };
  const sendMode = deliverySendMode(job);
  if (sendMode === "within_window" && !job.recipientId)
    throw new Error("Window messages require a verified recipient.");
  if (sendMode === "private_reply" && (!job.commentId || job.recipientId))
    throw new Error(
      "Private replies must be addressed to a comment, not a recipient.",
    );
  return {
    path: `${job.accountId}/messages`,
    body: {
      recipient:
        sendMode === "within_window"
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
