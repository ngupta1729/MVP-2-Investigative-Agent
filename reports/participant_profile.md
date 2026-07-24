# Participant Profile

## Background

PM focused on improving quality of life through productivity savings using AI. Wants to create products and prototypes that weren't previously possible. Not a coder — builds through Claude Code (agentic coding) rather than writing code directly.

## Project Idea

**Concept:** An AI-native Business Process Operating System. Users describe how their business works in natural language; the AI interviews them like an experienced Business Analyst to fill in gaps, then builds a canonical process graph that stays synchronized with an interactive diagram, workflow automation, and documentation. Positioned explicitly as "not another chatbot" — closer to "Cursor for business processes."

**Problem space:** Businesses currently spend significant time manually drawing workflows (BPMN diagrams, SOPs) and separately building automation — the two representations drift out of sync. Target users are business/ops teams who need to formalize and automate processes without doing that translation work by hand.

**Proposed approach:** Conversational interface where the AI asks clarifying questions (approvals, exceptions, failure paths, system of record) until it has enough information to construct a canonical process graph (JSON) as the single source of truth. From that graph, the system generates an interactive diagram, BPMN, n8n-compatible workflow JSON, and documentation — editing any representation updates the underlying graph. Core principle: always modify the existing graph incrementally, never regenerate from scratch (analogous to how Cursor edits code rather than rewriting files).

**Success criteria:** A user can describe a process conversationally, get a correctly structured process graph through AI-driven clarifying questions, see it visualized live, and export an automation-ready workflow (n8n JSON, BPMN) — collapsing what's normally an hour of manual diagramming into a few minutes of conversation.

## Project Status

**Existing work:** None yet — starting fresh. Repository initialized with only a placeholder README.

**Current challenges:** None yet identified (pre-build); anticipated main risk is AI reasoning quality (see MVI spec quality risk).

**Starting maturity:** Idea only, fully scoped into a Micro Viable Implementation (MVI) for the first build.
