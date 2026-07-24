// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

/**
 * Lanes are for organizational responsibility only — who is accountable,
 * never what system is touched. A system belongs as a DataObject, referenced
 * via a task's reads/writes, not as a lane. Mixing the two axes (discussed
 * at length before this decision) makes lanes proliferate and blurs "who's
 * responsible" with "what's touched" — two different questions a swimlane
 * shouldn't have to answer at once.
 */
export type LaneType = "person" | "role" | "team";

export interface Lane {
  id: string;
  name: string;
  type: LaneType;
}

export interface DataObject {
  id: string;
  name: string;
  /** True = a persistent system of record (Salesforce, Concur). False = transient data in flight. */
  isDataStore: boolean;
}

export type StartTrigger = "none" | "message" | "timer" | "conditional" | "signal";
export type EndResult = "none" | "message" | "error" | "terminate" | "escalation";
export type IntermediateEventType =
  | "timer"
  | "message"
  | "signal"
  | "error"
  | "escalation"
  | "conditional";
export type TaskType =
  | "user"
  | "service"
  | "send"
  | "receive"
  | "manual"
  | "script"
  | "business_rule";
export type GatewayType = "exclusive" | "parallel" | "inclusive" | "event_based";

interface BaseNode {
  id: string;
  label: string;
  description?: string | null;
  /** id of a Lane. Required on every node — this is the structural fix for "who performs
   *  it": there is no valid node without an answer, instead of an optional field a prompt
   *  can talk the model out of filling in. */
  lane: string;
}

export interface StartEventNode extends BaseNode {
  kind: "start_event";
  trigger: StartTrigger;
  triggerDetail?: string | null;
}

export interface EndEventNode extends BaseNode {
  kind: "end_event";
  result: EndResult;
  resultDetail?: string | null;
}

export interface IntermediateEventNode extends BaseNode {
  kind: "intermediate_event";
  eventType: IntermediateEventType;
  direction: "catch" | "throw";
  detail?: string | null;
}

export interface TaskNode extends BaseNode {
  kind: "task";
  taskType: TaskType;
  performedBy?: string | null;
  /** DataObject ids this task reads or writes. */
  reads: string[];
  writes: string[];
}

export interface GatewayNode extends BaseNode {
  kind: "gateway";
  gatewayType: GatewayType;
}

export type ProcessNode =
  | StartEventNode
  | EndEventNode
  | IntermediateEventNode
  | TaskNode
  | GatewayNode;

export interface ProcessEdge {
  id: string;
  source: string;
  target: string;
  /** Guard/condition label for this branch (e.g. "under $500"). */
  condition?: string | null;
  /** True if this is the default/else branch out of an exclusive gateway. */
  isDefault?: boolean | null;
}

export interface ProcessGraph {
  nodes: ProcessNode[];
  edges: ProcessEdge[];
  lanes: Lane[];
  dataObjects: DataObject[];
}

export const emptyGraph: ProcessGraph = { nodes: [], edges: [], lanes: [], dataObjects: [] };

export const KIND_LABEL: Record<ProcessNode["kind"], string> = {
  start_event: "Start event",
  end_event: "End event",
  intermediate_event: "Intermediate event",
  task: "Task",
  gateway: "Gateway",
};

// ---------------------------------------------------------------------------
// Patch engine
// ---------------------------------------------------------------------------

/**
 * Every op is a full object, never a partial diff. Under OpenAI's strict
 * structured-output mode every field in an object must be present (nullable
 * fields stand in for "optional"), which rules out an open-ended "patch"
 * object — so "update" is just "add_* again with the same id," which
 * overwrites. This is also simpler: one op per entity type to add-or-replace,
 * one to remove.
 */
export type GraphPatchOp =
  | { op: "add_node"; node: ProcessNode }
  | { op: "remove_node"; id: string }
  | { op: "add_edge"; edge: ProcessEdge }
  | { op: "remove_edge"; id: string }
  | { op: "add_lane"; lane: Lane }
  | { op: "remove_lane"; id: string }
  | { op: "add_data_object"; dataObject: DataObject }
  | { op: "remove_data_object"; id: string };

export function applyGraphPatch(graph: ProcessGraph, ops: GraphPatchOp[]): ProcessGraph {
  let nodes = [...graph.nodes];
  let edges = [...graph.edges];
  let lanes = [...graph.lanes];
  let dataObjects = [...graph.dataObjects];

  for (const op of ops) {
    switch (op.op) {
      case "add_node": {
        if (!op.node?.id || !op.node?.label || !op.node?.kind || !op.node?.lane) break;
        const idx = nodes.findIndex((n) => n.id === op.node.id);
        if (idx >= 0) nodes[idx] = op.node;
        else nodes.push(op.node);
        break;
      }
      case "remove_node": {
        nodes = nodes.filter((n) => n.id !== op.id);
        edges = edges.filter((e) => e.source !== op.id && e.target !== op.id);
        break;
      }
      case "add_edge": {
        if (!op.edge?.source || !op.edge?.target) break;
        const edge = op.edge.id ? op.edge : { ...op.edge, id: `${op.edge.source}->${op.edge.target}` };
        const idx = edges.findIndex((e) => e.id === edge.id);
        if (idx >= 0) edges[idx] = edge;
        else edges.push(edge);
        break;
      }
      case "remove_edge": {
        edges = edges.filter((e) => e.id !== op.id);
        break;
      }
      case "add_lane": {
        if (!op.lane?.id || !op.lane?.name || !op.lane?.type) break;
        const idx = lanes.findIndex((l) => l.id === op.lane.id);
        if (idx >= 0) lanes[idx] = op.lane;
        else lanes.push(op.lane);
        break;
      }
      case "remove_lane": {
        lanes = lanes.filter((l) => l.id !== op.id);
        break;
      }
      case "add_data_object": {
        if (!op.dataObject?.id || !op.dataObject?.name) break;
        const idx = dataObjects.findIndex((d) => d.id === op.dataObject.id);
        if (idx >= 0) dataObjects[idx] = op.dataObject;
        else dataObjects.push(op.dataObject);
        break;
      }
      case "remove_data_object": {
        dataObjects = dataObjects.filter((d) => d.id !== op.id);
        break;
      }
    }
  }

  return { nodes, edges, lanes, dataObjects };
}

// ---------------------------------------------------------------------------
// Completeness check — computed from the graph, never trusted from the
// model's own claim (same principle as the deterministic change summary
// below: anything checkable gets checked, not taken on faith).
// ---------------------------------------------------------------------------

export interface CompletenessCheck {
  complete: boolean;
  missing: string[];
}

export function checkGraphCompleteness(graph: ProcessGraph): CompletenessCheck {
  const missing: string[] = [];

  if (!graph.nodes.some((n) => n.kind === "start_event")) {
    missing.push("a start event");
  }
  if (!graph.nodes.some((n) => n.kind === "end_event")) {
    missing.push("at least one end event");
  }

  const nodesWithoutLane = graph.nodes.filter((n) => !n.lane);
  if (nodesWithoutLane.length > 0) {
    missing.push(`a lane for: ${nodesWithoutLane.map((n) => n.label).join(", ")}`);
  }

  const laneIds = new Set(graph.lanes.map((l) => l.id));
  const nodesWithUnknownLane = graph.nodes.filter((n) => n.lane && !laneIds.has(n.lane));
  if (nodesWithUnknownLane.length > 0) {
    missing.push(
      `a defined lane (referenced but not declared) for: ${nodesWithUnknownLane.map((n) => n.label).join(", ")}`,
    );
  }

  return { complete: missing.length === 0, missing };
}

// ---------------------------------------------------------------------------
// Deterministic "what changed" summary — built only from the applied patch,
// never from the model's own words.
// ---------------------------------------------------------------------------

export function laneName(laneId: string | undefined | null, graph: ProcessGraph): string {
  if (!laneId) return "unassigned";
  return graph.lanes.find((l) => l.id === laneId)?.name ?? laneId;
}

export function dataObjectName(id: string, graph: ProcessGraph): string {
  return graph.dataObjects.find((d) => d.id === id)?.name ?? id;
}

export function describeNodeKind(node: ProcessNode): string {
  switch (node.kind) {
    case "start_event":
      return `start event — ${node.trigger}`;
    case "end_event":
      return `end event — ${node.result}`;
    case "intermediate_event":
      return `${node.direction} ${node.eventType} event`;
    case "task":
      return `${node.taskType} task`;
    case "gateway":
      return `${node.gatewayType} gateway`;
  }
}

function describeNodeExtras(node: ProcessNode, graph: ProcessGraph): string {
  const extras: string[] = [`lane: ${laneName(node.lane, graph)}`];
  if (node.kind === "task") {
    if (node.performedBy) extras.push(`performed by: ${node.performedBy}`);
    if (node.reads && node.reads.length > 0) {
      extras.push(`reads: ${node.reads.map((id) => dataObjectName(id, graph)).join(", ")}`);
    }
    if (node.writes && node.writes.length > 0) {
      extras.push(`writes: ${node.writes.map((id) => dataObjectName(id, graph)).join(", ")}`);
    }
  }
  return ` [${extras.join(", ")}]`;
}

export function summarizeGraphPatch(
  ops: GraphPatchOp[],
  beforeGraph: ProcessGraph,
  afterGraph: ProcessGraph,
): string {
  const labelOf = (id: string): string =>
    afterGraph.nodes.find((n) => n.id === id)?.label ??
    beforeGraph.nodes.find((n) => n.id === id)?.label ??
    id;

  const addedNodes: string[] = [];
  const removedNodes: string[] = [];
  const connections: string[] = [];
  const addedLanes: string[] = [];
  const removedLanes: string[] = [];
  const addedDataObjects: string[] = [];
  const removedDataObjects: string[] = [];

  for (const op of ops) {
    switch (op.op) {
      case "add_node": {
        if (!op.node?.id || !op.node?.label || !op.node?.kind) break;
        addedNodes.push(
          `${op.node.label} (${describeNodeKind(op.node)})${describeNodeExtras(op.node, afterGraph)}`,
        );
        break;
      }
      case "remove_node": {
        if (op.id) removedNodes.push(labelOf(op.id));
        break;
      }
      case "add_edge": {
        if (!op.edge?.source || !op.edge?.target) break;
        const branch = op.edge.condition ? ` (${op.edge.condition})` : "";
        connections.push(`${labelOf(op.edge.source)} → ${labelOf(op.edge.target)}${branch}`);
        break;
      }
      case "remove_edge":
        break;
      case "add_lane": {
        if (!op.lane?.id || !op.lane?.name) break;
        addedLanes.push(`${op.lane.name} (${op.lane.type})`);
        break;
      }
      case "remove_lane": {
        if (op.id) removedLanes.push(op.id);
        break;
      }
      case "add_data_object": {
        if (!op.dataObject?.id || !op.dataObject?.name) break;
        addedDataObjects.push(
          `${op.dataObject.name}${op.dataObject.isDataStore ? " (system)" : " (data)"}`,
        );
        break;
      }
      case "remove_data_object": {
        if (op.id) removedDataObjects.push(op.id);
        break;
      }
    }
  }

  const blocks: string[] = [];
  if (addedLanes.length > 0) {
    blocks.push(`Added lanes:\n${addedLanes.map((a) => `• ${a}`).join("\n")}`);
  }
  if (addedDataObjects.length > 0) {
    blocks.push(`Added systems/data:\n${addedDataObjects.map((a) => `• ${a}`).join("\n")}`);
  }
  if (addedNodes.length > 0) {
    blocks.push(`Added to the graph:\n${addedNodes.map((a) => `• ${a}`).join("\n")}`);
  }
  if (removedNodes.length > 0) blocks.push(`Removed: ${removedNodes.join(", ")}`);
  if (removedLanes.length + removedDataObjects.length > 0) {
    blocks.push(`Removed lanes/systems: ${[...removedLanes, ...removedDataObjects].join(", ")}`);
  }
  if (connections.length > 0) blocks.push(`Connected: ${connections.join("; ")}`);

  return blocks.join("\n\n");
}

// ---------------------------------------------------------------------------
// OpenAI strict-mode JSON schema. additionalProperties:false and every field
// listed in required (nullable in place of "optional") throughout — this is
// what makes the schema enforced at generation time instead of hoped-for via
// prompt wording. See docs/schema-diagram for the design rationale.
// ---------------------------------------------------------------------------

const NODE_COMMON_PROPS = {
  id: { type: "string", description: "Short, stable, snake_case id." },
  label: { type: "string" },
  description: { type: ["string", "null"] },
  lane: { type: "string", description: "id of a Lane already declared, or added in this same patch." },
} as const;
const NODE_COMMON_REQUIRED = ["id", "label", "description", "lane"] as const;

const startEventNodeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...NODE_COMMON_PROPS,
    kind: { type: "string", enum: ["start_event"] },
    trigger: { type: "string", enum: ["none", "message", "timer", "conditional", "signal"] },
    triggerDetail: { type: ["string", "null"] },
  },
  required: [...NODE_COMMON_REQUIRED, "kind", "trigger", "triggerDetail"],
} as const;

const endEventNodeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...NODE_COMMON_PROPS,
    kind: { type: "string", enum: ["end_event"] },
    result: { type: "string", enum: ["none", "message", "error", "terminate", "escalation"] },
    resultDetail: { type: ["string", "null"] },
  },
  required: [...NODE_COMMON_REQUIRED, "kind", "result", "resultDetail"],
} as const;

const intermediateEventNodeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...NODE_COMMON_PROPS,
    kind: { type: "string", enum: ["intermediate_event"] },
    eventType: {
      type: "string",
      enum: ["timer", "message", "signal", "error", "escalation", "conditional"],
    },
    direction: { type: "string", enum: ["catch", "throw"] },
    detail: { type: ["string", "null"] },
  },
  required: [...NODE_COMMON_REQUIRED, "kind", "eventType", "direction", "detail"],
} as const;

const taskNodeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...NODE_COMMON_PROPS,
    kind: { type: "string", enum: ["task"] },
    taskType: {
      type: "string",
      enum: ["user", "service", "send", "receive", "manual", "script", "business_rule"],
    },
    performedBy: {
      type: ["string", "null"],
      description: "Specific person/title, beyond what the lane already says.",
    },
    reads: { type: "array", items: { type: "string" }, description: "DataObject ids this task reads." },
    writes: { type: "array", items: { type: "string" }, description: "DataObject ids this task writes." },
  },
  required: [...NODE_COMMON_REQUIRED, "kind", "taskType", "performedBy", "reads", "writes"],
} as const;

const gatewayNodeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...NODE_COMMON_PROPS,
    kind: { type: "string", enum: ["gateway"] },
    gatewayType: { type: "string", enum: ["exclusive", "parallel", "inclusive", "event_based"] },
  },
  required: [...NODE_COMMON_REQUIRED, "kind", "gatewayType"],
} as const;

const processNodeSchema = {
  anyOf: [
    startEventNodeSchema,
    endEventNodeSchema,
    intermediateEventNodeSchema,
    taskNodeSchema,
    gatewayNodeSchema,
  ],
} as const;

const edgeSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    source: { type: "string" },
    target: { type: "string" },
    condition: { type: ["string", "null"], description: "Guard/branch label, e.g. 'under $500'." },
    isDefault: { type: ["boolean", "null"], description: "True for the default/else branch of an exclusive gateway." },
  },
  required: ["id", "source", "target", "condition", "isDefault"],
} as const;

const laneSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    type: { type: "string", enum: ["person", "role", "team"] },
  },
  required: ["id", "name", "type"],
} as const;

const dataObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    isDataStore: { type: "boolean", description: "True = a persistent system of record." },
  },
  required: ["id", "name", "isDataStore"],
} as const;

export const graphPatchOpsSchema = {
  type: "array",
  items: {
    anyOf: [
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["add_node"] }, node: processNodeSchema },
        required: ["op", "node"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["remove_node"] }, id: { type: "string" } },
        required: ["op", "id"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["add_edge"] }, edge: edgeSchema },
        required: ["op", "edge"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["remove_edge"] }, id: { type: "string" } },
        required: ["op", "id"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["add_lane"] }, lane: laneSchema },
        required: ["op", "lane"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["remove_lane"] }, id: { type: "string" } },
        required: ["op", "id"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["add_data_object"] }, dataObject: dataObjectSchema },
        required: ["op", "dataObject"],
      },
      {
        type: "object",
        additionalProperties: false,
        properties: { op: { type: "string", enum: ["remove_data_object"] }, id: { type: "string" } },
        required: ["op", "id"],
      },
    ],
  },
} as const;
