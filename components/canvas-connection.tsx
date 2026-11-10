"use client";
import { memo, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  BaseEdge,
  EdgeToolbar,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { Icon } from "./icons";

export type CanvasConnectionEdge = Edge<
  {
    readOnly: boolean;
    mobile: boolean;
    keyboardFocused: boolean;
    description: string;
    onDelete: () => void;
  },
  "connection"
>;

export default memo(function CanvasConnection({
  id,
  data,
  selected,
  markerEnd,
  style,
  ...position
}: EdgeProps<CanvasConnectionEdge>) {
  const [hovered, setHovered] = useState(false),
    [focused, setFocused] = useState(false),
    [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const { screenToFlowPosition } = useReactFlow();
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [path, x, y] = getBezierPath(position);
  const anchor =
    pointer && (hovered || (data?.mobile && selected)) ? pointer : { x, y };
  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setHovered(true);
  };
  const isSameControl = (target: EventTarget | null) =>
    target instanceof Element &&
    target
      .closest("[data-connection-control]")
      ?.getAttribute("data-edge-id") === id;
  const hide = (event: PointerEvent) => {
    if (isSameControl(event.relatedTarget)) return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setHovered(false), 200);
  };
  const enterConnection = (event: PointerEvent<SVGGElement>) => {
    if (!isSameControl(event.relatedTarget))
      setPointer(
        screenToFlowPosition(
          { x: event.clientX, y: event.clientY },
          { snapToGrid: false },
        ),
      );
    show();
  };
  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );
  return (
    <>
      <g
        data-connection-control=""
        data-edge-id={id}
        onPointerEnter={enterConnection}
        onPointerLeave={hide}
      >
        <BaseEdge
          id={id}
          path={path}
          markerEnd={markerEnd}
          style={style}
          interactionWidth={24}
        />
      </g>
      <EdgeToolbar
        edgeId={id}
        x={anchor.x}
        y={anchor.y}
        alignY="bottom"
        style={{ zIndex: 1001 }}
        isVisible={
          !!data &&
          !data.readOnly &&
          (hovered ||
            focused ||
            data.keyboardFocused ||
            (data.mobile && !!selected))
        }
        className="connection-delete-toolbar nodrag nopan"
        data-edge-id={id}
        data-connection-control=""
        onPointerEnter={show}
        onPointerLeave={hide}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <button
          type="button"
          className="connection-delete-button"
          aria-label={`Delete ${data?.description || "connection"}`}
          title="Delete connection"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            data?.onDelete();
          }}
        >
          <Icon name="trash" size={17} />
        </button>
      </EdgeToolbar>
    </>
  );
});
