"use client";
import { useState } from "react";
import type { Automation } from "@/lib/types";
import { stepChoices } from "@/lib/automation-steps";
import { addMessage, addStep, connectMessage } from "@/lib/message-editing";
import { commentFlow } from "@/lib/flow";
import { messageNodes } from "@/lib/message-content";
import MessageActionDialog from "./message-action-dialog";
import Select, { SelectItem } from "./select";
import { Icon } from "./icons";

export default function StepNextAction({
  a,
  source,
  handle,
  onChange,
  onSelect,
}: {
  a: Partial<Automation>;
  source: string;
  handle: string;
  onChange: (patch: Partial<Automation>) => void;
  onSelect: (step: number) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const flow = commentFlow(a);
  const target = flow.edges.find(
    (e) => e.source === source && e.sourceHandle === handle,
  )?.target;
  const candidates = flow.nodes.filter((node) => {
    if (
      ["comment-trigger", "public-response", "private-reply", source].includes(
        node.id,
      )
    )
      return false;
    const visited = new Set<string>();
    const reaches = (id: string): boolean => {
      if (id === source) return true;
      if (visited.has(id)) return false;
      visited.add(id);
      return flow.edges
        .filter((e) => e.source === id)
        .some((e) => reaches(e.target));
    };
    return !reaches(node.id);
  });
  const selected = flow.nodes.find((n) => n.id === target);
  return (
    <>
      <button
        type="button"
        className="step-choose-next"
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {selected?.label || "Choose Next Step"}
        {selected && <Icon name="right" size={15} />}
      </button>
      {anchor && (
        <MessageActionDialog
          title="Choose next step"
          anchor={anchor}
          onClose={() => setAnchor(null)}
          footer={
            <button
              type="button"
              className="button"
              onClick={() => setAnchor(null)}
            >
              Cancel
            </button>
          }
        >
          <div className="step-next-options">
            {selected && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAnchor(null);
                    onSelect(selected.step);
                  }}
                >
                  <Icon name="edit" size={16} />
                  Edit {selected.label}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange(connectMessage(a, source, handle, ""));
                    setAnchor(null);
                  }}
                >
                  Disconnect
                </button>
              </>
            )}
            <button
              type="button"
              disabled={messageNodes(a).length >= 50}
              onClick={() => {
                const added = addMessage(a, source, handle);
                onChange(added.patch);
                setAnchor(null);
                onSelect(added.step);
              }}
            >
              <Icon name="plus" size={16} />
              {a.platform === "facebook" ? "Messenger" : "Instagram message"}
            </button>
            {stepChoices.map((choice) => (
              <button
                type="button"
                key={choice.type}
                disabled={(a.steps?.length || 0) >= 50}
                onClick={() => {
                  const added = addStep(a, choice.type, source, handle);
                  if (added) {
                    onChange(added.patch);
                    setAnchor(null);
                    onSelect(added.step);
                  }
                }}
              >
                <Icon name="plus" size={16} />
                {choice.label}
              </button>
            ))}
            <label>
              Connect an existing step
              <Select
                aria-label="Connect existing step"
                value=""
                onValueChange={(target) => {
                  if (target) {
                    onChange(connectMessage(a, source, handle, target));
                    setAnchor(null);
                  }
                }}
              >
                <SelectItem value="">Choose a step</SelectItem>
                {candidates.map((n) => (
                  <SelectItem value={n.id} key={n.id}>
                    {n.label}
                  </SelectItem>
                ))}
              </Select>
            </label>
          </div>
        </MessageActionDialog>
      )}
    </>
  );
}
