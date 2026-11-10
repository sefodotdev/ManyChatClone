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
  NodeToolbar,
  applyNodeChanges,
  useReactFlow,
  useViewport,
  useUpdateNodeInternals,
  type Node,
  type NodeProps,
  type Edge,
  type Connection,
  type NodeChange,
} from "@xyflow/react";
import type { Automation, Channel } from "@/lib/types";
import type { CommentGraph, CommentNodeId } from "@/lib/comment-graph";
import { commentGraphIssue } from "@/lib/comment-graph";
import { messageNodes, nodeButtons } from "@/lib/message-content";
import { commentFlow } from "@/lib/flow";
import { Icon } from "./icons";
import { PlatformIcon } from "./shared";
import VariableText from "./variable-text";
import { useMobileNodeEditor } from "./node-inspector";

type FlowNode = Node<
  {
    outputs: { id: string; title: string }[];
    onAddFrom: (handle: string) => void;
    kind: "trigger" | "reply" | "dm";
    title: string;
    text: string;
    detail: string;
    platform: Automation["platform"];
    connected: boolean;
    keywords: string[];
    variants: number;
    mobile: boolean;
    keyboardFocused: boolean;
    onDuplicate: () => void;
    canDuplicate: boolean;
    duplicateHint: string;
    onEdit: () => void;
    onDelete: () => void;
    canDelete: boolean;
    deleteHint: string;
  },
  "automation"
>;
const AutomationNode = memo(function AutomationNode({
  id,
  data,
  selected,
  dragging,
}: NodeProps<FlowNode>) {
  const [hovered, setHovered] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showActions = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setHovered(true);
  };
  const hideActions = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHovered(false), 150);
  };
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );
  const updateInternals = useUpdateNodeInternals();
  const handles = data.outputs.map((o) => o.id).join(":");
  const previousHandles = useRef(handles);
  useEffect(() => {
    // Initial measurement must retain React Flow’s own fit-on-mount pass.
    if (previousHandles.current === handles) return;
    previousHandles.current = handles;
    updateInternals(id);
  }, [id, handles, updateInternals]);
  return (
    <article
      onPointerEnter={showActions}
      onPointerLeave={hideActions}
      className={`automation-node ${data.kind} ${selected ? "is-selected" : ""} ${!data.connected ? "is-disconnected" : ""}`}
    >
      <NodeToolbar
        isVisible={
          !dragging &&
          (data.mobile ? !!selected : hovered || data.keyboardFocused)
        }
        position={Position.Top}
        offset={12}
        className="node-actions nodrag nopan"
        role="group"
        aria-label={`${data.title} actions`}
        data-node-id={id}
        onPointerEnter={showActions}
        onPointerLeave={hideActions}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="icon-button"
          aria-label={`${data.mobile ? "Edit" : "Duplicate"} ${data.title}`}
          title={data.mobile ? `Edit ${data.title}` : data.duplicateHint}
          disabled={!data.mobile && !data.canDuplicate}
          onClick={data.mobile ? data.onEdit : data.onDuplicate}
        >
          <Icon name={data.mobile ? "edit" : "copy"} size={18} />
        </button>
        <button
          type="button"
          className="icon-button danger-text"
          aria-label={`Delete ${data.title}`}
          title={data.deleteHint}
          disabled={!data.canDelete}
          onClick={data.onDelete}
        >
          <Icon name="trash" size={18} />
        </button>
      </NodeToolbar>
      {data.kind !== "trigger" && (
        <Handle
          type="target"
          position={Position.Left}
          aria-label={`Connect ${data.title}`}
        />
      )}
      <div className="node-card">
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
            <span className="node-message" dir="auto">
              <VariableText text={data.text} />
            </span>
          )}
          <span className="node-detail">{data.detail}</span>
        </span>
        {data.outputs.length > 0 && (
          <div className="node-output-list">
            {data.outputs.map((output) => (
              <div key={output.id} className="node-output">
                <span>{output.title}</span>
                <button
                  type="button"
                  className="nodrag nopan"
                  aria-label={`Add message from ${output.title}`}
                  disabled={
                    !data.canDelete &&
                    data.deleteHint === "Published content is read-only"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onAddFrom(output.id);
                  }}
                >
                  <Icon name="plus" size={13} />
                </button>
                <Handle
                  id={output.id}
                  type="source"
                  position={Position.Right}
                  aria-label={`${output.title} output`}
                />
              </div>
            ))}
          </div>
        )}
        <span className="node-footer">
          <span
            className={`node-state-dot ${data.connected ? "" : "warning"}`}
          />
          {data.kind === "trigger"
            ? "Starts this automation"
            : data.connected
              ? "Connected to flow"
              : "Connect to trigger"}
          {data.variants > 1 && (
            <span className="node-variant-count">{data.variants} variants</span>
          )}
        </span>
      </div>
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
  readOnly?: boolean;
  onSelect: (step: number) => void;
  onDeselect: () => void;
  onGraphChange: (graph: CommentGraph) => void;
  onAddPublic: () => void;
  onRemovePublic: () => void;
  onAddMessage: (source?: string, handle?: string) => void;
  onRemoveMessage: (id: string) => void;
  onDuplicateMessage: (id: string) => string | undefined;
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
  readOnly = false,
  onSelect,
  onDeselect,
  onGraphChange,
  onAddPublic,
  onRemovePublic,
  onAddMessage,
  onRemoveMessage,
  onDuplicateMessage,
}: Props) {
  const mobile = useMobileNodeEditor();
  const [keyboardFocusedNode, setKeyboardFocusedNode] = useState<string | null>(
    null,
  );
  const [adding, setAdding] = useState(false),
    [selectedEdge, setSelectedEdge] = useState<string | null>(null),
    [selectedNode, setSelectedNode] = useState<string | null>(null),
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
        selected: selectedNode === n.id,
        deletable: !readOnly && (n.kind === "reply" || n.step > 2),
        draggable: !readOnly,
        ariaLabel: n.label,
        data: {
          mobile,
          keyboardFocused: keyboardFocusedNode === n.id,
          canDuplicate:
            !readOnly && n.kind === "dm" && messageNodes(a).length < 50,
          duplicateHint: readOnly
            ? "Published content is read-only"
            : n.kind !== "dm"
              ? "Only message nodes can be duplicated"
              : messageNodes(a).length >= 50
                ? "A flow can contain up to 50 messages"
                : "Duplicate message",
          onDuplicate: () => {
            if (readOnly) return;
            const id = onDuplicateMessage(n.id);
            if (id) setSelectedNode(id);
          },
          outputs:
            n.kind !== "dm"
              ? []
              : (() => {
                  const message = messageNodes(a).find((m) => m.id === n.id);
                  const buttons = message
                    ? nodeButtons(message).filter((b) => b.action === "node")
                    : [];
                  return buttons.length
                    ? buttons.map((b) => ({ id: b.id, title: b.title }))
                    : [
                        {
                          id: n.id === "private-reply" ? "response" : "next",
                          title:
                            n.id === "private-reply"
                              ? "After contact replies"
                              : message?.blocks.some(
                                    (b) => b.type === "collection",
                                  )
                                ? "After valid answer"
                                : "Next step",
                        },
                      ];
                })(),
          onAddFrom: (handle) => {
            if (!readOnly) onAddMessage(n.id, handle);
          },
          kind: n.kind,
          title:
            n.kind === "trigger"
              ? "Comment trigger"
              : n.kind === "reply"
                ? "Public response"
                : n.id === "private-reply" &&
                    n.label === "Initial private reply"
                  ? "Private reply"
                  : n.label,
          platform: a.platform || "instagram",
          text:
            n.kind === "reply"
              ? a.replyVariants?.[0] ||
                a.publicReply ||
                "Write your public response"
              : n.summary || "Write your private reply",
          detail:
            n.kind === "trigger"
              ? `${channel?.name || "Workspace account disconnected"} · ${a.postId ? "Selected post" : "All posts"}`
              : n.kind === "reply"
                ? "Reply under the matching comment"
                : n.id === "private-reply"
                  ? "One initial private message"
                  : "Continues after contact interaction",
          connected:
            n.kind === "trigger" || graph.edges.some((e) => e.target === n.id),
          keywords:
            n.kind === "trigger" && a.trigger === "keywords"
              ? a.keywords || []
              : [],
          variants: n.kind === "reply" ? a.replyVariants?.length || 1 : 0,
          onEdit: () => onSelect(n.step),
          onDelete: () => {
            if (readOnly) return;
            setSelectedNode(null);
            if (n.kind === "reply") onRemovePublic();
            else if (n.step > 2) onRemoveMessage(n.id);
          },
          canDelete: !readOnly && (n.kind === "reply" || n.step > 2),
          deleteHint: readOnly
            ? "Published content is read-only"
            : n.kind === "reply"
              ? "Delete public response"
              : n.step > 2
                ? "Delete message"
                : `${n.kind === "trigger" ? "Comment trigger" : "Private reply"} is required`,
        },
      })),
    [
      graph,
      a,
      channel,
      selectedNode,
      readOnly,
      onSelect,
      onRemovePublic,
      onAddMessage,
      onRemoveMessage,
      onDuplicateMessage,
      mobile,
      keyboardFocusedNode,
    ],
  );
  const [nodes, setNodes] = useState<FlowNode[]>(flowNodes);
  useEffect(() => setNodes(flowNodes), [flowNodes]);
  const edges: Edge[] = graph.edges.map((e) => ({
    ...e,
    type: "smoothstep",
    label:
      e.source === "comment-trigger"
        ? e.target === "public-response"
          ? "Public reply"
          : "Private reply"
        : undefined,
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
    const target = connection.target;
    onGraphChange(
      documentWith({
        edges: [
          ...graph.edges.filter((e) =>
            connection.source === "comment-trigger"
              ? !(e.source === connection.source && e.target === target)
              : !(
                  e.source === connection.source &&
                  e.sourceHandle === connection.sourceHandle
                ),
          ),
          {
            id: `${connection.source}:${connection.sourceHandle || target}`,
            source: connection.source,
            ...(connection.sourceHandle
              ? { sourceHandle: connection.sourceHandle }
              : {}),
            target,
          },
        ],
      }),
    );
    setNotice("Connection added. Publish when your flow is ready.");
  }
  function validConnection(connection: Connection | Edge) {
    if (
      !graph.nodes.some((n) => n.id === connection.target) ||
      connection.source === connection.target
    )
      return false;
    if (connection.source === "comment-trigger")
      return ["public-response", "private-reply"].includes(connection.target);
    if (
      ["comment-trigger", "public-response", "private-reply"].includes(
        connection.target,
      )
    )
      return false;
    const source = flowNodes.find((n) => n.id === connection.source);
    if (!source?.data.outputs.some((o) => o.id === connection.sourceHandle))
      return false;
    const visited = new Set<string>();
    const reachesSource = (id: string): boolean => {
      if (id === connection.source) return true;
      if (visited.has(id)) return false;
      visited.add(id);
      return graph.edges
        .filter((e) => e.source === id)
        .some((e) => reachesSource(e.target));
    };
    return !reachesSource(connection.target);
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
      setSelectedNode(selected.id);
    } else if (
      changes.some(
        (change) =>
          change.type === "select" &&
          !change.selected &&
          change.id === selectedNode,
      )
    ) {
      setSelectedNode(null);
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
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        const node = target.closest<HTMLElement>(".react-flow__node");
        const toolbar = target.closest<HTMLElement>(".node-actions");
        setKeyboardFocusedNode(
          target.matches(":focus-visible")
            ? node?.dataset.id || toolbar?.dataset.nodeId || null
            : null,
        );
      }}
      onBlurCapture={(event) => {
        if (
          !event.currentTarget.contains(
            event.relatedTarget as HTMLElement | null,
          )
        )
          setKeyboardFocusedNode(null);
      }}
      onKeyDownCapture={(event) => {
        const target = event.target as HTMLElement;
        if (
          !mobile &&
          event.key === "Enter" &&
          target.classList.contains("react-flow__node")
        ) {
          const node = flowNodes.find((item) => item.id === target.dataset.id);
          if (node) {
            event.preventDefault();
            event.stopPropagation();
            setSelectedNode(node.id);
            setSelectedEdge(null);
            node.data.onEdit();
          }
        }
      }}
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
                <button
                  className="palette-item"
                  onClick={() => {
                    onAddMessage();
                    setAdding(false);
                  }}
                >
                  <Icon name="send" size={19} />
                  <span>
                    <strong>Send Message</strong>
                    <small>Add a message and connect a button to it</small>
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
        onNodeClick={(event, node) => {
          setSelectedEdge(null);
          setSelectedNode(node.id);
          if (
            !mobile &&
            !(event.target as Element).closest(".react-flow__handle")
          )
            node.data.onEdit();
        }}
        onNodeContextMenu={(event) => event.preventDefault()}
        onPaneClick={() => {
          onDeselect();
          setSelectedNode(null);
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
          if (deleted.some((n) => n.id === "public-response")) {
            setSelectedNode(null);
            onRemovePublic();
          }
        }}
        onEdgeClick={(_, edge) => {
          setSelectedEdge(edge.id);
          setSelectedNode(null);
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
        selectNodesOnDrag={false}
        nodeDragThreshold={6}
        nodeClickDistance={6}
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
                    ...Object.fromEntries(
                      messageNodes(a)
                        .filter((n) => n.id !== "private-reply")
                        .map((n, i) => [
                          n.id,
                          {
                            x: 940 + Math.floor(i / 4) * 430,
                            y: 40 + (i % 4) * 320,
                          },
                        ]),
                    ),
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
