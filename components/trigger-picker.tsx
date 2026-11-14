"use client";
import { useState } from "react";
import type { Platform } from "@/lib/types";
import { triggerCatalog, type TriggerGroup } from "@/lib/trigger-catalog";
import Modal from "./modal";
import Select, { SelectItem } from "./select";
import TriggerIcon from "./trigger-icon";
import type { TriggerType } from "@/lib/triggers";

export default function TriggerPicker({
  platform,
  configured,
  onChoose,
  onClose,
}: {
  platform: Platform;
  configured: TriggerType[];
  onChoose: (type: TriggerType) => void;
  onClose: () => void;
}) {
  const [group, setGroup] = useState<TriggerGroup>(platform);
  const channelName = platform === "facebook" ? "Messenger" : "Instagram";
  return (
    <Modal title="New Trigger" onClose={onClose}>
      <div className="trigger-picker">
        <label className="sr-only" htmlFor="trigger-group">
          Trigger category
        </label>
        <Select
          id="trigger-group"
          value={group}
          onValueChange={(value) => setGroup(value as TriggerGroup)}
        >
          <SelectItem value={platform}>{channelName}</SelectItem>
          <SelectItem value="contact">Contact Events</SelectItem>
        </Select>
        <p className="trigger-picker-description">
          {group === "contact"
            ? "A contact event is a specific event on your account that starts your automation."
            : `Specific ${channelName} event that starts your automation.`}
        </p>
        <div className="trigger-choice-list">
          {triggerCatalog[group].map((choice) => (
            <button
              type="button"
              className="trigger-choice"
              key={choice.id}
              onClick={() => onChoose(choice.id)}
            >
              <TriggerIcon group={group} />
              <span className="trigger-choice-copy">
                <span className="trigger-choice-category">
                  {choice.category}
                  {configured.includes(choice.id) && (
                    <span className="trigger-added">Added · Edit</span>
                  )}
                </span>
                <strong>{choice.title}</strong>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
