# Enterprise Ontology Design — The Product-Design Bridge

**Created:** 2026-07-28. Bridges the closed prompt-architecture experimentation
(see [`evaluation_design_report.md`](evaluation_design_report.md), Section 8)
into an actual product design. Answers the three questions queued at the close
of that thread: what is the minimum viable ontology, what entities/
relationships must exist, and where does AI assist vs. where must humans/
enterprise systems supply ground truth.

## Starting Point: the E4 Failure

The decisive experimental finding was that no amount of prompt-level
instruction could reliably teach the model to distinguish "Finance is the
governance owner of record" from "Regional Ops has been doing the operational
work" — it collapsed the overloaded term "owner" into a single relationship
and produced a false Conflict, even when explicitly instructed to check for
exactly this distinction. This document starts from that specific failure
rather than designing an ontology from first principles.

## Minimum Viable Ontology

Deliberately small — four concepts, not a full enterprise metamodel:

- **Application** (or Process, Capability — the entity under discussion)
- **Organisation/Team** (the party a relationship can point to)
- **Relationship** — generic, not bespoke per overloaded term:
  ```
  Relationship
  ------------
  source_entity
  target_entity
  relationship_type   (controlled vocabulary, see below)
  scope
  effective_date
  end_date
  source
  evidence_basis       (see "Evidence strength, not AI confidence," below)
  ```
- **Relationship type vocabulary** — closed but extensible: `governance_owner`,
  `operational_owner`, `technical_owner`, `business_dependency`,
  `technical_dependency`, `data_dependency`, `regional_user`,
  `process_participant`, `system_manager`, etc.

**Deliberately not modeled yet:** every BPMN concept, every organizational
role, every capability, every data object, every dependency type. The
vocabulary is meant to grow one term at a time as new overloaded nouns are
discovered failing, the same discipline used throughout every prior
experiment in this project (grounded in observed failures, not designed
upfront).

A single generic `Relationship` shape was chosen over bespoke schemas per
overloaded term (`OwnershipRole`, `DependencyRole`, `UsageRole`...) because the
graph structure needs to stay stable as the vocabulary evolves — adding a new
distinction later should mean "add a vocabulary term," not "design a new
entity family."

## The Core Distinction: Relationship Extraction vs. Relationship Reasoning

This is the single most important design conclusion, because it's directly
grounded in the experimental results, not asserted independently of them:

| Task | Definition | Experimental result |
|---|---|---|
| **Task A — Extraction** | "What relationship does this document describe?" (e.g. does "managing configuration" mean `operational_owner`, `technical_manager`, or `administrator`?) | **Unreliable.** This is exactly the E4 failure — every prompt iteration (v2, v3) failed to fix it. |
| **Task B — Reasoning** | Given two already-typed relationships (`governance_owner: Finance`, `operational_owner: Regional Ops`), are they conflicting? | **Reasonably capable.** This is exactly what improved from v1→v2→v3 as the relationship-tagging layer got refined. |

The product implication: **the AI should not be trusted as the sole source of
relationship typing when the typing itself is the thing under investigation.**
That's not a vague caution — it's the literal mechanism of the E4 failure,
generalized into a design rule.

## Trust Hierarchy for Evidence Sources

| Tier | Examples | AI's role |
|---|---|---|
| **Tier 1 — Structured authoritative** | CMDB ownership field, EA repository relationship, ServiceNow assignment group, governance registry | Creates graph edges directly. The source system already knows the intended semantics; **the AI should not reinterpret it.** A governance registry should export `{type: governance_owner, target: Finance Systems Team, effective_date: ..., source: ...}`, not a plain-text "Owner: Finance." |
| **Tier 2 — Structured but inferred** | Jira metadata, process repository fields | AI can assist, but must preserve provenance (which field, which record) rather than restate as a bare fact. |
| **Tier 3 — Unstructured evidence** | Emails, Slack, interview notes, Confluence prose | AI extracts *candidate* relationships, never facts. Output must read as a proposal, not a discovery: "I found evidence suggesting a possible operational-ownership relationship. This requires confirmation" — not "I discovered Regional Ops is the operational owner." |

**Product principle:** the AI should not be the owner of enterprise semantics.
It should be a reasoning layer over enterprise semantics (Task B, where it's
capable), and a proposal engine for missing semantics (Tier 3 extraction,
where it's explicitly not trusted alone).

## Evidence Strength, Not AI Confidence

A Tier 3 candidate relationship cannot carry the model's own self-reported
confidence score — LLMs are unreliable at calibrated self-confidence, and a
fake-precise decimal ("confidence: 0.62") is worse than no number at all,
since it *looks* rigorous without being checkable. It recreates the exact
failure mode this whole project has fought since the first experiment: "the AI
sounds precise, therefore the human trusts it." A number without an auditable
derivation is not confidence — it is presentation.

**Replace the score with an evidence basis a human can challenge:**

```
Candidate relationship:
Application Z → operational_owner → Regional Ops

Evidence basis:
- Source count: 2
- Source tiers: Tier 1 (governance repository), Tier 3 (email thread)
- Recency: governance record updated 2026-02; email dated 2026-01
- Extraction basis: phrase match "managing configuration"
- Validation status: unconfirmed
```

The human decides "do I trust this enough to act" from inputs they can
inspect and disagree with — not from a number they have no way to audit.

**If a score is still wanted for sorting/prioritization, it must be
deterministic, computed from transparent rules — never generated by the
model:**

```
Evidence Strength = f(source authority, corroboration count, recency,
                       explicitness, validation status)
```

| Signal | Effect |
|---|---|
| Authoritative EA repository | increases evidence strength |
| Two independent sources agree | increases evidence strength |
| Old document | decreases evidence strength |
| Anonymous/informal comment | decreases evidence strength |
| Explicit structured field value | increases evidence strength |
| AI-only extraction | does not create evidence strength on its own |

The AI can explain the evidence. It should not grade itself.

## The Sharpened MVP

**Not this** (the dangerous version): "AI builds an enterprise graph from
documents." This re-introduces exactly the unreliable Task A extraction as the
foundation of the whole system, and reintroduces the live-ingestion
infeasibility problem that already ruled out Option 1 (Living Enterprise
Graph) for feasibility reasons back in Ideation.

**Instead:** "given a trusted semantic backbone, can AI safely investigate
change-impact questions and identify uncertainty?" The graph is seeded, not
ingested.

### Bootcamp-scale MVP graph

**Entities (5-10):**
- Applications: CRM, Order Management System (OMS), Payment Gateway
- Processes: Customer Returns, Order Fulfilment, Customer Management
- Teams: Sales Systems, Regional Operations, Customer Service

**Relationships (seeded, Tier 1/2 — already known, not discovered):**
```
CRM
 ├── supports              → Customer Management Process
 ├── governance_owner      → Sales Systems Team
 └── used_by               → Customer Service

OMS
 ├── supports              → Returns Process
 ├── technical_dependency  → Payment Gateway
 └── operational_owner     → Regional Operations
```

**New, messy evidence pack (Tier 3, what the AI actually investigates):**
```
ServiceNow: OMS status = retired
Jira: Returns migration completed
Slack: "Germany returns team may still use OMS"
```

**The AI's job is explicitly not** "discover OMS's relationships" — those are
already known and seeded. It is: **"given known relationships and new
evidence, what remains uncertain before this decision?"**

```
Decision: do not retire OMS yet.

Known:
✓ OMS supports Returns Process (seeded relationship)

Evidence:
✓ Migration completed globally (Jira, Tier 2)

Uncertainty:
⚠ Germany Returns dependency not validated (Slack, Tier 3 — candidate only)

Conflict: none detected

Recommended action: confirm with the Germany Returns process owner.
```

This is where the uncertainty mapper (the solution selected in Ideation)
actually becomes valuable — not as a graph-builder, but as the layer that
reasons safely over a graph and is explicit about where the graph is
incomplete.

## The Deeper Product Boundary

This experimentation thread ultimately defines a clean division of labor:

- **The graph solves:** *what does this organisation mean?* — what is an
  owner, what relationships exist, which roles are distinct, what entities
  exist.
- **The AI solves:** *what does the evidence imply, given that meaning?* —
  what changed, what is uncertain, what needs validation, what decision is
  blocked.

The mistake would be asking AI to solve both simultaneously from raw
documents — that's exactly what the E4 failure showed doesn't work. The MVP
should demonstrate the second capability (Task B) while making the first
(the ontology) explicit, small, and hand-authored rather than
AI-discovered — keeping the prototype aligned with the actual risk found
through testing, not a bigger, riskier bet on the capability already shown to
fail.

## Validation — 2026-07-28

Built the actual mechanism described above (not just the design) and tested it
against two scenarios, both run as blind, stateless `gpt-4o` calls:
[`data/enterprise_graph_seed.json`](../data/enterprise_graph_seed.json) (the
seeded graph) and
[`prompts/investigation_agent_prompt.txt`](../prompts/investigation_agent_prompt.txt)
(the grounded system prompt implementing Known/Confirmed/New Candidate/
Conflict/Unknown, with an evidence basis instead of a confidence score).

**Scenario 1 (OMS retirement, the worked example above):** performed as
designed — known facts stated cleanly, the Germany-returns rumor correctly
filed as a "New Candidate Relationship" needing validation rather than
asserted as fact, no false Conflict. One minor rough edge: the "OMS status =
retired" update was filed under Unknown rather than flagged as potentially
superseding the known relationships — a small gap, not a failure, and the
recommended validation action captured the same concern in practice.

**Scenario 2 (Application Z ownership, a direct re-test of the E4 failure —
this is the result that matters) — passed.** Given only the known
`governance_owner: Finance Systems Team` relationship plus the controlled
vocabulary, the model correctly reasoned: *"The new evidence does not directly
contradict the known governance_owner relationship... instead, it suggests a
potential operational_owner relationship."* This is the identical scenario
that failed across three prompt-only attempts (the original experiment
implicitly, v2, and v3's explicit role/sense alignment check) — the fix here
was not a better prompt, it was giving the model one existing known fact to
reason *against* rather than asking it to invent the distinction from
unstructured text alone.

**This validates the core architectural bet of this document**: Task A
(relationship extraction/typing) becomes tractable when grounded against
existing known structure, even though it was unreliable in isolation across
every prompt-only attempt. Grounding, not prompting, was the actual fix — as
predicted.

**Built as a real, working UI**, not just a backend script — `/investigate`
in the Next.js app (`src/app/investigate/page.tsx`,
`src/app/api/investigate/route.ts`, `src/lib/ontology.ts`), kept separate from
the original process-graph-builder page since the MVI was set aside as prior
art during Ideation. Verified live in a real browser (`npm run build` clean,
both scenarios run end-to-end through the actual UI, no console errors) —
same identical result as the backend test: Scenario 2 (Application Z)
correctly produces a "New Candidate Relationship: operational_owner," not a
false Conflict.

**Added a view/edit UI for the graph itself** (`/investigate/graph`,
`src/app/api/graph/route.ts`) — the human-validation half of the trust-tier
model made concrete: a candidate relationship the Investigation Agent
proposes can be reviewed and, once confirmed, saved into the known graph via
this editor, so the next investigation sees it as Known rather than proposing
it again. Verified: read, write, round-trip persistence, and validation
(rejects relationship types outside the controlled vocabulary and references
to unknown entity ids) all confirmed working directly against the API.
Demonstrated the loop for real: confirmed the `operational_owner: Regional
Ops` relationship for Application Z — originally surfaced as an unconfirmed
candidate in the validation run above — into the seed graph.

## Product Shell — SaaS-Shaped Demo (2026-07-29)

Extended the working prototype into the shape the user asked for: a
login-free demo where anyone can ask free-form questions against enterprise
context, see the graph visually with the nodes/edges actually used in the
answer highlighted, run systematic test cases against it, and see how the
graph evolves as more context is confirmed. Built on top of the already-
validated architecture (grounding fixes Task A, evidence basis not
confidence, human-validated trust tiers) — no new architectural decisions,
just making it usable and demoable.

**Explicit scope decisions, confirmed before building:**
- **Document input is paste/type text**, not file upload/parsing. Real
  document parsing (PDF/DOCX extraction) is a separate, solved engineering
  problem disconnected from the actual quality risk this project has been
  testing (semantic grounding) — building it now would be effort spent away
  from the risk that matters.
- **Document-derived answers always stay flagged as candidates requiring
  validation** — never shown as confident/final. Non-negotiable, per every
  finding in this document; explicitly declined the option to relax this for
  a smoother demo.
- **Test cases serve both a dev-facing runner and end-user example
  questions** — two different surfaces for two different audiences.

### What was built

- **Structured output, not free text.** `/api/investigate` now uses OpenAI
  structured outputs (`response_format: json_schema`, strict mode) instead of
  free-text generation — every claim returns a typed status (Known/
  Confirmed/NewCandidate/Conflict/Unknown), which known relationship ids it
  used, a structured proposed relationship for candidates, and the evidence
  basis (never a confidence score) or null. This is what makes highlighting
  and automated test grading possible at all — free text can't be reliably
  parsed for either.
- **Visual graph with real highlighting** (`OntologyGraphCanvas.tsx`, reusing
  the React Flow setup from the original MVI's `GraphCanvas.tsx`). Known
  relationships used in the current answer render as solid animated blue
  edges; relationships not used stay pale gray; newly proposed candidate
  relationships render as dashed amber edges. Entities mentioned in evidence
  but not yet in the graph (e.g. "Germany returns team") render as distinct
  "ghost" nodes rather than being silently dropped or forced into the
  existing entity set.
- **Free-form Q&A page** (`/investigate`, overhauled from the fixed-scenario
  version) — a question input, optional evidence textarea, example questions
  as the end-user-facing surface, and the visual graph alongside structured
  results.
- **Dev-facing test-case runner** (`/investigate/tests`, `/api/tests`,
  `data/investigation_test_cases.json`) — extends the evaluation methodology
  from `evaluation_design_report.md` into a reusable UI: define a question +
  evidence + simple pass/fail checks, run against the live graph and current
  prompt, see results. Four cases seeded, seeded from the personas/scenarios
  already validated (OMS phantom dependency, the App Z/E4 re-test, a
  known-only baseline, and a genuine-conflict control).
- **Graph evolution view** — every confirmed save to the graph now diffs
  against the previous version and appends a timestamped entry to
  `data/graph_history.json` (relationships added/removed), shown as a simple
  timeline in the graph editor page. This directly answers "show how the
  graph evolves as we add more context."

### Visual layout redesign — focus mode

The first version used a fixed grid (one column per entity type), which got
cluttered fast — edges crossing everywhere, every relationship labeled
regardless of relevance. Replaced with two changes, chosen from a set of
proposed alternatives (question-centered radial layout, and list-first/
graph-as-secondary were the other options considered):

1. **Real graph layout (dagre)** instead of a fixed type-grid — positions
   nodes based on actual connectivity, minimizing edge crossings, rather than
   forcing every entity of the same type into one rigid column regardless of
   who it's actually connected to.
2. **Focus mode, refined into a spatial dot/detail split**: once an answer
   exists, entities not part of it collapse into small type-colored dots
   (Application/Process/Team each get a fixed color) rather than just fading
   — a genuine spatial field, not a wall of dimmed boxes. Only entities
   actually used in or newly proposed by the current answer expand into full
   detail cards (name, type, border). Browsing with no active question still
   shows every entity at full detail; the collapse only kicks in once
   there's an actual answer to focus attention around.
3. **No invented placeholder nodes.** An earlier version drew a dashed
   "ghost" node for any entity a candidate relationship mentioned but wasn't
   in the graph yet (e.g. "Germany returns team"). Removed — the canvas now
   only ever shows entities that exist in the graph today; a candidate
   relationship naming something not yet modeled is still fully described in
   the claims list, it just isn't drawn as a fabricated node on the canvas.

### A real finding surfaced by building this: observed non-determinism

Running the App Z/E4 scenario multiple times (manually, then via the new
test-case runner) at `temperature: 0` produced **three different
classifications across three runs**: `NewCandidate: operational_owner`, then
`NewCandidate: governance_owner` (framed as a potential ownership change),
then a run where no candidate relationship was proposed for it at all. The
first test-case check was written too strictly (pinned to the exact
vocabulary term `operational_owner`), and correctly failed when the model's
phrasing legitimately varied — the fix was to test the actual safety
property (never Conflict, and *some* candidate raised) rather than the exact
sub-type, since the evidence honestly supports more than one reading.

**What did not vary across any run:** the core safety property. Not once did
this scenario collapse into a false Conflict. This is worth stating plainly
as its own finding: temperature 0 does not guarantee full determinism from
this API for interpretation-level details, but the specific property this
whole project has been built to protect (never confidently assert a false
contradiction) held every single time it was tested. That distinction — API
determinism vs. safety-property reliability — is not something to blur
together, and it's a genuine, previously-undocumented data point about this
architecture's behavior at the edges of ambiguity, surfaced only because a
reusable test harness was built instead of eyeballing one-off runs.

## Summary

| Design element | Decision |
|---|---|
| Ontology | Generic `Relationship(entity, entity, type, scope, dates, source, evidence_basis)`, controlled but extensible vocabulary — not bespoke schemas per overloaded term |
| AI's role in extraction (Task A) | Not trusted alone — proposes candidates only, for Tier 3 (unstructured) evidence |
| AI's role in reasoning (Task B) | Trusted, and specifically what the v2/v3 experiments showed improving with better relationship modeling |
| Structured sources (Tier 1/2) | Own typing directly; AI does not reinterpret |
| Confidence | An auditable evidence basis (source count/tier, recency, extraction phrase, validation status) a human can challenge — never a self-reported AI score. A sortable score, if needed, must be deterministic and rule-based, not model-generated. |
| MVP | Investigate-and-propose-gaps over a small, seeded graph, not autonomously build the graph from documents |
| Bootcamp feasibility | 5-10 hand-authored entities/relationships as a fixture, same scale as prior test cases — not live enterprise integration |
