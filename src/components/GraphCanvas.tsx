"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ProcessGraph, ProcessNode as PNode } from "@/lib/graph";
import { computeLayers } from "@/lib/export";

const TYPE_COLOR: Record<PNode["type"], string> = {
  event: "#0ea5e9",
  automation: "#22c55e",
  human_task: "#f59e0b",
  decision: "#a855f7",
};

type ShapeNodeData = { label: string; type: PNode["type"] };

function ShapeNode({ data }: NodeProps) {
  const { type, label } = data as ShapeNodeData;
  const color = TYPE_COLOR[type];

  const baseStyle: React.CSSProperties = {
    border: `2px solid ${color}`,
    background: "white",
    padding: "8px 14px",
    fontSize: 12,
    fontWeight: 500,
    minWidth: 120,
    textAlign: "center",
  };

  const shapeStyle: React.CSSProperties =
    type === "event"
      ? { ...baseStyle, borderRadius: 999 }
      : type === "decision"
        ? {
            ...baseStyle,
            transform: "rotate(45deg)",
            width: 90,
            height: 90,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }
        : type === "human_task"
          ? { ...baseStyle, transform: "skewX(-12deg)" }
          : { ...baseStyle, borderRadius: 6 };

  const textStyle: React.CSSProperties =
    type === "decision"
      ? { transform: "rotate(-45deg)", display: "inline-block" }
      : type === "human_task"
        ? { transform: "skewX(12deg)", display: "inline-block" }
        : {};

  return (
    <div style={shapeStyle}>
      <Handle type="target" position={Position.Left} />
      <span style={textStyle}>{label}</span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { process: ShapeNode };

export function GraphCanvas({ graph }: { graph: ProcessGraph }) {
  const layout = useMemo(() => computeLayers(graph), [graph]);

  const nodes: Node[] = useMemo(
    () =>
      graph.nodes.map((n) => {
        const pos = layout.get(n.id) ?? { layer: 0, index: 0 };
        return {
          id: n.id,
          type: "process",
          position: { x: pos.layer * 220, y: pos.index * 140 },
          data: { label: n.label, type: n.type } satisfies ShapeNodeData,
        };
      }),
    [graph, layout],
  );

  const edges: Edge[] = useMemo(
    () =>
      graph.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
      })),
    [graph],
  );

  if (graph.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-gray-400">
        Describe a process in the chat to see it appear here.
      </div>
    );
  }

  return (
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView>
      <Background />
      <Controls />
      <MiniMap />
    </ReactFlow>
  );
}
