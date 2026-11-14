import type { TriggerGroup } from "@/lib/trigger-catalog";
import { Icon } from "./icons";

export default function TriggerIcon({ group }: { group: TriggerGroup }) {
  return (
    <span
      className={`trigger-channel-icon trigger-channel-${group}`}
      aria-hidden="true"
    >
      <Icon
        name={
          group === "contact"
            ? "robot"
            : group === "facebook"
              ? "messenger"
              : "instagram"
        }
        size={23}
        weight={group === "facebook" ? "fill" : "regular"}
      />
    </span>
  );
}
