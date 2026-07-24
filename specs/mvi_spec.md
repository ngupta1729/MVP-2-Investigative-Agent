# Micro Viable Implementation Spec

## Existing Implementation Path

None — starting fresh. Repository contains only a placeholder README.

## What It Does

A user describes a business process in natural language; the AI interviews them like a Business Analyst to gather missing details (approvers, exceptions, failure paths, systems of record); the system builds a canonical process graph (JSON) as the single source of truth, which is visualized as an interactive diagram (React Flow) and exported as an n8n workflow, BPMN XML, and optionally a Mermaid diagram.

## Trigger and User

A business/ops user opens a chat interface and types a natural-language description of a process (e.g., "when a customer signs an enterprise contract, create a Slack channel, provision GitHub, notify Finance..."). This kicks off the AI's clarifying-question interview, which continues turn-by-turn until enough information exists to build a complete graph.

## Quality Risk

Whether the AI can reliably turn an ambiguous natural-language description into a structurally correct process graph, and whether it asks the right clarifying questions to fill real gaps (approvers, exception paths, decision branches) — rather than the export mechanics (BPMN/n8n formatting), which are comparatively mechanical.

## Platform

TypeScript/Next.js end-to-end (backend + frontend), with React Flow for the interactive diagram and the OpenAI API for the conversational/graph-building logic. One language across the whole stack keeps things simple for Claude Code (the coding agent building this) to reason about and iterate on, and React Flow is purpose-built for the node/edge diagram this product needs.

## Definition of Done

A ~3-minute demo: user types "when a new enterprise customer signs a contract, create a Slack channel, provision GitHub, notify Finance, create a Jira project, and schedule onboarding." The AI asks clarifying questions (who approves onboarding, does every customer get GitHub, what happens if provisioning fails), the user answers, and a process diagram builds live — decision nodes appear automatically, human vs. automated tasks are visually distinguished. User clicks "Export" and downloads an n8n workflow JSON and a BPMN XML file (Mermaid optional) — all within a single conversation, no manual diagramming.
