"use client";
import { useState } from "react";
import type { Platform } from "@/lib/types";
import { Icon } from "./icons";

export default function ChannelAvatar({
  name,
  platform,
  pictureUrl,
  compact = false,
}: {
  name: string;
  platform: Platform;
  pictureUrl?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState("");
  return (
    <span className={`channel-avatar ${compact ? "compact" : ""}`}>
      {pictureUrl && failed !== pictureUrl ? (
        <img
          src={pictureUrl}
          alt=""
          width={48}
          height={48}
          referrerPolicy="no-referrer"
          onError={() => setFailed(pictureUrl)}
        />
      ) : (
        <span className="channel-avatar-fallback" aria-hidden="true">
          {name[0]?.toUpperCase() || "C"}
        </span>
      )}
      <span
        className={`channel-avatar-badge ${platform}`}
        role="img"
        aria-label={platform === "instagram" ? "Instagram" : "Facebook"}
      >
        <Icon name={platform} size={13} weight="fill" />
      </span>
    </span>
  );
}
