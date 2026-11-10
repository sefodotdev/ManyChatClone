import type { Automation, Channel } from "./types";

export function bindWorkspaceChannel(
  draft: Partial<Automation>,
  channel?: Pick<Channel, "id" | "platform">,
): Partial<Automation> {
  if (!channel) return draft;
  return {
    ...draft,
    channelId: channel.id,
    platform: channel.platform,
    postId:
      draft.channelId && draft.channelId !== channel.id ? "" : draft.postId,
  };
}
