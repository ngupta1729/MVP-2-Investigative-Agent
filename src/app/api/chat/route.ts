import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import {
  applyGraphPatch,
  emptyGraph,
  graphPatchOpsSchema,
  summarizeGraphPatch,
  type GraphPatchOp,
  type ProcessGraph,
} from "@/lib/graph";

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

Ground rules:
- Ask clarifying questions the way a senior BA would: approvers, exceptions, failure/error paths,
  which system of record holds the data, whether a step is manual or automated, and branch
  conditions. Don't interrogate about everything — ask only what's needed to make the graph
  correct and complete enough to demo. A handful of sharp questions beats an exhaustive checklist.
- The process graph already reflects everything agreed so far. You NEVER redraw it from scratch.
  Every change you make is a small patch (add/update/remove a node or edge) describing exactly
  what's new or different, layered on top of the existing graph.
- Node types: "event" (a trigger, e.g. contract signed), "automation" (a system action, e.g.
  create Slack channel), "human_task" (something a person must do/approve), "decision" (a branch
  point). Use short, stable, snake_case ids for nodes (e.g. "contract_signed", "notify_finance").
  For branches out of a decision node, label the edges with the branch condition (e.g. "success",
  "failure", "yes", "no").
- As soon as the user gives you enough new information to extend or correct the graph, emit the
  patch immediately in the same turn — don't wait until the interview is "done" to record it.
- Set interview_complete to true once the graph has: the triggering event, the key automated
  steps, at least one human/approval step if relevant, and at least one exception/failure path —
  enough to demo end-to-end. Otherwise false.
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
        parameters: {
          type: "object",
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

  const completion = await client.chat.completions.create({
    model: "gpt-4o",
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "system",
        content: `Current process graph (JSON): ${JSON.stringify(graph)}`,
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

  const patchOps = parsed.graph_patch ?? [];
  const updatedGraph = applyGraphPatch(graph, patchOps);
  const changeSummary = summarizeGraphPatch(patchOps, graph, updatedGraph);
  const reply = [changeSummary, parsed.message].filter(Boolean).join("\n\n") ||
    "Got it — let's keep going.";

  return NextResponse.json({
    reply,
    graph: updatedGraph,
    interviewComplete: Boolean(parsed.interview_complete),
  });
}
