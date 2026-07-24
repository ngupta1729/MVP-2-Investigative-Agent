export type NodeType = "event" | "automation" | "human_task" | "decision";

export interface ProcessNode {
  id: string;
  type: NodeType;
  label: string;
  description?: string;
}

export interface ProcessEdge {
  id: string;
  source: string;
  target: string;
  /** e.g. "on success", "on failure", "yes", "no" — used on decision branches */
  label?: string;
}

export interface ProcessGraph {
  nodes: ProcessNode[];
  edges: ProcessEdge[];
}

export const emptyGraph: ProcessGraph = { nodes: [], edges: [] };

/**
 * Patch operations are the only way the graph changes. The model never emits
 * a full replacement graph — it always describes a diff against the current
 * one, mirroring how Cursor edits code instead of rewriting whole files.
 */
export type GraphPatchOp =
  | { op: "add_node"; node: ProcessNode }
  | { op: "update_node"; id: string; patch: Partial<Omit<ProcessNode, "id">> }
  | { op: "remove_node"; id: string }
  | { op: "add_edge"; edge: ProcessEdge }
  | { op: "update_edge"; id: string; patch: Partial<Omit<ProcessEdge, "id">> }
  | { op: "remove_edge"; id: string };

export function applyGraphPatch(
  graph: ProcessGraph,
  ops: GraphPatchOp[],
): ProcessGraph {
  let nodes = [...graph.nodes];
  let edges = [...graph.edges];

  for (const op of ops) {
    switch (op.op) {
      case "add_node": {
        if (!op.node?.id || !op.node?.label || !op.node?.type) break;
        const idx = nodes.findIndex((n) => n.id === op.node.id);
        if (idx >= 0) nodes[idx] = op.node;
        else nodes.push(op.node);
        break;
      }
      case "update_node": {
        nodes = nodes.map((n) => (n.id === op.id ? { ...n, ...op.patch } : n));
        break;
      }
      case "remove_node": {
        nodes = nodes.filter((n) => n.id !== op.id);
        edges = edges.filter((e) => e.source !== op.id && e.target !== op.id);
        break;
      }
      case "add_edge": {
        if (!op.edge?.source || !op.edge?.target) break;
        const edge = op.edge.id
          ? op.edge
          : { ...op.edge, id: `${op.edge.source}->${op.edge.target}` };
        const idx = edges.findIndex((e) => e.id === edge.id);
        if (idx >= 0) edges[idx] = edge;
        else edges.push(edge);
        break;
      }
      case "update_edge": {
        edges = edges.map((e) => (e.id === op.id ? { ...e, ...op.patch } : e));
        break;
      }
      case "remove_edge": {
        edges = edges.filter((e) => e.id !== op.id);
        break;
      }
    }
  }

  return { nodes, edges };
}

const TYPE_LABEL: Record<NodeType, string> = {
  event: "event",
  automation: "automation",
  human_task: "human task",
  decision: "decision",
};

/**
 * Builds the "what changed" summary shown to the user directly from the patch
 * ops that were actually applied — never from anything the model says about
 * them. This is what guarantees the chat can't claim a change that didn't
 * happen: the summary has no path to the model's free-form text at all.
 */
export function summarizeGraphPatch(
  ops: GraphPatchOp[],
  beforeGraph: ProcessGraph,
  afterGraph: ProcessGraph,
): string {
  const labelOf = (id: string): string =>
    afterGraph.nodes.find((n) => n.id === id)?.label ??
    beforeGraph.nodes.find((n) => n.id === id)?.label ??
    id;

  const added: string[] = [];
  const updated: string[] = [];
  const removed: string[] = [];
  const connections: string[] = [];

  for (const op of ops) {
    switch (op.op) {
      case "add_node": {
        if (!op.node?.id || !op.node?.label || !op.node?.type) break;
        added.push(`${op.node.label} (${TYPE_LABEL[op.node.type]})`);
        break;
      }
      case "update_node": {
        if (op.id) updated.push(labelOf(op.id));
        break;
      }
      case "remove_node": {
        if (op.id) removed.push(labelOf(op.id));
        break;
      }
      case "add_edge": {
        if (!op.edge?.source || !op.edge?.target) break;
        const branch = op.edge.label ? ` (${op.edge.label})` : "";
        connections.push(`${labelOf(op.edge.source)} → ${labelOf(op.edge.target)}${branch}`);
        break;
      }
      case "update_edge":
      case "remove_edge":
        break;
    }
  }

  const blocks: string[] = [];
  if (added.length > 0) {
    blocks.push(`Added to the graph:\n${added.map((a) => `• ${a}`).join("\n")}`);
  }
  if (updated.length > 0) blocks.push(`Updated: ${updated.join(", ")}`);
  if (removed.length > 0) blocks.push(`Removed: ${removed.join(", ")}`);
  if (connections.length > 0) blocks.push(`Connected: ${connections.join("; ")}`);

  return blocks.join("\n\n");
}

/** JSON Schema for the patch op array, shared with the OpenAI tool definition. */
export const graphPatchOpsSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      op: {
        type: "string",
        enum: [
          "add_node",
          "update_node",
          "remove_node",
          "add_edge",
          "update_edge",
          "remove_edge",
        ],
      },
      node: {
        type: "object",
        properties: {
          id: { type: "string" },
          type: {
            type: "string",
            enum: ["event", "automation", "human_task", "decision"],
          },
          label: { type: "string" },
          description: { type: "string" },
        },
        required: ["id", "type", "label"],
      },
      edge: {
        type: "object",
        properties: {
          id: { type: "string" },
          source: { type: "string" },
          target: { type: "string" },
          label: { type: "string" },
        },
        required: ["id", "source", "target"],
      },
      id: { type: "string" },
      patch: { type: "object" },
    },
    required: ["op"],
  },
} as const;
