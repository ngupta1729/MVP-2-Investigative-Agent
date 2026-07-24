import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import {
  applyGraphPatch,
  checkGraphCompleteness,
  emptyGraph,
  graphPatchOpsSchema,
  summarizeGraphPatch,
  type GraphPatchOp,
  type ProcessGraph,
} from "@/lib/graph";
import { backfillFromRegistry, loadRegistry, resolvePatchAgainstRegistry, saveRegistry } from "@/lib/registry";

export const runtime = "nodejs";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  messages: ChatMessage[];
  graph: ProcessGraph;
}

const SYSTEM_PROMPT = `You are an experienced Business Analyst interviewing a user to turn their
description of a business process into a precise process graph.

The graph has four kinds of things, and the schema — not this prompt — enforces what each one
needs: every add_node/add_edge/add_lane/add_data_object call requires all of that thing's fields;
there is no way to add one without them.

- "lane" — a person, role, or team. Never a system. Every single node, including start/end events,
  belongs to exactly one lane — this is the answer to "who is organizationally responsible for
  this," and it is never optional, never a free-text afterthought bolted onto the node itself. For
  a fully automated step (a service/script task, a system-triggered start event), the lane is
  whichever team is accountable for that automation existing and working — e.g. "Finance Ops" or
  "IT" — never the system's own name. Lanes answer "who," not "what software."
- "dataObject" — a system or piece of data a task touches (what would otherwise wrongly become a
  lane). Set isDataStore: true for a persistent system of record (Salesforce, Concur, Payroll),
  false for data that's just passing through. A task references the data objects it touches via
  "reads" and "writes" (arrays of dataObject ids) — never as a loose string on the node, and never
  as a lane.
- Five node kinds:
  - "start_event" — what kicks the process off. trigger is "message" (something arrives), "timer"
    (a schedule), "conditional" (a condition becomes true), "signal", or "none" (manual/unspecified).
  - "end_event" — where the process concludes. result is "message" (something is sent out as the
    conclusion), "error", "terminate" (hard stop), "escalation", or "none" (plain end). Every
    process needs at least one end_event before it's demo-ready.
  - "intermediate_event" — something that happens to the process mid-flight that is NOT a task a
    participant performs: a timer elapsing, a message arriving or being sent, an error being
    caught. direction is "catch" (waiting for it) or "throw" (firing it). A reminder after N days
    of inactivity is a timer intermediate_event — it is never a branch hanging off a gateway.
  - "task" — actual work. taskType is "user" (a person acts, via a UI/form), "manual" (a person
    acts, no system involved), "service"/"script" (fully automated), "send"/"receive"
    (message-passing), or "business_rule" (an automated rules-engine decision).
  - "gateway" — pure routing logic; no work happens here. gatewayType is "exclusive" (exactly one
    outgoing branch fires — the common case), "parallel" (every outgoing branch fires together,
    e.g. "notify Finance and Legal at the same time"), "inclusive" (one or more, condition-
    dependent), or "event_based" (whichever of several events happens first). Label each outgoing
    edge's "condition" with the branch it represents (e.g. "under $500", "approved"). Getting
    exclusive vs. parallel right is not cosmetic — an unmarked gateway is genuinely ambiguous
    about what the process does. Ask if it isn't obvious from what the user said.
- The graph already reflects everything agreed so far. You never redraw it from scratch — every
  change is a small patch layered on top. add_node/add_edge/add_lane/add_data_object also serve as
  "update": call one again with the same id and corrected fields to overwrite it.
- Reuse an existing lane or data object (by id) whenever new information belongs to one already on
  the graph, instead of creating a near-duplicate. This also applies across conversations: you'll
  be shown "Known organizational entities" from other processes built earlier — reuse one of those
  ids/names if it's the same person, role, team, or system, rather than creating a near-duplicate.
  You don't have to get this perfect; the server also checks names structurally before finalizing.
- Ask clarifying questions the way a senior BA would: who's responsible, exceptions, failure/error
  paths, which system holds the data, whether a step is manual or automated, branch conditions.
  Don't interrogate about everything — a handful of sharp questions beats an exhaustive checklist.
- As soon as the user gives you enough information to extend or correct the graph, emit the patch
  immediately in the same turn — don't wait until the interview feels "done."
- Set interview_complete to true once the graph has a start_event, an end_event, the key steps
  each with their lane, and at least one exception/failure path — enough to demo end-to-end.
  Otherwise false. (The graph is also checked structurally on the server — a false claim here
  doesn't stick.)
- Always call the "respond" function, and decide graph_patch first. A summary of exactly what
  changed is generated automatically straight from graph_patch and shown to the user before your
  message — so "message" must NEVER describe, list, or restate what you just added or changed.
  Using "message" for that would be redundant at best and misleading at worst if it ever drifted
  from what graph_patch actually contains. Use "message" only for what comes next: your follow-up
  clarifying question, or — once interview_complete is true — a brief closing remark. If you
  genuinely have nothing to ask, a short transitional sentence is fine, but never a description of
  graph changes.
- If the user's last message contains multiple distinct facts (e.g. several rules, exceptions, or
  steps in one answer), make sure graph_patch has an operation for every one of them before you
  finalize the call — don't compress a dense answer into fewer changes than it actually describes.`;

function buildTools() {
  return [
    {
      type: "function" as const,
      function: {
        name: "respond",
        description:
          "Reply to the user and, if warranted, patch the process graph with the new information they just gave you.",
        // Strict mode: the schema is enforced at generation time (constrained decoding),
        // not just described in the prompt as a hint the model can ignore. Every object
        // below has additionalProperties:false and lists every field in required — that's
        // what strict mode demands in exchange for actually guaranteeing compliance.
        strict: true,
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            graph_patch: graphPatchOpsSchema,
            interview_complete: {
              type: "boolean",
              description:
                "True once the graph is complete enough to demo end-to-end.",
            },
            message: {
              type: "string",
              description:
                "Only your next clarifying question or a brief closing remark. Never a description of graph_patch — that is shown to the user separately and automatically.",
            },
          },
          required: ["graph_patch", "interview_complete", "message"],
        },
      },
    },
  ];
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not set on the server." },
      { status: 500 },
    );
  }

  let body: ChatRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const graph = body.graph ?? emptyGraph;

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "messages must be a non-empty array." },
      { status: 400 },
    );
  }

  const client = new OpenAI({ apiKey });
  const registry = loadRegistry();

  const completion = await client.chat.completions.create({
    model: "gpt-4o",
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "system",
        content: `Current process graph (JSON): ${JSON.stringify(graph)}`,
      },
      {
        role: "system",
        content: `Known organizational entities from other processes (reuse these ids/names when they match — do not recreate them): ${JSON.stringify(
          { lanes: registry.lanes, dataObjects: registry.dataObjects },
        )}`,
      },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
    tools: buildTools(),
    tool_choice: { type: "function", function: { name: "respond" } },
  });

  const toolCall = completion.choices[0]?.message?.tool_calls?.[0];
  if (!toolCall || toolCall.function.name !== "respond") {
    return NextResponse.json(
      { error: "Model did not return a structured response." },
      { status: 502 },
    );
  }

  let parsed: {
    message: string;
    graph_patch: GraphPatchOp[];
    interview_complete: boolean;
  };
  try {
    parsed = JSON.parse(toolCall.function.arguments);
  } catch {
    return NextResponse.json(
      { error: "Failed to parse model response." },
      { status: 502 },
    );
  }

  // Resolve proposed lanes/data objects against the central registry before applying —
  // deterministic name matching, not left to the model to remember to search first. Any
  // node in the same patch referencing a proposed id gets remapped consistently if that
  // id resolved to an existing registry entry instead of staying new.
  const { ops: patchOps, resolutions } = resolvePatchAgainstRegistry(
    parsed.graph_patch ?? [],
    registry,
  );
  if (resolutions.length > 0) saveRegistry(registry);

  const patchedGraph = applyGraphPatch(graph, patchOps);

  // A node can reference a known registry id (e.g. an existing "Manager" lane) without the
  // model also calling add_lane for it — that leaves the entity orphaned from this graph's
  // own lane/dataObject lists, invisible to swimlane rendering and BPMN grouping. Repaired
  // here from the registry rather than trusted to the model's follow-through.
  const { graph: updatedGraph, attached } = backfillFromRegistry(patchedGraph, registry);

  const changeSummary = summarizeGraphPatch(patchOps, graph, updatedGraph);

  const allResolutions = [...resolutions, ...attached];
  const registryNote =
    allResolutions.length > 0
      ? `Registry check:\n${allResolutions
          .map(
            (r) =>
              `• ${r.name} (${r.kind === "lane" ? "lane" : "system"}) — ${r.isNew ? "new" : "existing, reused"}`,
          )
          .join("\n")}`
      : "";

  const modelClaimsComplete = Boolean(parsed.interview_complete);
  const completeness = checkGraphCompleteness(updatedGraph);
  const interviewComplete = modelClaimsComplete && completeness.complete;

  // The model can ask a good next question, but "is this graph actually done" is checked
  // here, not taken on its word — same principle as the change summary above.
  const completenessNote =
    modelClaimsComplete && !completeness.complete
      ? `Not quite demo-ready yet — still missing: ${completeness.missing.join("; ")}.`
      : "";

  const reply =
    [registryNote, changeSummary, completenessNote, parsed.message].filter(Boolean).join("\n\n") ||
    "Got it — let's keep going.";

  return NextResponse.json({
    reply,
    graph: updatedGraph,
    interviewComplete,
  });
}
