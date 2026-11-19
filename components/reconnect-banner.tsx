"use client";
import { useState } from "react";
import type { Platform } from "@/lib/types";
import { reconnectHref, type ReconnectNotice } from "@/lib/meta-connection";
import { reconnectPresentation } from "@/lib/account-status";
import { Icon } from "./icons";

export type ReconnectChannel = {
  id: string;
  name: string;
  platform: Platform;
  notice: ReconnectNotice | null;
};
export default function ReconnectBanner({
  channel,
  accountLevel,
}: {
  channel?: ReconnectChannel;
  accountLevel: boolean;
}) {
  // Dismiss only for this visit and this exact connection/update. Auth/workspace
  // cache boundaries remount this component when the signed-in identity changes.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const notice = channel?.notice;
  if (!channel || !notice || dismissed === notice.key) return null;
  const presentation = reconnectPresentation(channel.platform, notice.reason);
  return (
    <aside
      className="reconnect-banner"
      aria-label="Workspace connection notice"
      role="status"
    >
      <span className="reconnect-banner-icon">
        <Icon name="warning" size={21} />
      </span>
      <div className="reconnect-banner-copy">
        <strong>{presentation.title}</strong>
        <p>
          Reconnect <b>{channel.name}</b> {presentation.purpose}
        </p>
      </div>
      <a
        className="reconnect-banner-action"
        href={reconnectHref(channel, accountLevel)}
        aria-label={`Reconnect ${channel.name}`}
      >
        <Icon name="refresh" size={16} />
        Reconnect
      </a>
      <button
        type="button"
        className="reconnect-banner-close"
        aria-label="Dismiss reconnect notification"
        title="Dismiss for this visit"
        onClick={() => setDismissed(notice.key)}
      >
        <Icon name="close" size={18} />
      </button>
    </aside>
  );
}
