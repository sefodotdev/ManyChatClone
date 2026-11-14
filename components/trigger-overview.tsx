import type { Automation } from "@/lib/types";
import type { CommentGraph } from "@/lib/comment-graph";
import { commentFlow } from "@/lib/flow";
import { triggerChoice, triggerGroup } from "@/lib/trigger-catalog";
import {
  entryTriggers,
  triggerSummary,
  type EntryTrigger,
} from "@/lib/triggers";
import TriggerIcon from "./trigger-icon";
import { Icon } from "./icons";

export default function TriggerOverview({
  a,
  disabled,
  onAdd,
  onEdit,
  onRemove,
  onToggle,
  onSelect,
  onGraphChange,
}: {
  a: Partial<Automation>;
  disabled: boolean;
  onAdd: () => void;
  onEdit: (trigger: EntryTrigger) => void;
  onRemove: (id: string) => void;
  onToggle: (id: string) => void;
  onSelect: (step: number) => void;
  onGraphChange: (graph: CommentGraph) => void;
}) {
  const platform = a.platform || "instagram";
  const graph = commentFlow(a);
  const nextNodes = graph.nodes.filter((node) =>
    graph.edges.some(
      (edge) => edge.source === "comment-trigger" && edge.target === node.id,
    ),
  );
  return (
    <section className="trigger-overview" aria-label="Automation triggers">
      {entryTriggers(a).map((trigger) => (
        <div className="trigger-configured-card" key={trigger.id}>
          <button
            type="button"
            className="trigger-configured-main"
            disabled={trigger.type === "facebook-shop"}
            onClick={() => onEdit(trigger)}
          >
            <TriggerIcon group={triggerGroup(trigger.type)} />
            <span>
              <small>
                {trigger.name || triggerChoice(trigger.type).category}
              </small>
              <strong>{triggerChoice(trigger.type).title}</strong>
              <span className="trigger-rule-summary">
                {triggerSummary(a, trigger)}
              </span>
            </span>
          </button>
          {trigger.type === "facebook-shop" && (
            <label className="trigger-switch-row trigger-shop-toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label="Facebook Shop trigger enabled"
                checked={trigger.enabled}
                disabled={disabled}
                onChange={() => onToggle(trigger.id)}
              />
            </label>
          )}
          <button
            type="button"
            className="trigger-card-remove"
            aria-label={
              trigger.type.endsWith("-comment")
                ? "Remove comment trigger"
                : `Remove ${triggerChoice(trigger.type).category} trigger`
            }
            disabled={disabled}
            onClick={() => onRemove(trigger.id)}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      ))}
      {!disabled && (
        <button type="button" className="trigger-add-button" onClick={onAdd}>
          + New Trigger
        </button>
      )}
      <div className="trigger-next-section">
        <h2>Then...</h2>
        {nextNodes.map((node) => (
          <div className="trigger-next-card" key={node.id}>
            <button
              type="button"
              className="trigger-next-main"
              onClick={() => onSelect(node.step)}
            >
              <TriggerIcon group={platform} />
              <span>
                <strong>
                  {platform === "facebook" ? "Messenger" : "Instagram"}
                </strong>
                <span>
                  {node.kind === "reply" ? "Public response" : "Send Message"}
                </span>
                {!["Initial private reply", "Public response"].includes(
                  node.label,
                ) && <small>{node.label}</small>}
              </span>
            </button>
            <button
              type="button"
              className="trigger-card-remove"
              aria-label={`Disconnect ${node.label}`}
              disabled={disabled}
              onClick={() =>
                onGraphChange({
                  version: 1,
                  positions:
                    a.graph?.positions ||
                    Object.fromEntries(
                      graph.nodes.map((n) => [n.id, { x: n.x, y: n.y }]),
                    ),
                  edges: graph.edges.filter(
                    (edge) =>
                      !(
                        edge.source === "comment-trigger" &&
                        edge.target === node.id
                      ),
                  ),
                })
              }
            >
              <Icon name="close" size={22} />
            </button>
          </div>
        ))}
        {!nextNodes.length && (
          <p className="field-hint">Connect a next step on the canvas.</p>
        )}
      </div>
    </section>
  );
}
