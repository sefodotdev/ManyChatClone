"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  useReactFlow,
  useViewport,
  type Node,
  type NodeProps,
  type Edge,
  type Connection,
  type NodeChange,
} from "@xyflow/react";
import type { Automation, Channel } from "@/lib/types";
import type { CommentGraph, CommentNodeId } from "@/lib/comment-graph";
import { commentGraphIssue } from "@/lib/comment-graph";
import { commentFlow } from "@/lib/flow";
import { Icon } from "./icons";
import { PlatformIcon } from "./shared";

type FlowNode = Node<
  {
    kind: "trigger" | "reply" | "dm";
    title: string;
    text: string;
    detail: string;
    platform: Automation["platform"];
    connected: boolean;
    keywords: string[];
    variants: number;
    onEdit: () => void;
  },
  "automation"
>;
const AutomationNode = memo(function AutomationNode({
  data,
  selected,
}: NodeProps<FlowNode>) {
  return (
    <article
      className={`automation-node ${data.kind} ${selected ? "is-selected" : ""} ${!data.connected ? "is-disconnected" : ""}`}
    >
      {data.kind !== "trigger" && (
        <Handle
          type="target"
          position={Position.Left}
          aria-label={`Connect ${data.title}`}
        />
      )}
      <button
        type="button"
        className="node-edit"
        onClick={data.onEdit}
        aria-label={`Edit ${data.title}`}
      >
        <span className="node-type">
          <span className="node-kind-icon">
            <Icon
              name={
                data.kind === "trigger"
                  ? "automation"
                  : data.kind === "reply"
                    ? "comment"
                    : "send"
              }
              size={17}
            />
          </span>
          <strong>{data.title}</strong>
          <Icon name="edit" size={14} />
        </span>
        <span className="node-body">
          {data.kind === "trigger" ? (
            <>
              <span className="node-event">
                <PlatformIcon platform={data.platform} size={17} />
                Someone comments on your post
              </span>
              <span className="node-keywords">
                {data.keywords.length ? (
                  data.keywords.slice(0, 3).map((k) => <span key={k}>{k}</span>)
                ) : (
                  <span>Any comment</span>
                )}
              </span>
            </>
          ) : (
            <span className="node-message">{data.text}</span>
          )}
          <span className="node-detail">{data.detail}</span>
        </span>
        <span className="node-footer">
          <span
            className={`node-state-dot ${data.connected ? "" : "warning"}`}
          />
          {data.kind === "trigger"
            ? "Starts this automation"
            : data.connected
              ? "Connected to comment trigger"
              : "Connect to trigger"}
          {data.variants > 1 && (
            <span className="node-variant-count">{data.variants} variants</span>
          )}
        </span>
      </button>
      {data.kind === "trigger" && (
        <Handle
          type="source"
          position={Position.Right}
          aria-label="Comment trigger output"
        />
      )}
    </article>
  );
});
const nodeTypes = { automation: AutomationNode };
type Props = {
  a: Partial<Automation>;
  channels: Channel[];
  step: number | null;
  readOnly?: boolean;
  onSelect: (step: number) => void;
  onDeselect: () => void;
  onGraphChange: (graph: CommentGraph) => void;
  onAddPublic: () => void;
  onRemovePublic: () => void;
};
export default function FlowCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
function Canvas({
  a,
  channels,
  step,
  readOnly = false,
  onSelect,
  onDeselect,
  onGraphChange,
  onAddPublic,
  onRemovePublic,
}: Props) {
  const [adding, setAdding] = useState(false),
    [selectedEdge, setSelectedEdge] = useState<string | null>(null),
    [notice, setNotice] = useState("");
  const workspace = useRef<HTMLElement>(null),
    interacting = useRef(false);
  const { fitView, zoomIn, zoomOut } = useReactFlow(),
    { zoom } = useViewport();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>,
      previous: { width: number; height: number } | null = null;
    const release = () => {
      interacting.current = false;
    };
    const refit = () => {
      if (interacting.current) {
        timer = setTimeout(refit, 120);
        return;
      }
      fitView({ padding: 0.18, duration: 0, maxZoom: 1 });
    };
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      // The initial fit belongs to React Flow. Small height changes (validation
      // banners or the mobile keyboard) should not move the canvas under a hand.
      const changed =
        previous &&
        (width !== previous.width || Math.abs(height - previous.height) > 140);
      previous = { width, height };
      if (changed) {
        clearTimeout(timer);
        timer = setTimeout(refit, 120);
      }
    });
    if (workspace.current) observer.observe(workspace.current);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [fitView]);
  const graph = useMemo(() => commentFlow(a), [a]);
  const channel = channels.find((c) => c.id === a.channelId);
  const flowNodes = useMemo<FlowNode[]>(
    () =>
      graph.nodes.map((n) => ({
        id: n.id,
        type: "automation",
        position: { x: n.x, y: n.y },
        selected: step === n.step,
        deletable: !readOnly && n.kind === "reply",
        draggable: !readOnly,
        ariaLabel: n.label,
        data: {
          kind: n.kind,
          title:
            n.kind === "trigger"
              ? "Comment trigger"
              : n.kind === "reply"
                ? "Public response"
                : "Private reply",
          platform: a.platform || "instagram",
          text:
            n.kind === "reply"
              ? a.replyVariants?.[0] ||
                a.publicReply ||
                "Write your public response"
              : `${a.dm || "Write your private reply"}${a.link ? `\n${a.link}` : ""}`,
          detail:
            n.kind === "trigger"
              ? `${channel?.name || "Select an account"} · ${a.postId ? "Selected post" : "All posts"}`
              : n.kind === "reply"
                ? "Reply under the matching comment"
                : "One initial private message",
          connected:
            n.kind === "trigger" || graph.edges.some((e) => e.target === n.id),
          keywords:
            n.kind === "trigger" && a.trigger === "keywords"
              ? a.keywords || []
              : [],
          variants: n.kind === "reply" ? a.replyVariants?.length || 1 : 0,
          onEdit: () => onSelect(n.step),
        },
      })),
    [graph, a, channel, step, readOnly, onSelect],
  );
  const [nodes, setNodes] = useState<FlowNode[]>(flowNodes);
  useEffect(() => setNodes(flowNodes), [flowNodes]);
  const edges: Edge[] = graph.edges.map((e) => ({
    ...e,
    type: "smoothstep",
    label: e.target === "public-response" ? "Public reply" : "Private reply",
    selected: e.id === selectedEdge,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    style: {
      stroke: e.id === selectedEdge ? "#006be2" : "#7b8ba1",
      strokeWidth: 1.5,
    },
    labelStyle: { fill: "#788494", fontSize: 10 },
    labelBgStyle: { fill: "#f5f6f8" },
    labelBgPadding: [7, 4],
    labelBgBorderRadius: 4,
    deletable: !readOnly,
  }));
  function documentWith(patch: Partial<CommentGraph>): CommentGraph {
    return {
      version: 1,
      positions: Object.fromEntries(nodes.map((n) => [n.id, n.position])),
      edges: graph.edges as CommentGraph["edges"],
      ...patch,
    };
  }
  function connect(connection: Connection) {
    if (readOnly || !validConnection(connection)) return;
    const target = connection.target as "public-response" | "private-reply";
    onGraphChange(
      documentWith({
        edges: [
          ...graph.edges.filter((e) => e.target !== target),
          {
            id: `comment-trigger:${target}`,
            source: "comment-trigger",
            target,
          },
        ],
      }),
    );
    setNotice("Connection added. Publish when your flow is ready.");
  }
  function validConnection(connection: Connection | Edge) {
    return (
      connection.source === "comment-trigger" &&
      ["public-response", "private-reply"].includes(connection.target) &&
      graph.nodes.some((n) => n.id === connection.target)
    );
  }
  function removeConnections(ids: string[]) {
    if (readOnly) return;
    onGraphChange(
      documentWith({
        edges: graph.edges.filter(
          (e) => !ids.includes(e.id),
        ) as CommentGraph["edges"],
      }),
    );
    setSelectedEdge(null);
    setNotice("Connection removed. Reconnect the response before publishing.");
  }
  function changeNodes(changes: NodeChange<FlowNode>[]) {
    setNodes((old) => applyNodeChanges(changes, old));
    const selected = changes.find(
      (change) => change.type === "select" && change.selected,
    );
    if (selected?.type === "select") {
      setSelectedEdge(null);
      const node = graph.nodes.find((n) => n.id === selected.id);
      if (node && node.step !== step) onSelect(node.step);
    }

    const positions = changes.filter(
      (c) => c.type === "position" && c.position && !c.dragging,
    );
    if (!readOnly && positions.length) {
      const next = applyNodeChanges(changes, nodes);
      onGraphChange(
        documentWith({
          positions: Object.fromEntries(next.map((n) => [n.id, n.position])),
        }),
      );
    }
  }
  const issue = commentGraphIssue(a);
  return (
    <section
      ref={workspace}
      onPointerDownCapture={() => {
        interacting.current = true;
      }}
      className="flow-workspace"
      aria-label="Comment automation flow"
    >
      <div className="flow-top-tools">
        <div className="flow-document-label">
          <Icon name="automation" size={18} />
          <span>Comment automation</span>
          <small>{graph.nodes.length} steps</small>
        </div>
        {!readOnly && (
          <div className="add-step-menu">
            <button
              className="button primary small"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              <Icon name="plus" size={16} />
              Add step
            </button>
            {adding && (
              <div className="node-palette">
                <strong>Add a response</strong>
                <p>Actions available for this comment trigger.</p>
                <button
                  disabled={!!a.publicReply}
                  onClick={() => {
                    onAddPublic();
                    setAdding(false);
                  }}
                >
                  <span className="palette-icon">
                    <Icon name="comment" />
                  </span>
                  <span>
                    <strong>Public response</strong>
                    <small>
                      {a.publicReply
                        ? "Already in this flow"
                        : "Reply underneath the comment"}
                    </small>
                  </span>
                </button>
                <div className="palette-info">
                  <Icon name="info" size={15} />
                  <span>
                    One private reply is included. Follow-up messages require a
                    supported user interaction.
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ReactFlow<FlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={changeNodes}
        onNodeClick={(_, node) => {
          setSelectedEdge(null);
          onSelect(graph.nodes.find((n) => n.id === node.id)!.step);
        }}
        onPaneClick={() => {
          onDeselect();
          setSelectedEdge(null);
          setAdding(false);
        }}
        onConnect={connect}
        isValidConnection={validConnection}
        onEdgesChange={(changes) => {
          for (const change of changes)
            if (change.type === "select") {
              if (change.selected) setSelectedEdge(change.id);
              else
                setSelectedEdge((current) =>
                  current === change.id ? null : current,
                );
            }
        }}
        onEdgesDelete={(deleted) => removeConnections(deleted.map((e) => e.id))}
        onNodesDelete={(deleted) => {
          if (deleted.some((n) => n.id === "public-response")) onRemovePublic();
        }}
        onEdgeClick={(_, edge) => {
          setSelectedEdge(edge.id);
          onDeselect();
        }}
        onNodeDragStop={(_, node) => {
          if (readOnly) return;
          onGraphChange(
            documentWith({
              positions: {
                ...Object.fromEntries(nodes.map((n) => [n.id, n.position])),
                [node.id]: node.position,
              },
            }),
          );
        }}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        edgesReconnectable={false}
        deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
        fitView
        fitViewOptions={{ padding: 0.18, minZoom: 0.45, maxZoom: 1 }}
        minZoom={0.25}
        maxZoom={1.6}
        snapToGrid
        snapGrid={[16, 16]}
        defaultEdgeOptions={{ type: "smoothstep" }}
        proOptions={{ hideAttribution: false }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          color="#d2d7df"
          gap={20}
          size={1}
        />
      </ReactFlow>
      {selectedEdge && !readOnly && (
        <div className="connection-tools">
          <Icon name="link" size={16} />
          <span>Selected connection</span>
          <button
            className="text-button danger-text"
            onClick={() => removeConnections([selectedEdge])}
          >
            Remove connection
          </button>
        </div>
      )}
      <div className="canvas-bottom-bar">
        <span className="canvas-help">
          <Icon name="click" size={15} />
          Drag nodes to arrange · scroll to zoom
        </span>
        <div className="canvas-zoom">
          <button
            aria-label="Zoom out"
            onClick={() => zoomOut({ duration: 150 })}
          >
            <span>−</span>
          </button>
          <span aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button
            aria-label="Zoom in"
            onClick={() => zoomIn({ duration: 150 })}
          >
            <Icon name="plus" size={14} />
          </button>
          <i />
          <button
            aria-label="Fit flow to screen"
            title="Fit to screen"
            onClick={() => fitView({ padding: 0.18, duration: 0, maxZoom: 1 })}
          >
            <Icon name="grid" size={16} />
          </button>
          <button
            aria-label="Auto-arrange nodes"
            disabled={readOnly}
            title="Auto-arrange"
            onClick={() => {
              onGraphChange(
                documentWith({
                  positions: {
                    "comment-trigger": { x: 80, y: 220 },
                    "public-response": { x: 510, y: 50 },
                    "private-reply": { x: 510, y: a.publicReply ? 360 : 220 },
                  },
                }),
              );
              setTimeout(
                () => fitView({ padding: 0.18, duration: 0, maxZoom: 1 }),
                50,
              );
            }}
          >
            <Icon name="refresh" size={16} />
          </button>
        </div>
      </div>
      {issue && (
        <div className="flow-warning" role="status">
          <Icon name="warning" size={16} />
          {issue}
        </div>
      )}
      {notice && (
        <span className="sr-only" role="status">
          {notice}
        </span>
      )}
    </section>
  );
}
