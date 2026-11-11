"use client";
import Select, { SelectItem } from "./select";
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
import {
  messageNodes,
  nodeOutputs,
  type MessageNode,
} from "@/lib/message-content";
import { CanvasNodeFrame, CanvasMessageContent } from "./canvas-node";
import CanvasConnection, {
  type CanvasConnectionEdge,
} from "./canvas-connection";
import { commentFlow } from "@/lib/flow";
import { Icon } from "./icons";
import { PlatformIcon } from "./shared";
import VariableText from "./variable-text";
import { useMobileNodeEditor } from "./node-inspector";

type FlowNode = Node<
  {
    outputs: {
      id: string;
      title: string;
      kind: "button" | "subscription" | "next";
    }[];
    message?: MessageNode;
    connectedOutputs: string[];
    readOnly: boolean;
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
  const pointerStart = useRef({ x: 0, y: 0 });
  function port(handle: string, title: string, footer = false) {
    return (
      <Handle
        id={handle}
        type="source"
        position={Position.Right}
        className={`canvas-node-port nodrag nopan ${footer ? "canvas-footer-port" : ""} ${data.connectedOutputs.includes(handle) ? "is-connected" : ""}`}
        role="button"
        tabIndex={data.readOnly ? -1 : 0}
        aria-label={`Add message from ${title}`}
        aria-haspopup="dialog"
        aria-disabled={data.readOnly}
        onFocus={(event) => event.stopPropagation()}
        title={`Click to choose the next step, or drag to connect${footer && data.message && data.outputs.some((output) => output.kind === "button") ? ". Next Step waits for a contact reply when buttons are present." : ""}`}
        onPointerDown={(event) => {
          pointerStart.current = { x: event.clientX, y: event.clientY };
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (
            !data.readOnly &&
            Math.hypot(
              event.clientX - pointerStart.current.x,
              event.clientY - pointerStart.current.y,
            ) < 6
          )
            data.onAddFrom(handle);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            if (!data.readOnly) data.onAddFrom(handle);
          }
        }}
      />
    );
  }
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
      <CanvasNodeFrame
        platform={data.platform}
        title={data.title}
        footer={
          data.kind === "trigger" ? (
            <>
              <span>Then</span>
              <Handle
                type="source"
                position={Position.Right}
                className="canvas-footer-port"
                aria-label="Comment trigger output"
              />
            </>
          ) : data.kind === "dm" ? (
            <>
              <span title={data.detail}>Next Step</span>
              {port(
                id === "private-reply" ? "response" : "next",
                id === "private-reply" ? "After contact replies" : "Next step",
                true,
              )}
            </>
          ) : data.variants > 1 ? (
            <span>{data.variants} reply variants</span>
          ) : undefined
        }
      >
        {data.kind === "trigger" ? (
          <div className="canvas-content-block canvas-trigger-block">
            <span className="node-event">
              <Icon name="comment" size={16} />
              Someone comments on your post
            </span>
            <span className="node-keywords">
              {data.keywords.length ? (
                data.keywords.map((keyword) => (
                  <span key={keyword}>{keyword}</span>
                ))
              ) : (
                <span>Any comment</span>
              )}
            </span>
            <span className="node-detail">{data.detail}</span>
          </div>
        ) : data.message ? (
          <CanvasMessageContent message={data.message} port={port} />
        ) : (
          <div className="canvas-content-block canvas-text-block">
            <div className="node-message" dir="auto">
              <VariableText text={data.text} />
            </div>
          </div>
        )}
      </CanvasNodeFrame>
    </article>
  );
});
const nodeTypes = { automation: AutomationNode };
const edgeTypes = { connection: CanvasConnection };
type Props = {
  a: Partial<Automation>;
  channels: Channel[];
  readOnly?: boolean;
  onSelect: (step: number) => void;
  onDeselect: () => void;
  onGraphChange: (graph: CommentGraph) => void;
  onAddPublic: () => void;
  onRemovePublic: () => void;
  onAddMessage: (
    source?: string,
    handle?: string,
    position?: { x: number; y: number },
  ) => void;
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
  const [keyboardFocusedEdge, setKeyboardFocusedEdge] = useState<string | null>(
    null,
  );
  const [adding, setAdding] = useState(false),
    [selectedEdge, setSelectedEdge] = useState<string | null>(null),
    [selectedNode, setSelectedNode] = useState<string | null>(null),
    [notice, setNotice] = useState("");
  const workspace = useRef<HTMLElement>(null),
    interacting = useRef(false),
    selectorOpen = useRef(false);
  const { fitView, zoomIn, zoomOut, screenToFlowPosition } = useReactFlow(),
    { zoom } = useViewport();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>,
      previous: { width: number; height: number } | null = null;
    const release = () => {
      if (!selectorOpen.current) interacting.current = false;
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
  const [selector, setSelector] = useState<{
    source: string;
    handle: string;
    x: number;
    y: number;
    fromX: number;
    fromY: number;
    position: { x: number; y: number };
  } | null>(null);
  const selectorMenu = useRef<HTMLDivElement>(null);
  function openSelector(
    source: string,
    handle: string,
    drop?: { x: number; y: number },
  ) {
    if (readOnly || !workspace.current) return;
    const bounds = workspace.current.getBoundingClientRect();
    const port = workspace.current.querySelector<HTMLElement>(
      `.react-flow__handle.source[data-nodeid="${source}"][data-handleid="${handle}"]`,
    );
    if (!port) return;
    const rect = port.getBoundingClientRect();
    const point = drop || { x: rect.right + 128, y: rect.top - 12 };
    selectorOpen.current = true;
    interacting.current = true;
    setSelector({
      source,
      handle,
      x: Math.max(
        12,
        Math.min(
          bounds.width - Math.min(244, bounds.width - 24) - 12,
          point.x - bounds.left,
        ),
      ),
      y: Math.max(12, Math.min(bounds.height - 220, point.y - bounds.top)),
      fromX: rect.x + rect.width / 2 - bounds.left,
      fromY: rect.y + rect.height / 2 - bounds.top,
      position: screenToFlowPosition(point, { snapToGrid: true }),
    });
  }
  useEffect(() => {
    if (!selector) return;
    selectorMenu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: PointerEvent) => {
      if (!selectorMenu.current?.contains(event.target as globalThis.Node))
        setSelector(null);
    };
    document.addEventListener("pointerdown", close);
    return () => {
      selectorOpen.current = false;
      interacting.current = false;
      document.removeEventListener("pointerdown", close);
    };
  }, [selector]);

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
            n.kind === "dm"
              ? nodeOutputs(
                  messageNodes(a).find((message) => message.id === n.id)!,
                )
              : [],
          message:
            n.kind === "dm"
              ? messageNodes(a).find((message) => message.id === n.id)
              : undefined,
          connectedOutputs: graph.edges
            .filter((edge) => edge.source === n.id)
            .map((edge) => edge.sourceHandle || ""),
          readOnly,
          onAddFrom: (handle) => openSelector(n.id, handle),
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
  const edges: CanvasConnectionEdge[] = graph.edges.map((e) => ({
    ...e,
    type: "connection",
    data: {
      readOnly,
      mobile,
      keyboardFocused: keyboardFocusedEdge === e.id,
      description: `connection from ${graph.nodes.find((node) => node.id === e.source)?.label || e.source} to ${graph.nodes.find((node) => node.id === e.target)?.label || e.target}`,
      onDelete: () => removeConnections([e.id]),
    },
    selected: e.id === selectedEdge,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    style: {
      stroke: e.id === selectedEdge ? "#006be2" : "#7b8ba1",
      strokeWidth: 1.5,
    },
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
    setKeyboardFocusedEdge(null);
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
        const edge = target.closest<SVGElement>(".react-flow__edge");
        const connectionTools = target.closest<HTMLElement>(
          ".connection-delete-toolbar",
        );
        setKeyboardFocusedEdge(
          target.matches(":focus-visible")
            ? edge?.dataset.id || connectionTools?.dataset.edgeId || null
            : null,
        );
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
        ) {
          setKeyboardFocusedNode(null);
          setKeyboardFocusedEdge(null);
        }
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
      <ReactFlow<FlowNode, CanvasConnectionEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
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
        onMoveStart={(event) => {
          if (event) setSelector(null);
        }}
        onConnectStart={() => setSelector(null)}
        onConnectEnd={(event, state) => {
          if (
            readOnly ||
            state.isValid ||
            state.fromHandle?.type !== "source" ||
            !state.fromNode ||
            state.toNode ||
            !state.fromHandle.id
          )
            return;
          const point =
            "changedTouches" in event ? event.changedTouches[0] : event;
          if (!point || event.type.includes("cancel")) return;
          const under = document.elementFromPoint(point.clientX, point.clientY);
          if (
            under?.closest(".react-flow__node") ||
            !workspace.current?.contains(under)
          )
            return;
          openSelector(state.fromNode.id, state.fromHandle.id, {
            x: point.clientX,
            y: point.clientY,
          });
        }}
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
      {selector && (
        <>
          <svg className="canvas-pending-edge" aria-hidden="true">
            <path
              d={`M ${selector.fromX} ${selector.fromY} C ${selector.fromX + 80} ${selector.fromY}, ${selector.x - 80} ${selector.y + 24}, ${selector.x} ${selector.y + 24}`}
            />
          </svg>
          <div
            ref={selectorMenu}
            className="canvas-next-selector"
            role="dialog"
            aria-label="Choose next step"
            style={{ left: selector.x, top: selector.y }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                workspace.current
                  ?.querySelector<HTMLElement>(
                    `.react-flow__handle.source[data-nodeid="${selector.source}"][data-handleid="${selector.handle}"]`,
                  )
                  ?.focus();
                setSelector(null);
              }
            }}
          >
            <button
              type="button"
              onClick={() => {
                onAddMessage(
                  selector.source,
                  selector.handle,
                  selector.position,
                );
                setSelector(null);
              }}
            >
              <Icon name="plus" size={16} />
              {a.platform === "facebook" ? "Messenger" : "Instagram message"}
            </button>
            <label>
              Connect an existing message
              <Select
                aria-label="Connect existing message"
                defaultValue=""
                onValueChange={(value) => {
                  if (!value) return;
                  connect({
                    source: selector.source,
                    sourceHandle: selector.handle,
                    target: value,
                    targetHandle: null,
                  });
                  setSelector(null);
                }}
              >
                <SelectItem value="">Choose a message</SelectItem>
                {graph.nodes
                  .filter((node) =>
                    validConnection({
                      source: selector.source,
                      sourceHandle: selector.handle,
                      target: node.id,
                      targetHandle: null,
                    }),
                  )
                  .map((node) => (
                    <SelectItem key={node.id} value={node.id}>
                      {node.label}
                    </SelectItem>
                  ))}
              </Select>
            </label>
            <button
              type="button"
              className="canvas-selector-cancel"
              onClick={() => setSelector(null)}
            >
              Cancel
            </button>
          </div>
        </>
      )}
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
