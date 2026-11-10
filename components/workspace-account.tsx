import Link from "next/link";
import type { Channel } from "@/lib/types";
import ChannelAvatar from "./channel-avatar";

export default function WorkspaceAccount({ channel }: { channel?: Channel }) {
  return channel ? (
    <div className="workspace-account-summary">
      <ChannelAvatar
        name={channel.name}
        platform={channel.platform}
        pictureUrl={channel.pictureUrl}
        compact
      />
      <div>
        <strong>{channel.name}</strong>
        <small>
          {channel.platform === "instagram"
            ? "Instagram"
            : "Facebook Messenger"}{" "}
          · This workspace's account
        </small>
      </div>
    </div>
  ) : (
    <p className="info-note">
      This workspace's account is disconnected.{" "}
      <Link className="text-button" href="/account">
        Manage Accounts
      </Link>
    </p>
  );
}
