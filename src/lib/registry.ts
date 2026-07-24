import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import type { DataObject, Lane, ProcessGraph } from "./graph";

/**
 * A file-backed, cross-conversation registry of Lanes and DataObjects — the
 * MVI-scoped first step toward "connect process to architecture": entities
 * created in one conversation are reusable in the next, instead of every
 * process graph being an island that recreates "Payroll" from scratch.
 *
 * Deliberately not a database: this is a single JSON file, read and
 * rewritten whole on every request. No concurrent-write protection, no
 * migrations — the right amount of infrastructure for an MVI, not a
 * substitute for the real persistence layer future-state work depends on.
 */

const REGISTRY_PATH = join(process.cwd(), "data", "registry.json");

export interface OrgRegistry {
  lanes: Lane[];
  dataObjects: DataObject[];
}

const EMPTY_REGISTRY: OrgRegistry = { lanes: [], dataObjects: [] };

export function loadRegistry(): OrgRegistry {
  try {
    if (!existsSync(REGISTRY_PATH)) return { lanes: [], dataObjects: [] };
    const parsed = JSON.parse(readFileSync(REGISTRY_PATH, "utf-8"));
    return {
      lanes: Array.isArray(parsed.lanes) ? parsed.lanes : [],
      dataObjects: Array.isArray(parsed.dataObjects) ? parsed.dataObjects : [],
    };
  } catch {
    return { ...EMPTY_REGISTRY };
  }
}

export function saveRegistry(registry: OrgRegistry): void {
  const dir = join(process.cwd(), "data");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2), "utf-8");
}

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

export interface Resolution {
  kind: "lane" | "dataObject";
  name: string;
  isNew: boolean;
}

/**
 * Rewrites the lane/dataObject ids in a proposed patch to match existing
 * registry entries by name (case-insensitive), so "Payroll Team" proposed in
 * a new conversation resolves to the same entity as "Payroll Team" created
 * last week — instead of trusting the model to remember to search first.
 * Mutates `registry` in place with any genuinely new entities; caller is
 * responsible for persisting it afterward.
 */
export function resolvePatchAgainstRegistry<T extends { op: string; [key: string]: unknown }>(
  ops: T[],
  registry: OrgRegistry,
): { ops: T[]; resolutions: Resolution[] } {
  const laneIdMap = new Map<string, string>();
  const dataObjectIdMap = new Map<string, string>();
  const resolutions: Resolution[] = [];

  const afterEntityResolution = ops.map((op): T => {
    if (op.op === "add_lane") {
      const proposed = op.lane as Lane;
      const existing = registry.lanes.find((l) => normalize(l.name) === normalize(proposed.name));
      if (existing) {
        laneIdMap.set(proposed.id, existing.id);
        resolutions.push({ kind: "lane", name: existing.name, isNew: false });
        return { ...op, lane: existing };
      }
      registry.lanes.push(proposed);
      laneIdMap.set(proposed.id, proposed.id);
      resolutions.push({ kind: "lane", name: proposed.name, isNew: true });
      return op;
    }
    if (op.op === "add_data_object") {
      const proposed = op.dataObject as DataObject;
      const existing = registry.dataObjects.find((d) => normalize(d.name) === normalize(proposed.name));
      if (existing) {
        dataObjectIdMap.set(proposed.id, existing.id);
        resolutions.push({ kind: "dataObject", name: existing.name, isNew: false });
        return { ...op, dataObject: existing };
      }
      registry.dataObjects.push(proposed);
      dataObjectIdMap.set(proposed.id, proposed.id);
      resolutions.push({ kind: "dataObject", name: proposed.name, isNew: true });
      return op;
    }
    return op;
  });

  const finalOps = afterEntityResolution.map((op): T => {
    if (op.op !== "add_node") return op;
    const node = { ...(op.node as Record<string, unknown>) };
    if (typeof node.lane === "string" && laneIdMap.has(node.lane)) {
      node.lane = laneIdMap.get(node.lane);
    }
    if (node.kind === "task") {
      if (Array.isArray(node.reads)) {
        node.reads = node.reads.map((id) => (typeof id === "string" ? (dataObjectIdMap.get(id) ?? id) : id));
      }
      if (Array.isArray(node.writes)) {
        node.writes = node.writes.map((id) => (typeof id === "string" ? (dataObjectIdMap.get(id) ?? id) : id));
      }
    }
    return { ...op, node };
  });

  return { ops: finalOps, resolutions };
}

/**
 * A node can validly reference a lane or data object id that exists in the
 * org registry but was never formally attached to *this* graph — the model
 * reused a known id directly on a node without also calling add_lane /
 * add_data_object for it. Left alone, that entity is orphaned: invisible to
 * swimlane rendering and BPMN's lane grouping, even though the id resolves.
 * This repairs the graph deterministically from the registry rather than
 * relying on the model to remember the second step.
 */
export function backfillFromRegistry(
  graph: ProcessGraph,
  registry: OrgRegistry,
): { graph: ProcessGraph; attached: Resolution[] } {
  const laneIds = new Set(graph.lanes.map((l) => l.id));
  const missingLaneIds = new Set(
    graph.nodes.map((n) => n.lane).filter((id): id is string => Boolean(id) && !laneIds.has(id)),
  );
  const lanesToAdd = registry.lanes.filter((l) => missingLaneIds.has(l.id));

  const dataObjectIds = new Set(graph.dataObjects.map((d) => d.id));
  const referencedDataObjectIds = new Set<string>();
  for (const n of graph.nodes) {
    if (n.kind === "task") {
      n.reads.forEach((id) => referencedDataObjectIds.add(id));
      n.writes.forEach((id) => referencedDataObjectIds.add(id));
    }
  }
  const missingDataObjectIds = new Set(
    Array.from(referencedDataObjectIds).filter((id) => !dataObjectIds.has(id)),
  );
  const dataObjectsToAdd = registry.dataObjects.filter((d) => missingDataObjectIds.has(d.id));

  if (lanesToAdd.length === 0 && dataObjectsToAdd.length === 0) {
    return { graph, attached: [] };
  }

  const attached: Resolution[] = [
    ...lanesToAdd.map((l): Resolution => ({ kind: "lane", name: l.name, isNew: false })),
    ...dataObjectsToAdd.map((d): Resolution => ({ kind: "dataObject", name: d.name, isNew: false })),
  ];

  return {
    graph: {
      ...graph,
      lanes: [...graph.lanes, ...lanesToAdd],
      dataObjects: [...graph.dataObjects, ...dataObjectsToAdd],
    },
    attached,
  };
}
