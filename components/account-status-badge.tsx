import { accountStatus } from "@/lib/account-status";
import type { Channel } from "@/lib/types";

export default function AccountStatusBadge({ channel }: { channel: Channel }) {
  const status = accountStatus(channel);
  return (
    <span className={`status ${status.tone}`} title={status.title}>
      {status.label}
    </span>
  );
}
