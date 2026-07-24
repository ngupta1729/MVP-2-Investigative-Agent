import {
  dataObjectName,
  laneName,
  type DataObject,
  type GatewayType,
  type ProcessEdge,
  type ProcessGraph,
  type ProcessNode,
  type TaskType,
} from "./graph";

/** Assigns each node a (layer, position-within-layer) via a simple topological layering, purely from edge topology — used for x/horizontal placement everywhere (export layouts and the on-screen canvas). */
export function computeLayers(graph: ProcessGraph): Map<string, { layer: number; index: number }> {
  const incoming = new Map<string, number>();
  for (const node of graph.nodes) incoming.set(node.id, 0);
  for (const edge of graph.edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }

  const layerOf = new Map<string, number>();
  let frontier = graph.nodes.filter((n) => (incoming.get(n.id) ?? 0) === 0).map((n) => n.id);
  const visited = new Set<string>();
  let layer = 0;

  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      if (visited.has(id)) continue;
      visited.add(id);
      layerOf.set(id, layer);
      for (const edge of graph.edges) {
        if (edge.source === id && !visited.has(edge.target)) next.push(edge.target);
      }
    }
    frontier = next;
    layer += 1;
  }

  // Anything left (e.g. a cycle) goes in a trailing layer so export never drops a node.
  for (const node of graph.nodes) {
    if (!layerOf.has(node.id)) layerOf.set(node.id, layer);
  }

  const perLayerCount = new Map<number, number>();
  const result = new Map<string, { layer: number; index: number }>();
  for (const node of graph.nodes) {
    const l = layerOf.get(node.id) ?? 0;
    const index = perLayerCount.get(l) ?? 0;
    perLayerCount.set(l, index + 1);
    result.set(node.id, { layer: l, index });
  }
  return result;
}

export const LANE_HEIGHT = 160;

/** Row index of each lane, in declaration order — the vertical band a node's y-position comes from. */
export function laneRowIndex(graph: ProcessGraph): Map<string, number> {
  const order = new Map<string, number>();
  graph.lanes.forEach((l, i) => order.set(l.id, i));
  return order;
}

/**
 * x from topological layer, y from the node's lane — this is what makes a
 * lane a real layout concept (a swimlane band) instead of just a label.
 * Multiple nodes sharing both a lane and a layer stack with a small offset
 * instead of overlapping.
 */
export function computeLanePositions(graph: ProcessGraph): Map<string, { x: number; y: number }> {
  const layers = computeLayers(graph);
  const rows = laneRowIndex(graph);
  const stackCount = new Map<string, number>();
  const positions = new Map<string, { x: number; y: number }>();

  for (const node of graph.nodes) {
    const { layer } = layers.get(node.id) ?? { layer: 0, index: 0 };
    const row = rows.get(node.lane) ?? 0;
    const key = `${node.lane}|${layer}`;
    const stack = stackCount.get(key) ?? 0;
    stackCount.set(key, stack + 1);
    positions.set(node.id, { x: layer * 240, y: row * LANE_HEIGHT + stack * 90 + 40 });
  }
  return positions;
}

/** Edges sharing a condition fire together as one branch; edges with distinct conditions are the real alternatives. An edge with no condition is its own singleton branch. */
function groupBranchesByCondition(edges: ProcessEdge[]): ProcessEdge[][] {
  const groups = new Map<string, ProcessEdge[]>();
  for (const edge of edges) {
    const key = edge.condition ?? `__unlabeled_${edge.id}`;
    const list = groups.get(key) ?? [];
    list.push(edge);
    groups.set(key, list);
  }
  return Array.from(groups.values());
}

/** Gateways that pick among branches by condition — as opposed to "parallel" (every branch fires) or "event_based" (whichever event happens first, not condition-driven). */
function isConditionGateway(node: ProcessNode): boolean {
  return node.kind === "gateway" && (node.gatewayType === "exclusive" || node.gatewayType === "inclusive");
}

// ---------------------------------------------------------------------------
// n8n
// ---------------------------------------------------------------------------

function n8nNodeType(node: ProcessNode, branchGroupCount: number): string {
  switch (node.kind) {
    case "start_event":
      if (node.trigger === "message") return "n8n-nodes-base.webhook";
      if (node.trigger === "timer") return "n8n-nodes-base.scheduleTrigger";
      return "n8n-nodes-base.manualTrigger";
    case "end_event":
      return node.result === "error" ? "n8n-nodes-base.stopAndError" : "n8n-nodes-base.noOp";
    case "intermediate_event":
      // A caught timer is exactly n8n's Wait node; everything else has no real n8n equivalent.
      return node.eventType === "timer" && node.direction === "catch"
        ? "n8n-nodes-base.wait"
        : "n8n-nodes-base.noOp";
    case "task":
      // No granularity in the schema for which specific system a service/script task calls,
      // so every task type is a placeholder — same honest gap as before, documented in notes.
      return "n8n-nodes-base.noOp";
    case "gateway":
      if (node.gatewayType === "parallel") return "n8n-nodes-base.noOp";
      if (node.gatewayType === "exclusive" || node.gatewayType === "inclusive") {
        return branchGroupCount > 2 ? "n8n-nodes-base.switch" : "n8n-nodes-base.if";
      }
      return "n8n-nodes-base.noOp"; // event_based: no n8n equivalent
  }
}

function n8nNodeNotes(node: ProcessNode, graph: ProcessGraph): string {
  const parts: string[] = [`Lane: ${laneName(node.lane, graph)}`];
  if (node.description) parts.push(node.description);
  switch (node.kind) {
    case "task":
      parts.push(`Task type: ${node.taskType}`);
      if (node.performedBy) parts.push(`Performed by: ${node.performedBy}`);
      if (node.reads.length > 0) {
        parts.push(`Reads: ${node.reads.map((id) => dataObjectName(id, graph)).join(", ")}`);
      }
      if (node.writes.length > 0) {
        parts.push(`Writes: ${node.writes.map((id) => dataObjectName(id, graph)).join(", ")}`);
      }
      break;
    case "start_event":
      parts.push(`Trigger: ${node.trigger}`);
      if (node.triggerDetail) parts.push(node.triggerDetail);
      break;
    case "end_event":
      parts.push(`Result: ${node.result}`);
      if (node.resultDetail) parts.push(node.resultDetail);
      break;
    case "intermediate_event":
      parts.push(`${node.direction} ${node.eventType}`);
      if (node.detail) parts.push(node.detail);
      break;
    case "gateway":
      parts.push(`Gateway: ${node.gatewayType}`);
      break;
  }
  return parts.join(" | ");
}

export function toN8nWorkflow(graph: ProcessGraph, name = "Process Workflow") {
  const layout = computeLayers(graph);
  const nameById = new Map(graph.nodes.map((n) => [n.id, n.label || n.id]));

  const outgoingByNode = new Map<string, ProcessEdge[]>();
  for (const edge of graph.edges) {
    const list = outgoingByNode.get(edge.source) ?? [];
    list.push(edge);
    outgoingByNode.set(edge.source, list);
  }

  const nodes = graph.nodes.map((node) => {
    const pos = layout.get(node.id) ?? { layer: 0, index: 0 };
    const outgoing = outgoingByNode.get(node.id) ?? [];
    const branchCount = isConditionGateway(node)
      ? groupBranchesByCondition(outgoing).length
      : outgoing.length;
    return {
      id: node.id,
      name: node.label || node.id,
      type: n8nNodeType(node, branchCount),
      typeVersion: 1,
      position: [pos.layer * 260, pos.index * 160],
      parameters: { notes: n8nNodeNotes(node, graph) },
    };
  });

  const connections: Record<string, { main: { node: string; type: "main"; index: number }[][] }> = {};

  for (const node of graph.nodes) {
    const outgoing = outgoingByNode.get(node.id);
    if (!outgoing || outgoing.length === 0) continue;
    const sourceName = nameById.get(node.id) ?? node.id;

    if (isConditionGateway(node)) {
      // One n8n output per branch *group* — edges sharing a condition land in the same
      // output (they fire together), distinct conditions get distinct outputs.
      const groups = groupBranchesByCondition(outgoing);
      const branches: { node: string; type: "main"; index: number }[][] = groups.map((group) =>
        group.map((edge) => ({
          node: nameById.get(edge.target) ?? edge.target,
          type: "main" as const,
          index: 0,
        })),
      );
      connections[sourceName] = { main: branches };
    } else {
      // Parallel gateways and every non-gateway node: a single output fanning out to every
      // target, which n8n already executes as parallel branches.
      connections[sourceName] = {
        main: [
          outgoing.map((edge) => ({
            node: nameById.get(edge.target) ?? edge.target,
            type: "main" as const,
            index: 0,
          })),
        ],
      };
    }
  }

  return { name, nodes, connections, active: false, settings: {} };
}

// ---------------------------------------------------------------------------
// BPMN
// ---------------------------------------------------------------------------

function xmlEscape(value: string | undefined | null): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const TASK_TAG: Record<TaskType, string> = {
  user: "userTask",
  service: "serviceTask",
  send: "sendTask",
  receive: "receiveTask",
  manual: "manualTask",
  script: "scriptTask",
  business_rule: "businessRuleTask",
};

const GATEWAY_TAG: Record<GatewayType, string> = {
  exclusive: "exclusiveGateway",
  parallel: "parallelGateway",
  inclusive: "inclusiveGateway",
  event_based: "eventBasedGateway",
};

const EVENT_DEFINITION_TAG: Record<string, string> = {
  message: "messageEventDefinition",
  timer: "timerEventDefinition",
  signal: "signalEventDefinition",
  error: "errorEventDefinition",
  escalation: "escalationEventDefinition",
  conditional: "conditionalEventDefinition",
  terminate: "terminateEventDefinition",
};

function bpmnTag(node: ProcessNode): string {
  switch (node.kind) {
    case "start_event":
      return "startEvent";
    case "end_event":
      return "endEvent";
    case "intermediate_event":
      return node.direction === "catch" ? "intermediateCatchEvent" : "intermediateThrowEvent";
    case "task":
      return TASK_TAG[node.taskType];
    case "gateway":
      return GATEWAY_TAG[node.gatewayType];
  }
}

function bpmnEventDefinitionXml(node: ProcessNode): string {
  const eventTypeValue =
    node.kind === "start_event" ? node.trigger : node.kind === "end_event" ? node.result : node.kind === "intermediate_event" ? node.eventType : undefined;
  if (!eventTypeValue) return "";
  const tag = EVENT_DEFINITION_TAG[eventTypeValue];
  return tag ? `      <bpmn:${tag} />\n` : "";
}

/**
 * BPMN has no construct for "these edges out of a condition gateway fire
 * together" — an exclusive/inclusive gateway is defined as taking exactly
 * one (or, for inclusive, an independently-evaluated set of) outgoing flows
 * per condition. Where multiple edges share a condition (multiple actions
 * meant to happen together under one branch), this inserts a synthesized
 * parallel gateway: the single labeled flow goes to the split, which then
 * fans out to every action — keeping the export spec-valid.
 */
function augmentForBpmnParallelSplits(graph: ProcessGraph): ProcessGraph {
  const nodes: ProcessNode[] = [];
  const edges: ProcessEdge[] = [];

  for (const node of graph.nodes) {
    nodes.push(node);
    const outgoing = graph.edges.filter((e) => e.source === node.id);

    if (!isConditionGateway(node)) {
      edges.push(...outgoing);
      continue;
    }

    for (const group of groupBranchesByCondition(outgoing)) {
      if (group.length === 1) {
        edges.push(group[0]);
        continue;
      }
      const condition = group[0].condition ?? "branch";
      const splitId = `${node.id}__split__${condition.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}`;
      nodes.push({
        id: splitId,
        kind: "gateway",
        gatewayType: "parallel",
        label: condition,
        lane: node.lane,
      });
      edges.push({ id: `${node.id}->${splitId}`, source: node.id, target: splitId, condition, isDefault: null });
      for (const edge of group) {
        edges.push({ id: edge.id, source: splitId, target: edge.target, condition: null, isDefault: null });
      }
    }
  }

  return { nodes, edges, lanes: graph.lanes, dataObjects: graph.dataObjects };
}

export function toBpmnXml(graph: ProcessGraph, processName = "Process"): string {
  const augmented = augmentForBpmnParallelSplits(graph);
  const positions = computeLanePositions(augmented);
  const processId = "Process_1";

  const laneSetXml =
    augmented.lanes.length === 0
      ? ""
      : `    <bpmn:laneSet id="LaneSet_1">\n${augmented.lanes
          .map((lane) => {
            const refs = augmented.nodes
              .filter((n) => n.lane === lane.id)
              .map((n) => `        <bpmn:flowNodeRef>${xmlEscape(n.id)}</bpmn:flowNodeRef>`)
              .join("\n");
            return `      <bpmn:lane id="${xmlEscape(lane.id)}" name="${xmlEscape(lane.name)}">\n${refs}\n      </bpmn:lane>`;
          })
          .join("\n")}\n    </bpmn:laneSet>\n`;

  const dataStoreRefsXml = augmented.dataObjects
    .filter((d) => d.isDataStore)
    .map((d) => `    <bpmn:dataStoreReference id="${xmlEscape(d.id)}" name="${xmlEscape(d.name)}" />`)
    .join("\n");

  const flowElements = augmented.nodes
    .map((node) => {
      const tag = bpmnTag(node);
      const outgoing = augmented.edges.filter((e) => e.source === node.id);
      const incoming = augmented.edges.filter((e) => e.target === node.id);

      const docParts: string[] = [];
      if (node.kind === "task") {
        docParts.push(`Task type: ${node.taskType}`);
        if (node.performedBy) docParts.push(`Performed by: ${node.performedBy}`);
        if (node.reads.length > 0) {
          docParts.push(`Reads: ${node.reads.map((id) => dataObjectName(id, augmented)).join(", ")}`);
        }
        if (node.writes.length > 0) {
          docParts.push(`Writes: ${node.writes.map((id) => dataObjectName(id, augmented)).join(", ")}`);
        }
      }
      if (node.description) docParts.push(node.description);
      const documentation =
        docParts.length > 0
          ? `      <bpmn:documentation>${xmlEscape(docParts.join(" | "))}</bpmn:documentation>\n`
          : "";

      const eventDef = bpmnEventDefinitionXml(node);
      const refs = [
        ...incoming.map((e) => `      <bpmn:incoming>${xmlEscape(e.id)}</bpmn:incoming>`),
        ...outgoing.map((e) => `      <bpmn:outgoing>${xmlEscape(e.id)}</bpmn:outgoing>`),
      ].join("\n");

      return `    <bpmn:${tag} id="${xmlEscape(node.id)}" name="${xmlEscape(node.label)}">\n${documentation}${refs ? refs + "\n" : ""}${eventDef}    </bpmn:${tag}>`;
    })
    .join("\n");

  const sequenceFlows = augmented.edges
    .map(
      (edge) =>
        `    <bpmn:sequenceFlow id="${xmlEscape(edge.id)}" sourceRef="${xmlEscape(edge.source)}" targetRef="${xmlEscape(edge.target)}"${edge.condition ? ` name="${xmlEscape(edge.condition)}"` : ""} />`,
    )
    .join("\n");

  const isGatewayTag = (tag: string) =>
    tag === "exclusiveGateway" || tag === "parallelGateway" || tag === "inclusiveGateway" || tag === "eventBasedGateway";
  const isEventTag = (tag: string) =>
    tag === "startEvent" || tag === "endEvent" || tag === "intermediateCatchEvent" || tag === "intermediateThrowEvent";

  const laneMaxX = Math.max(300, ...Array.from(positions.values()).map((p) => p.x)) + 300;

  const laneShapes = augmented.lanes
    .map((lane, i) => {
      const y = 20 + i * 160;
      return `      <bpmndi:BPMNShape id="${xmlEscape(lane.id)}_di" bpmnElement="${xmlEscape(lane.id)}" isHorizontal="true">\n        <dc:Bounds x="60" y="${y}" width="${laneMaxX}" height="160" />\n      </bpmndi:BPMNShape>`;
    })
    .join("\n");

  const nodeShapes = augmented.nodes
    .map((node) => {
      const pos = positions.get(node.id) ?? { x: 0, y: 0 };
      const x = 150 + pos.x;
      const y = 20 + pos.y;
      const tag = bpmnTag(node);
      const w = isGatewayTag(tag) ? 50 : isEventTag(tag) ? 40 : 100;
      const h = isGatewayTag(tag) || isEventTag(tag) ? 50 : 80;
      return `      <bpmndi:BPMNShape id="${xmlEscape(node.id)}_di" bpmnElement="${xmlEscape(node.id)}">\n        <dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}" />\n      </bpmndi:BPMNShape>`;
    })
    .join("\n");

  const nodeById = new Map(augmented.nodes.map((n) => [n.id, n]));
  const edgeDi = augmented.edges
    .map((edge) => {
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      const sPos = (source && positions.get(source.id)) ?? { x: 0, y: 0 };
      const tPos = (target && positions.get(target.id)) ?? { x: 0, y: 0 };
      const x1 = 150 + sPos.x + 100;
      const y1 = 20 + sPos.y + 40;
      const x2 = 150 + tPos.x;
      const y2 = 20 + tPos.y + 40;
      return `      <bpmndi:BPMNEdge id="${xmlEscape(edge.id)}_di" bpmnElement="${xmlEscape(edge.id)}">\n        <di:waypoint x="${x1}" y="${y1}" />\n        <di:waypoint x="${x2}" y="${y2}" />\n      </bpmndi:BPMNEdge>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                   xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                   xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                   xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
                   id="Definitions_1"
                   targetNamespace="http://process-os.local/bpmn">
  <bpmn:process id="${processId}" name="${xmlEscape(processName)}" isExecutable="false">
${laneSetXml}${flowElements}
${sequenceFlows}
${dataStoreRefsXml}
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${processId}">
${laneShapes}
${nodeShapes}
${edgeDi}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;
}

// ---------------------------------------------------------------------------
// Mermaid
// ---------------------------------------------------------------------------

function mermaidLabel(node: ProcessNode, graph: ProcessGraph): string {
  const label = node.label.replace(/"/g, "'");
  return `${label} (${laneName(node.lane, graph)})`;
}

function mermaidShape(node: ProcessNode, graph: ProcessGraph): string {
  const label = mermaidLabel(node, graph);
  switch (node.kind) {
    case "start_event":
      return `((${label}))`;
    case "end_event":
      // Double circle — the same "thick/double ring" convention BPMN itself uses for ends.
      return `(((${label})))`;
    case "intermediate_event":
      return `>${label}]`;
    case "task":
      return `[${label}]`;
    case "gateway":
      return node.gatewayType === "parallel" ? `{{${label}}}` : `{${label}}`;
  }
}

export function toMermaid(graph: ProcessGraph): string {
  const lines = ["flowchart TD"];

  for (const node of graph.nodes) {
    lines.push(`  ${node.id}${mermaidShape(node, graph)}`);
  }
  for (const edge of graph.edges) {
    lines.push(`  ${edge.source} -->${edge.condition ? `|${edge.condition}|` : ""} ${edge.target}`);
  }

  const dataObjectById = new Map<string, DataObject>(graph.dataObjects.map((d) => [d.id, d]));
  const dataStores = graph.dataObjects.filter((d) => d.isDataStore);
  for (const store of dataStores) {
    lines.push(`  ${store.id}[("${store.name.replace(/"/g, "'")}")]`);
  }
  for (const node of graph.nodes) {
    if (node.kind !== "task") continue;
    for (const id of node.reads) {
      if (dataObjectById.get(id)?.isDataStore) lines.push(`  ${id} -.reads.-> ${node.id}`);
    }
    for (const id of node.writes) {
      if (dataObjectById.get(id)?.isDataStore) lines.push(`  ${node.id} -.writes.-> ${id}`);
    }
  }

  return lines.join("\n");
}
