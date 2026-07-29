import { readFileSync } from "fs";
import { join } from "path";
import OpenAI from "openai";
import { allRelationshipsFormatted, loadEnterpriseGraph, type EnterpriseGraph } from "@/lib/ontology";

const PROMPT_PATH = join(process.cwd(), "prompts", "investigation_agent_prompt.txt");

function loadSystemPrompt(): string {
  const raw = readFileSync(PROMPT_PATH, "utf-8");
  const marker = "SYSTEM PROMPT\n" + "=".repeat(80) + "\n";
  const idx = raw.indexOf(marker);
  return idx === -1 ? raw : raw.slice(idx + marker.length);
}

const STATUS_VALUES = ["Known", "Confirmed", "NewCandidate", "Conflict", "Unknown"] as const;
export type ClaimStatus = (typeof STATUS_VALUES)[number];

const ENTITY_TYPE_VALUES = ["Application", "Process", "Team", "Unknown"] as const;
export type ProposedEntityType = (typeof ENTITY_TYPE_VALUES)[number];

export interface InvestigationClaim {
  statement: string;
  status: ClaimStatus;
  relationship_ids_used: string[];
  proposed_relationship: {
    source_entity: string;
    source_entity_type: ProposedEntityType;
    relationship_type: string;
    target_entity: string;
    target_entity_type: ProposedEntityType;
  } | null;
  evidence_basis: {
    source_count: number;
    source_tiers: string;
    recency: string;
    extraction_phrase: string;
    validation_status: string;
  } | null;
  recommended_action: string | null;
}

const responseSchema = {
  type: "object" as const,
  additionalProperties: false,
  properties: {
    claims: {
      type: "array" as const,
      items: {
        type: "object" as const,
        additionalProperties: false,
        properties: {
          statement: { type: "string" as const, description: "The specific claim being made, in plain language." },
          status: { type: "string" as const, enum: STATUS_VALUES },
          relationship_ids_used: {
            type: "array" as const,
            items: { type: "string" as const },
            description: "ids of known relationships (e.g. 'rel-6') this claim relies on. Empty array if none.",
          },
          proposed_relationship: {
            type: ["object", "null"] as unknown as "object",
            additionalProperties: false,
            properties: {
              source_entity: { type: "string" as const },
              source_entity_type: {
                type: "string" as const,
                enum: ENTITY_TYPE_VALUES,
                description: "Read from the evidence text itself, not inferred/guessed. Unknown if unclear.",
              },
              relationship_type: { type: "string" as const, description: "Must be from the controlled vocabulary." },
              target_entity: { type: "string" as const },
              target_entity_type: {
                type: "string" as const,
                enum: ENTITY_TYPE_VALUES,
                description: "Read from the evidence text itself, not inferred/guessed. Unknown if unclear.",
              },
            },
            required: ["source_entity", "source_entity_type", "relationship_type", "target_entity", "target_entity_type"],
            description: "Only for status=NewCandidate. Null otherwise.",
          },
          evidence_basis: {
            type: ["object", "null"] as unknown as "object",
            additionalProperties: false,
            properties: {
              source_count: { type: "integer" as const },
              source_tiers: { type: "string" as const },
              recency: { type: "string" as const },
              extraction_phrase: { type: "string" as const },
              validation_status: { type: "string" as const },
            },
            required: ["source_count", "source_tiers", "recency", "extraction_phrase", "validation_status"],
            description:
              "Only for status=NewCandidate or Conflict derived from new evidence. Never a numeric confidence score. Null if not applicable.",
          },
          recommended_action: { type: ["string", "null"] as unknown as "string" },
        },
        required: [
          "statement",
          "status",
          "relationship_ids_used",
          "proposed_relationship",
          "evidence_basis",
          "recommended_action",
        ],
      },
    },
  },
  required: ["claims"],
};

export interface InvestigationResult {
  claims: InvestigationClaim[];
  graph: EnterpriseGraph;
}

export async function runInvestigation(question: string, evidence: string): Promise<InvestigationResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set on the server.");

  const graph = loadEnterpriseGraph();
  const known = allRelationshipsFormatted(graph);
  const systemPrompt = loadSystemPrompt();
  const userContent = `QUESTION: ${question}

KNOWN RELATIONSHIPS (Tier 1/2, ground truth - do not question these):
${known}

NEW EVIDENCE (unstructured)${evidence?.trim() ? "" : " - none provided"}:
${evidence?.trim() || "(none)"}`;

  const client = new OpenAI({ apiKey });
  const completion = await client.chat.completions.create({
    model: "gpt-4o",
    temperature: 0,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "investigation_result", strict: true, schema: responseSchema },
    },
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) throw new Error("Model did not return a structured response.");

  const parsed = JSON.parse(raw) as { claims: InvestigationClaim[] };
  const validIds = new Set(graph.relationships.map((r) => r.id));
  const claims = parsed.claims.map((c) => ({
    ...c,
    relationship_ids_used: c.relationship_ids_used.filter((id) => validIds.has(id)),
  }));

  return { claims, graph };
}
