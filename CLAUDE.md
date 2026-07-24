# Project: AI-Native Business Process Operating System

## Who's building this

A PM (not a coder) building through Claude Code as the implementation agent. Explain technical
decisions in plain terms before or alongside making them — don't assume familiarity with the
underlying tooling. The user's motivation is using AI to create products/prototypes that weren't
previously possible; keep that lens on suggestions (favor "does this get us to a working demo"
over "is this the textbook-correct architecture").

## What we're building

Not another chatbot. A conversational system where a user describes a business process in plain
language, the AI interviews them like an experienced Business Analyst (approvers, exceptions,
failure paths, systems of record), and the conversation converges on a canonical **process graph**
(JSON) — the single source of truth. From that graph the system renders an interactive diagram,
and exports BPMN XML, n8n-compatible workflow JSON, and documentation.

**Core principle: never regenerate the graph from scratch — always modify the existing graph
incrementally**, the same way Cursor edits code rather than rewriting whole files. This applies to
both the conversational updates and any UI edits to the diagram: edits should be diffs against the
existing graph, not full re-generation.

Full context: [`reports/participant_profile.md`](reports/participant_profile.md)

## Current build target (MVI)

Full spec: [`specs/mvi_spec.md`](specs/mvi_spec.md)

- **Quality risk to test first:** whether the AI can turn an ambiguous natural-language process
  description into a *structurally correct* graph, and whether it asks the right clarifying
  questions. This matters more than the export formatting (BPMN/n8n), which is comparatively
  mechanical — don't over-invest in export polish before the graph-building/interview logic works.
- **Definition of done:** a live demo where a user describes a process, the AI asks clarifying
  questions, a graph builds visibly in real time (with decision nodes and human-vs-automated task
  distinction), and the user exports n8n JSON + BPMN XML from a single conversation.

## Tech stack

- **Next.js (TypeScript)** end-to-end — one project for both the chat/graph backend and the
  frontend, so there's a single ecosystem to build and reason about.
- **React Flow** for the interactive process diagram (nodes/edges, drag-to-rearrange, decision
  branches).
- **OpenAI API** for the conversational interview and graph-construction logic.

## Workspace layout

- `specs/` — MVI spec and future design specs
- `reports/` — participant profile, findings, write-ups
- `src/` — application code
- `data/`, `prompts/`, `utils/`, `tests/`, `temp/` — supporting directories

## Next steps

1. Build the MVI (`specs/mvi_spec.md`) with Claude Code over the next few days.
2. Demo it — even informally, to yourself or a teammate.
3. Then run the **Ideation workflow** to reflect on what was built and design the next experiment.
   (Don't jump to Ideation before something is actually built and demoed.)
