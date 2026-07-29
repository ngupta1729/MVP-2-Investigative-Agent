"use client";

import { useEffect, useMemo } from "react";
import dagre from "@dagrejs/dagre";
import {
  ReactFlow,
  Background,
  Controls,
  Panel,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  MarkerType,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { EnterpriseGraph } from "@/lib/ontology";

/**
 * Visual graph for the enterprise ontology fixture. Reuses the React Flow
 * setup from src/components/GraphCanvas.tsx (the original MVI's process
 * diagram) but is a separate component since this graph has no lanes/BPMN
 * shapes.
 *
 * Readability decisions, each a direct response to feedback on earlier
 * versions:
 * - Layout comes from a single dagre pass over every entity, all rendered
 *   as the same-size detail card. An earlier version collapsed
 *   not-currently-relevant entities into small dots to reduce clutter, but
 *   mixing two very different node sizes in one dagre pass produced cramped
 *   spacing, overlapping labels, and messy edges — worse than the clutter it
 *   was meant to fix. Every entity is now a card; irrelevant ones are simply
 *   dimmed, not resized or repositioned into a separate zone.
 * - A proposed relationship whose entity isn't in the graph yet (e.g. new
 *   evidence naming a team/system not yet modeled) still needs to be visible
 *   as new evidence, not silently dropped — it renders as a dashed,
 *   clearly-labeled "proposed" card, the same size as every other node, so
 *   it reads as "new evidence" rather than a second class of shape.
 */

const TYPE_COLOR: Record<string, string> = {
  Application: "#0ea5e9",
  Process: "#22c55e",
  Team: "#a855f7",
};

const NODE_WIDTH = 170;
const NODE_HEIGHT = 56;

type EntityNodeData = {
  name: string;
  type: string;
  highlighted: boolean;
  dimmed: boolean;
  proposed: boolean;
};

function EntityNode({ data }: NodeProps) {
  const { name, type, highlighted, dimmed, proposed } = data as unknown as EntityNodeData;
  const knownColor = TYPE_COLOR[type];
  // A proposed entity with a classified type (read from the evidence text,
  // not guessed) gets that type's real color; only a genuinely Unknown type
  // falls back to amber.
  const color = proposed ? knownColor ?? "#d97706" : knownColor ?? "#6b7280";

  return (
    <div
      style={{
        background: proposed ? "#fffbeb" : "white",
        border: `2px ${proposed ? "dashed" : "solid"} ${color}`,
        borderRadius: 8,
        padding: "8px 14px",
        minWidth: NODE_WIDTH,
        textAlign: "center",
        opacity: dimmed ? 0.4 : 1,
        boxShadow: highlighted ? `0 0 0 3px ${color}66` : "none",
      }}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
      <div style={{ fontSize: 12, fontWeight: 600 }}>{name}</div>
      <div style={{ fontSize: 10, color: "#6b7280", marginTop: 2 }}>
        {proposed ? `${type} · new evidence, not in graph yet` : type}
      </div>
      <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
    </div>
  );
}

const nodeTypes = { entity: EntityNode };

export type ProposedEntityType = "Application" | "Process" | "Team" | "Unknown";

export interface CandidateRelationship {
  source_entity: string;
  source_entity_type: ProposedEntityType;
  relationship_type: string;
  target_entity: string;
  target_entity_type: ProposedEntityType;
}

interface Props {
  graph: EnterpriseGraph;
  /** Relationship ids the current answer actually relied on — drawn as solid highlighted edges. */
  highlightedRelationshipIds?: string[];
  /** Newly proposed (unconfirmed) relationships from the current answer — drawn dashed/amber, only when both endpoints already exist in the graph. */
  candidateRelationships?: CandidateRelationship[];
}

function computeDagreLayout(
  nodesIn: { id: string; width: number; height: number }[],
  edgesIn: { source: string; target: string }[],
): { positions: Map<string, { x: number; y: number }>; height: number } {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "LR", nodesep: 36, ranksep: 110 });
  g.setDefaultEdgeLabel(() => ({}));
  nodesIn.forEach((n) => g.setNode(n.id, { width: n.width, height: n.height }));
  edgesIn.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  const positions = new Map<string, { x: number; y: number }>();
  let maxY = 0;
  nodesIn.forEach((n) => {
    const pos = g.node(n.id);
    // dagre gives center coordinates; React Flow wants top-left.
    positions.set(n.id, { x: pos.x - n.width / 2, y: pos.y - n.height / 2 });
    maxY = Math.max(maxY, pos.y + n.height / 2);
  });
  return { positions, height: maxY };
}

export function OntologyGraphCanvas({
  graph,
  highlightedRelationshipIds = [],
  candidateRelationships = [],
}: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const entityByName = useMemo(() => {
    const map = new Map<string, string>();
    graph.entities.forEach((e) => map.set(e.name.toLowerCase(), e.id));
    return map;
  }, [graph.entities]);

  const hasActiveAnswer = highlightedRelationshipIds.length > 0 || candidateRelationships.length > 0;

  useEffect(() => {
    const highlightedEntityIds = new Set<string>();
    graph.relationships
      .filter((r) => highlightedRelationshipIds.includes(r.id))
      .forEach((r) => {
        highlightedEntityIds.add(r.source);
        highlightedEntityIds.add(r.target);
      });

    // Resolve each candidate's endpoints against real entities by name. If an
    // endpoint doesn't match anything in the graph yet, it still needs to be
    // visible as new evidence — give it a synthetic id and render it as a
    // dashed "proposed" card rather than dropping it silently. The model
    // classifies each endpoint's type from the evidence text itself (see
    // prompts/investigation_agent_prompt.txt rule 6), so the proposed card
    // can still say Application/Process/Team instead of just "unknown".
    const proposedEntities = new Map<string, { id: string; type: ProposedEntityType }>();
    function resolveEndpoint(name: string, entityType: ProposedEntityType): string {
      const existing = entityByName.get(name.toLowerCase());
      if (existing) return existing;
      const key = name.toLowerCase();
      const current = proposedEntities.get(key);
      if (!current) {
        proposedEntities.set(key, { id: `__proposed__${proposedEntities.size}`, type: entityType });
      } else if (current.type === "Unknown" && entityType !== "Unknown") {
        current.type = entityType;
      }
      return proposedEntities.get(key)!.id;
    }

    const resolvedCandidates = candidateRelationships.map((c) => ({
      ...c,
      sourceId: resolveEndpoint(c.source_entity, c.source_entity_type),
      targetId: resolveEndpoint(c.target_entity, c.target_entity_type),
    }));

    const candidateEntityIds = new Set<string>();
    resolvedCandidates.forEach((c) => {
      candidateEntityIds.add(c.sourceId);
      candidateEntityIds.add(c.targetId);
    });

    const relevantEntityIds = new Set([...highlightedEntityIds, ...candidateEntityIds]);

    // One dagre pass over every entity in the graph plus any proposed
    // (not-yet-modeled) entities, all the same size — no mixing of node
    // sizes, which is what produced messy spacing before. Entities not part
    // of the current answer are dimmed in place, not moved to a separate
    // zone.
    const proposedNodeList = [...proposedEntities.entries()].map(([name, { id, type }]) => ({ id, name, type }));
    const nodesIn = [
      ...graph.entities.map((e) => ({ id: e.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
      ...proposedNodeList.map((p) => ({ id: p.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
    ];
    const edgesIn = [
      ...graph.relationships.map((r) => ({ source: r.source, target: r.target })),
      ...resolvedCandidates.map((c) => ({ source: c.sourceId, target: c.targetId })),
    ];
    const { positions } = computeDagreLayout(nodesIn, edgesIn);

    const entityNodes: Node[] = [
      ...graph.entities.map((e) => {
        const dimmed = hasActiveAnswer && !relevantEntityIds.has(e.id);
        return {
          id: e.id,
          type: "entity",
          position: positions.get(e.id) ?? { x: 0, y: 0 },
          draggable: false,
          data: {
            name: e.name,
            type: e.type,
            highlighted: highlightedEntityIds.has(e.id),
            dimmed,
            proposed: false,
          } satisfies EntityNodeData,
        };
      }),
      ...proposedNodeList.map((p) => ({
        id: p.id,
        type: "entity",
        position: positions.get(p.id) ?? { x: 0, y: 0 },
        draggable: false,
        data: {
          name: p.name,
          type: p.type,
          highlighted: false,
          dimmed: false,
          proposed: true,
        } satisfies EntityNodeData,
      })),
    ];

    const knownEdges: Edge[] = graph.relationships
      .map((r) => {
        const isHighlighted = highlightedRelationshipIds.includes(r.id);
        return {
          id: r.id,
          source: r.source,
          target: r.target,
          label: isHighlighted ? r.type : r.type,
          animated: isHighlighted,
          style: { stroke: isHighlighted ? "#2563eb" : "#cbd5e1", strokeWidth: isHighlighted ? 2.5 : 1 },
          labelStyle: { fontSize: 10, fill: isHighlighted ? "#2563eb" : "#94a3b8", fontWeight: isHighlighted ? 600 : 400 },
          markerEnd: { type: MarkerType.ArrowClosed, color: isHighlighted ? "#2563eb" : "#cbd5e1" },
        };
      });

    const candidateEdges: Edge[] = resolvedCandidates.map((c, i) => ({
      id: `__candidate__${i}`,
      source: c.sourceId,
      target: c.targetId,
      label: `${c.relationship_type} (proposed)`,
      style: { stroke: "#d97706", strokeWidth: 2, strokeDasharray: "5 4" },
      labelStyle: { fontSize: 10, fill: "#d97706", fontWeight: 600 },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#d97706" },
    }));

    setNodes(entityNodes);
    setEdges([...knownEdges, ...candidateEdges]);
  }, [graph, highlightedRelationshipIds, candidateRelationships, entityByName, hasActiveAnswer, setNodes, setEdges]);

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.25 }}
      >
        <Background />
        <Controls />
        <Panel
          position="top-left"
          className="rounded border bg-white/95 px-2.5 py-2 text-[10px] leading-tight text-gray-600 shadow-sm"
        >
          <div className="mb-1 font-semibold text-gray-700">Legend</div>
          {(Object.entries(TYPE_COLOR) as [string, string][]).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5 py-0.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
              {type}
            </div>
          ))}
          <div className="mt-1 flex items-center gap-1.5 border-t pt-1">
            <span className="inline-block h-0.5 w-4 bg-blue-600" /> used in this answer
          </div>
          <div className="flex items-center gap-1.5 py-0.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-amber-600" /> proposed candidate
          </div>
          <div className="flex items-center gap-1.5 py-0.5">
            <span className="inline-block h-2 w-3 rounded-sm border border-dashed border-amber-600 bg-amber-50" /> new entity, not yet in graph
          </div>
          {hasActiveAnswer && (
            <div className="mt-1 border-t pt-1 text-gray-400">Dimmed = known, not used in this answer</div>
          )}
        </Panel>
      </ReactFlow>
    </div>
  );
}
