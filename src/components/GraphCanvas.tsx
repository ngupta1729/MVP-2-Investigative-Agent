"use client";

import { useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Panel,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ProcessGraph, ProcessNode as PNode } from "@/lib/graph";
import { KIND_LABEL, dataObjectName, laneName } from "@/lib/graph";
import { computeLayers, laneRowIndex, LANE_HEIGHT } from "@/lib/export";

const KIND_COLOR: Record<PNode["kind"], string> = {
  start_event: "#0ea5e9",
  end_event: "#e11d48",
  intermediate_event: "#f59e0b",
  task: "#22c55e",
  gateway: "#a855f7",
};

type ShapeNodeData = {
  label: string;
  kind: PNode["kind"];
  lane: string;
  subtitle: string;
  isParallelGateway: boolean;
};

function ShapeNode({ data, selected }: NodeProps) {
  const { kind, label, subtitle, isParallelGateway } = data as unknown as ShapeNodeData;
  const color = KIND_COLOR[kind];

  const baseStyle: React.CSSProperties = {
    background: "white",
    padding: "8px 14px",
    fontSize: 12,
    fontWeight: 500,
    minWidth: 130,
    textAlign: "center",
    boxShadow: selected ? `0 0 0 3px ${color}55` : "none",
  };

  let shapeStyle: React.CSSProperties;
  let textStyle: React.CSSProperties = {};

  if (kind === "start_event") {
    shapeStyle = { ...baseStyle, border: `2px solid ${color}`, borderRadius: 999 };
  } else if (kind === "intermediate_event") {
    shapeStyle = { ...baseStyle, border: `2px dashed ${color}`, borderRadius: 999 };
  } else if (kind === "end_event") {
    shapeStyle = { ...baseStyle, border: `4px double ${color}`, borderRadius: 999 };
  } else if (kind === "gateway" && isParallelGateway) {
    shapeStyle = {
      ...baseStyle,
      border: `2px solid ${color}`,
      clipPath: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)",
      width: 160,
      minWidth: 0,
      padding: "10px 28px",
    };
  } else if (kind === "gateway") {
    shapeStyle = {
      ...baseStyle,
      border: `2px solid ${color}`,
      transform: "rotate(45deg)",
      width: 92,
      height: 92,
      minWidth: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    };
    textStyle = { transform: "rotate(-45deg)", display: "inline-block" };
  } else {
    // task
    shapeStyle = { ...baseStyle, border: `2px solid ${color}`, borderRadius: 6 };
  }

  return (
    <div style={shapeStyle}>
      <Handle type="target" position={Position.Left} />
      <span style={textStyle}>
        <span>{label}</span>
        {subtitle && (
          <span style={{ display: "block", fontSize: 10, fontWeight: 400, opacity: 0.7, marginTop: 2 }}>
            {subtitle}
          </span>
        )}
      </span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

type LaneBandData = { name: string; laneType: string; width: number };

function LaneBandNode({ data }: NodeProps) {
  const { name, laneType, width } = data as unknown as LaneBandData;
  return (
    <div
      style={{
        width,
        height: LANE_HEIGHT - 12,
        background: "rgba(148,163,184,0.06)",
        border: "1px dashed #d6d3c7",
        borderRadius: 4,
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 6,
          left: 10,
          fontSize: 11,
          fontWeight: 600,
          color: "#6b7280",
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        {name} <span style={{ fontWeight: 400, textTransform: "none" }}>({laneType})</span>
      </div>
    </div>
  );
}

const nodeTypes = { process: ShapeNode, lane_band: LaneBandNode };

function subtitleFor(node: PNode): string {
  switch (node.kind) {
    case "start_event":
      return `start · ${node.trigger}`;
    case "end_event":
      return `end · ${node.result}`;
    case "intermediate_event":
      return `${node.direction} · ${node.eventType}`;
    case "task": {
      const parts: string[] = [node.taskType];
      if (node.performedBy) parts.push(node.performedBy);
      return parts.join(" · ");
    }
    case "gateway":
      return node.gatewayType;
  }
}

type XY = { x: number; y: number };

/**
 * x comes from neighbors already on screen (never recomputed from scratch —
 * this is what keeps a mid-process insertion from shifting the rest of the
 * diagram); y comes from the node's lane row, which is what makes a lane a
 * real layout concept instead of a label. A node with no positioned
 * neighbors at all falls back to the topological layer for x.
 */
function computeNewNodePosition(
  node: PNode,
  graph: ProcessGraph,
  placed: Map<string, XY>,
  freshLayout: Map<string, { layer: number; index: number }>,
  laneRows: Map<string, number>,
): XY {
  const avg = (nums: number[]) => nums.reduce((a, b) => a + b, 0) / nums.length;

  const sourceX = graph.edges
    .filter((e) => e.target === node.id)
    .map((e) => placed.get(e.source)?.x)
    .filter((x): x is number => x !== undefined);
  const targetX = graph.edges
    .filter((e) => e.source === node.id)
    .map((e) => placed.get(e.target)?.x)
    .filter((x): x is number => x !== undefined);

  let x: number;
  if (sourceX.length > 0 && targetX.length > 0) {
    x = avg([...sourceX, ...targetX]);
  } else if (sourceX.length > 0) {
    x = Math.max(...sourceX) + 220;
  } else if (targetX.length > 0) {
    x = Math.min(...targetX) - 220;
  } else {
    x = (freshLayout.get(node.id)?.layer ?? 0) * 220;
  }

  const row = laneRows.get(node.lane) ?? 0;
  const baseY = row * LANE_HEIGHT + 50;
  const crowded = Array.from(placed.entries()).filter(([id, pos]) => {
    const other = graph.nodes.find((n) => n.id === id);
    return other?.lane === node.lane && Math.abs(pos.x - x) < 170;
  }).length;

  return { x, y: baseY + crowded * 70 };
}

export function GraphCanvas({ graph }: { graph: ProcessGraph }) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    const laneRows = laneRowIndex(graph);

    setNodes((prevNodes) => {
      const placed = new Map<string, XY>(
        prevNodes.filter((n) => n.type === "process").map((n) => [n.id, n.position]),
      );
      const freshLayout = computeLayers(graph);

      // Content positions first — lane bands are sized to fit them afterward, not to a
      // guessed fixed width. An oversized fixed-width band throws off fitView's bounding
      // box (it has to zoom out to fit a mostly-empty 4000px rectangle), which is what
      // made the whole canvas render zoomed out to near-illegibility.
      const contentNodes: Node[] = graph.nodes.map((n) => {
        const data = {
          label: n.label,
          kind: n.kind,
          lane: n.lane,
          subtitle: subtitleFor(n),
          isParallelGateway: n.kind === "gateway" && n.gatewayType === "parallel",
        };

        const existingPosition = placed.get(n.id);
        const position =
          existingPosition ?? computeNewNodePosition(n, graph, placed, freshLayout, laneRows);
        if (!existingPosition) placed.set(n.id, position);

        return { id: n.id, type: "process", position, data };
      });

      const maxContentX = Math.max(200, ...Array.from(placed.values()).map((p) => p.x));
      const bandWidth = maxContentX + 320;

      const laneBandNodes: Node[] = graph.lanes.map((lane) => ({
        id: `__lane__${lane.id}`,
        type: "lane_band",
        position: { x: -100, y: (laneRows.get(lane.id) ?? 0) * LANE_HEIGHT },
        width: bandWidth,
        height: LANE_HEIGHT - 12,
        draggable: false,
        selectable: false,
        connectable: false,
        zIndex: -1,
        data: { name: lane.name, laneType: lane.type, width: bandWidth } satisfies LaneBandData,
      }));

      return [...laneBandNodes, ...contentNodes];
    });

    setEdges(
      graph.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.condition ?? undefined })),
    );
  }, [graph, setNodes, setEdges]);

  if (graph.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-gray-400">
        Describe a process in the chat to see it appear here.
      </div>
    );
  }

  const selectedId = nodes.find((n) => n.selected)?.id;
  const selectedNode = selectedId ? graph.nodes.find((n) => n.id === selectedId) : undefined;

  function clearSelection() {
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
  }

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onPaneClick={clearSelection}
        nodeTypes={nodeTypes}
        fitView
      >
        <Background />
        <Controls />
        <MiniMap />
        <Panel
          position="top-left"
          className="rounded border bg-white/95 px-2.5 py-2 text-[10px] leading-tight text-gray-600 shadow-sm"
        >
          <div className="mb-1 font-semibold text-gray-700">Legend</div>
          {(Object.keys(KIND_LABEL) as PNode["kind"][]).map((k) => (
            <div key={k} className="flex items-center gap-1.5 py-0.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: KIND_COLOR[k] }}
              />
              {KIND_LABEL[k]}
            </div>
          ))}
          <div className="mt-1 border-t pt-1">Solid ring = start · dashed = intermediate</div>
          <div>Double ring = end · diamond/hexagon = gateway</div>
          <div className="mt-1 border-t pt-1 text-gray-400">Rows are lanes · click a node for details</div>
        </Panel>
      </ReactFlow>

      {selectedNode && (
        <div className="absolute right-0 top-0 z-10 h-full w-72 overflow-y-auto border-l bg-white p-4 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold">{selectedNode.label}</h3>
            <button
              onClick={clearSelection}
              aria-label="Close details"
              className="text-gray-400 hover:text-gray-700"
            >
              ×
            </button>
          </div>
          <dl className="mt-3 space-y-3 text-xs">
            <div>
              <dt className="uppercase tracking-wide text-gray-400">Kind</dt>
              <dd className="mt-0.5">{KIND_LABEL[selectedNode.kind]}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-gray-400">Lane</dt>
              <dd className="mt-0.5">{laneName(selectedNode.lane, graph)}</dd>
            </div>

            {selectedNode.kind === "start_event" && (
              <div>
                <dt className="uppercase tracking-wide text-gray-400">Trigger</dt>
                <dd className="mt-0.5">
                  {selectedNode.trigger}
                  {selectedNode.triggerDetail ? ` — ${selectedNode.triggerDetail}` : ""}
                </dd>
              </div>
            )}
            {selectedNode.kind === "end_event" && (
              <div>
                <dt className="uppercase tracking-wide text-gray-400">Result</dt>
                <dd className="mt-0.5">
                  {selectedNode.result}
                  {selectedNode.resultDetail ? ` — ${selectedNode.resultDetail}` : ""}
                </dd>
              </div>
            )}
            {selectedNode.kind === "intermediate_event" && (
              <div>
                <dt className="uppercase tracking-wide text-gray-400">Event</dt>
                <dd className="mt-0.5">
                  {selectedNode.direction} · {selectedNode.eventType}
                  {selectedNode.detail ? ` — ${selectedNode.detail}` : ""}
                </dd>
              </div>
            )}
            {selectedNode.kind === "gateway" && (
              <div>
                <dt className="uppercase tracking-wide text-gray-400">Gateway type</dt>
                <dd className="mt-0.5">{selectedNode.gatewayType}</dd>
              </div>
            )}
            {selectedNode.kind === "task" && (
              <>
                <div>
                  <dt className="uppercase tracking-wide text-gray-400">Task type</dt>
                  <dd className="mt-0.5">{selectedNode.taskType}</dd>
                </div>
                {selectedNode.performedBy && (
                  <div>
                    <dt className="uppercase tracking-wide text-gray-400">Performed by</dt>
                    <dd className="mt-0.5">{selectedNode.performedBy}</dd>
                  </div>
                )}
                {selectedNode.reads.length > 0 && (
                  <div>
                    <dt className="uppercase tracking-wide text-gray-400">Reads</dt>
                    <dd className="mt-0.5">
                      {selectedNode.reads.map((id) => dataObjectName(id, graph)).join(", ")}
                    </dd>
                  </div>
                )}
                {selectedNode.writes.length > 0 && (
                  <div>
                    <dt className="uppercase tracking-wide text-gray-400">Writes</dt>
                    <dd className="mt-0.5">
                      {selectedNode.writes.map((id) => dataObjectName(id, graph)).join(", ")}
                    </dd>
                  </div>
                )}
              </>
            )}

            {selectedNode.description && (
              <div>
                <dt className="uppercase tracking-wide text-gray-400">Description</dt>
                <dd className="mt-0.5">{selectedNode.description}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
