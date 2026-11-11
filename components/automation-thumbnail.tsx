import type { Automation } from "@/lib/types";
import { commentFlow } from "@/lib/flow";

// Render the saved graph without loading the interactive canvas for every card.
export default function AutomationThumbnail({
  automation,
}: {
  automation: Automation;
}) {
  const { nodes, edges } = commentFlow(automation);
  const width = 260,
    height = 128;
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + width));
  const bottom = Math.max(...nodes.map((node) => node.y + height));
  const padding = 75;
  return (
    <svg
      className="automation-thumbnail"
      viewBox={`${left - padding} ${top - padding} ${right - left + padding * 2} ${bottom - top + padding * 2}`}
      aria-hidden="true"
    >
      {edges.map((edge) => {
        const source = nodes.find((node) => node.id === edge.source);
        const target = nodes.find((node) => node.id === edge.target);
        if (!source || !target) return null;
        const x1 = source.x + width,
          y1 = source.y + height / 2;
        const x2 = target.x,
          y2 = target.y + height / 2;
        const bend = Math.max(60, Math.abs(x2 - x1) / 2);
        return (
          <path
            key={edge.id}
            d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
            fill="none"
            stroke="#a6b0c0"
            strokeWidth="2"
          />
        );
      })}
      {nodes.map((node) => (
        <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
          <rect
            width={width}
            height={height}
            rx="9"
            fill="white"
            stroke="#e1e5ed"
            strokeWidth="2"
          />
          <rect
            width={width}
            height="29"
            rx="9"
            fill={
              node.kind === "trigger"
                ? "#eef1f5"
                : node.kind === "reply"
                  ? "#fff4d9"
                  : "#e8f3ff"
            }
          />
          <circle
            cx="15"
            cy="14"
            r="4"
            fill={
              node.kind === "trigger"
                ? "#7a8798"
                : node.kind === "reply"
                  ? "#eab75d"
                  : "#0084ff"
            }
          />
          <text
            x="27"
            y="19"
            fontSize="12"
            fill="#475569"
            fontFamily="sans-serif"
          >
            {node.label.slice(0, 30)}
          </text>
          <rect x="12" y="42" width="236" height="58" rx="5" fill="#f4f5f7" />
          <text
            x="21"
            y="62"
            fontSize="10"
            fill="#747c88"
            fontFamily="sans-serif"
          >
            {node.summary.slice(0, 37)}
          </text>
          <path
            d="M 21 75 H 216 M 21 86 H 165"
            stroke="#e0e4ea"
            strokeWidth="3"
          />
          <circle
            cx={width}
            cy={height / 2}
            r="4"
            fill="white"
            stroke="#a6b0c0"
            strokeWidth="2"
          />
        </g>
      ))}
    </svg>
  );
}
