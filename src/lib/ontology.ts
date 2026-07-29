import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

/**
 * Loader for the small, hand-authored enterprise graph fixture
 * (data/enterprise_graph_seed.json), per reports/enterprise_ontology_design.md.
 *
 * This is deliberately NOT a live, ingested enterprise graph — that was
 * Option 1 (Living Enterprise Graph), already ruled out during Ideation for
 * feasibility reasons (no real enterprise system access). This is a fixed,
 * seeded fixture the Investigation Agent reasons over, at the same scale as
 * every other test case built during evaluation.
 */

const SEED_PATH = join(process.cwd(), "data", "enterprise_graph_seed.json");
const HISTORY_PATH = join(process.cwd(), "data", "graph_history.json");

export interface OntologyEntity {
  id: string;
  type: string;
  name: string;
}

export interface OntologyRelationship {
  id: string;
  source: string;
  type: string;
  target: string;
  tier: number;
  source_doc: string;
  effective_date?: string;
}

export interface EnterpriseGraph {
  description: string;
  vocabulary: string[];
  entities: OntologyEntity[];
  relationships: OntologyRelationship[];
}

export interface GraphHistoryEntry {
  timestamp: string;
  summary: string;
  relationshipsAdded: string[];
  relationshipsRemoved: string[];
}

export function loadEnterpriseGraph(): EnterpriseGraph {
  const raw = readFileSync(SEED_PATH, "utf-8");
  return JSON.parse(raw) as EnterpriseGraph;
}

/** Structural checks only — this is a hand-authored fixture edited by a
 * human, not AI-authored, so the bar is "internally consistent," not the
 * strict-mode enforcement used for the AI-facing process graph schema. */
export function validateEnterpriseGraph(graph: EnterpriseGraph): string[] {
  const errors: string[] = [];
  const entityIds = new Set(graph.entities.map((e) => e.id));

  const seenIds = new Set<string>();
  for (const e of graph.entities) {
    if (!e.id.trim()) errors.push("An entity has an empty id.");
    else if (seenIds.has(e.id)) errors.push(`Duplicate entity id: "${e.id}".`);
    seenIds.add(e.id);
    if (!e.name.trim()) errors.push(`Entity "${e.id}" has an empty name.`);
  }

  const seenRelIds = new Set<string>();
  graph.relationships.forEach((r, i) => {
    if (!r.id || !r.id.trim()) errors.push(`Relationship #${i + 1} has an empty id.`);
    else if (seenRelIds.has(r.id)) errors.push(`Duplicate relationship id: "${r.id}".`);
    seenRelIds.add(r.id);
    if (!entityIds.has(r.source)) {
      errors.push(`Relationship #${i + 1}: source "${r.source}" is not a known entity id.`);
    }
    if (!entityIds.has(r.target)) {
      errors.push(`Relationship #${i + 1}: target "${r.target}" is not a known entity id.`);
    }
    if (!graph.vocabulary.includes(r.type)) {
      errors.push(
        `Relationship #${i + 1}: type "${r.type}" is not in the controlled vocabulary. Add it to the vocabulary first, or use an existing type.`,
      );
    }
  });

  return errors;
}

export function saveEnterpriseGraph(graph: EnterpriseGraph): void {
  writeFileSync(SEED_PATH, JSON.stringify(graph, null, 2) + "\n", "utf-8");
}

export function nextRelationshipId(graph: EnterpriseGraph): string {
  const nums = graph.relationships
    .map((r) => /^rel-(\d+)$/.exec(r.id)?.[1])
    .filter((n): n is string => Boolean(n))
    .map(Number);
  const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
  return `rel-${next}`;
}

export function entityName(graph: EnterpriseGraph, id: string): string {
  return graph.entities.find((e) => e.id === id)?.name ?? id;
}

function formatRelationship(graph: EnterpriseGraph, r: OntologyRelationship): string {
  return `[${r.id}] ${entityName(graph, r.source)} --${r.type}--> ${entityName(graph, r.target)} (Tier ${r.tier}, source: ${r.source_doc}${
    r.effective_date ? ", effective " + r.effective_date : ""
  })`;
}

/** Known relationships touching a given entity, formatted as ground-truth
 * lines for the Investigation Agent prompt — never re-derived by the model. */
export function knownRelationshipsFor(graph: EnterpriseGraph, entityId: string): string {
  return graph.relationships
    .filter((r) => r.source === entityId || r.target === entityId)
    .map((r) => formatRelationship(graph, r))
    .join("\n");
}

/** The whole known graph, formatted for free-form questions that aren't
 * scoped to a single entity in advance — small enough (bootcamp scale) to
 * always include in full rather than trying to retrieve a subset. */
export function allRelationshipsFormatted(graph: EnterpriseGraph): string {
  return graph.relationships.map((r) => formatRelationship(graph, r)).join("\n");
}

export function loadGraphHistory(): GraphHistoryEntry[] {
  try {
    const raw = readFileSync(HISTORY_PATH, "utf-8");
    return JSON.parse(raw) as GraphHistoryEntry[];
  } catch {
    return [];
  }
}

export function appendGraphHistory(entry: GraphHistoryEntry): void {
  const history = loadGraphHistory();
  history.push(entry);
  writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2) + "\n", "utf-8");
}

/** Diffs two relationship sets by id, for recording what changed on save —
 * shown in the graph-evolution timeline so it's visible how the graph grew
 * as more context/documents were added, not just its current end state. */
export function diffRelationships(
  before: OntologyRelationship[],
  after: OntologyRelationship[],
): { added: OntologyRelationship[]; removed: OntologyRelationship[] } {
  const beforeIds = new Set(before.map((r) => r.id));
  const afterIds = new Set(after.map((r) => r.id));
  return {
    added: after.filter((r) => !beforeIds.has(r.id)),
    removed: before.filter((r) => !afterIds.has(r.id)),
  };
}
