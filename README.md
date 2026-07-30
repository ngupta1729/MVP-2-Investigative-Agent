# Investigation Agent

**Ask a question about how your organization actually works. Get back what's confirmed, what's newly suggested, what conflicts, and what's genuinely unknown — never a confident-sounding guess dressed up as fact.**

This is an AI agent that reasons over a small, known enterprise graph plus new, messy evidence (emails, tickets, Slack messages) to answer change-impact questions — *"can we retire this system?", "who actually owns this application?"* — the way a careful business analyst would: separating what's actually true from what's merely suspected, and refusing to manufacture certainty it doesn't have.

It replaced an earlier prototype of a conversational BPMN/process-diagram builder https://github.com/ngupta1729/ProcessOS-MVP after that prototype was pressure-tested against the real problem and found wanting — see [The Pivot](#the-pivot) below. Everything in this repo is the result of that restart: a new problem definition, a new set of experiments, and a product built directly on top of what those experiments proved and disproved.

# Snapshots of Prototype - https://www.linkedin.com/posts/nikhilgupta1985_in-the-mvp-i-started-with-a-simple-assumption-ugcPost-7488013944234786816-yMWQ/?utm_source=share&utm_medium=member_desktop&rcm=ACoAAAElrE0B8QQ9ZWGCJrJVctSWCQ-E0Mv8u1g

In the MVP, I started with a simple assumption: 

"If we could capture processes better, AI could help teams understand and improve them."

But the harder question quickly became:
"What happens if we change this system, process, or capability?"

To answer that, you need to connect a reality most enterprises already have:
📄 Process knowledge in Confluence
⚙️ Incidents and workflows in ServiceNow
🚀 Delivery context in Jira
🤝 Customer and business relationships in CRM systems
🏛️ Architecture knowledge spread across repos and people’s heads

The challenge isn't the lack of information.

It's the lack of connected context.

So I built a prototype to explore:
Can AI reason over this complexity safely?

The goal wasn't to make AI confidently answer enterprise questions.

It was to build with trust by design:
✅ Every conclusion traces back to evidence
✅ Facts are separated from assumptions
✅ Conflicts are surfaced, not hidden
✅ Uncertainty is visible

I tested this through adversarial experiments using stale documentation, conflicting sources, incomplete ownership info and ambiguous relationships.

The biggest learning:

The problem wasn't just AI reasoning.

AI cannot reliably infer enterprise meaning from disconnected information. 

It needs a foundation.

A structured understanding of the enterprise:
→ processes
→ systems
→ teams
→ capabilities
→ relationships
→ evidence

That led to a new direction:

🌐 Enterprise Context Graph
A living map of how work gets done - giving AI the context to reason safely and helping organisations understand the impact of change before they act.

---

## The problem

Large organizations can't reliably answer *"what happens if we change this?"* Operational knowledge is fragmented across BPMN diagrams, Confluence, ServiceNow, Jira, EA repositories, and tribal knowledge, with no continuous connection between them. Answering a question like "can we retire this system" today means days of workshops, spreadsheets, and interviews — and the answer still isn't fully trustworthy once you have it.

Three concrete moments converge on the same underlying job:

| Persona | Their question |
|---|---|
| An EA head | "Can we replace this ERP system in a week?" |
| A process owner | "How does onboarding actually work today, before I can improve it?" |
| A platform owner | "Nobody agrees on what this process even is — how do I automate it?" |

**Unifying job:** *help me understand the current state well enough to make a confident change.*

**Desired state:** a trustworthy, evidence-backed answer to "what's affected" in minutes-to-hours, with explicit confidence and explicit unknowns — not false certainty.

## The Pivot

An earlier prototype took a different bet: describe a process in plain language, get back a visual diagram, export it to BPMN/n8n. It worked. Pressure-testing it against the actual problem above surfaced an honest admission: **it didn't solve any of it.** It replaced *drawing* a process with *describing* one — useful, but a narrower, more mechanical value than "help me trust what's actually true about a process I don't fully understand." That prototype was deliberately set aside as prior art, not extended, and this project restarted fresh around the harder problem.

## The riskiest assumption

The first instinct was that the hard part would be **AI reasoning quality** — can an LLM think through a change-impact question well. That assumption was explicitly challenged and rejected in favor of a harder, more existential risk: **the data layer** — can you get permissioned, sufficiently fresh, trustworthy structured knowledge out of messy, contradictory, multi-source enterprise reality in the first place? Reasoning over a clean graph turned out to be comparatively tractable; reconstructing that graph reliably from raw, unstructured evidence is not.

Since real enterprise system access wasn't available to test the data-integration problem directly, the experiment isolated the piece that *could* be tested: **can the reasoning layer be trusted with incomplete, contradictory evidence**, given a small, seeded, already-known graph as ground truth?

## What the experiments actually found

This is the part worth reading closely — it's the reason the product looks the way it does.

### Round 1 — the core bet holds, but not the way expected

Two adversarial test cases (a regional contradiction over CRM usage; a "phantom dependency" rumor about a retired system), run as blind, stateless model calls, graded against a claim ledger **locked before the model ran** (no moving the goalposts after seeing output).

**Result: passed.** No fabricated evidence, no confident false statements on high-severity claims, both designed traps caught correctly. But it failed in a more interesting way than feared — it wasn't reckless, it was *imprecise*: a single person's hedge ("I think returns might still use it, but I'm not sure") got filed under **Conflict**, a category the system explicitly defines as *two sources disagreeing*. This reframed the whole risk: not "does the AI hallucinate," but "does the AI have the right vocabulary of uncertainty at all."

### Round 2 — scaling the taxonomy test, and the one case that mattered

Scaled to 12 systematically-graded cases (a locked confusion-set, not a random benchmark) isolating exactly that question. 11 passed cleanly. The one that didn't (**TAXCONF-07**) reproduced the identical failure: an unverified rumor against a formally "retired" status collapsed into a false Conflict — this time inside a supposedly-scoped test batch, which made it diagnostic rather than a one-off.

### Round 3 — the decisive finding: some failures don't respond to better prompting

A follow-up isolated a second, more persistent failure trigger: **semantic role overloading** — a term like "owner" that has multiple valid enterprise meanings (governance owner vs. operational owner vs. technical owner). Two further rounds of increasingly sophisticated prompt engineering were tried against this specific failure:

| Prompt version | What it added | Result |
|---|---|---|
| v1 | Baseline 4-state classifier | Fails the "owner" ambiguity case |
| v2 | Explicit claim-relationship tagging (Supports/Contradicts/Qualifies...) before classifying | Fixed one failure mode, **regressed** another, and failed the ownership case *more confidently* |
| v3 | + explicit claim statement, + a role/sense alignment check *specifically designed to catch this* | **Still failed** — the model explicitly reasoned "both refer to governance ownership," collapsing the distinction it was directly instructed to check for |

**The conclusion, stated narrowly on purpose:** this is not "LLMs can't reason about enterprise uncertainty." It is — *a model cannot reliably check for a semantic distinction it does not already possess.* Prompting can fix a model's reasoning process; it cannot hand the model semantics that were never given to it. That's a boundary of what prompting alone can do, not a tuning problem, and it ruled out further prompt iteration as the next useful move.

### The fix that actually worked: grounding, not prompting

Instead of asking the model to *invent* the governance-vs-operational distinction from raw prose, it was given the distinction as **existing known context** — a small graph where "Application Z → governance_owner → Finance Team" is already a stated fact — and asked to reason about new evidence *against* that fact, not derive the fact itself from scratch.

Same exact scenario that failed across three consecutive prompt-only attempts (v1 implicitly, v2, v3's explicit alignment check) — this time: *"The new evidence does not directly contradict the known governance_owner relationship... instead, it suggests a potential operational_owner relationship."* Correctly proposed as a new candidate, never asserted as a conflict.

**This is the single most important result in this repo.** Grounding — not better prompting — is what fixed the failure. The architectural conclusion drawn from it shapes everything downstream: an ontology/graph isn't a nice-to-have layered on top of the AI, it's a prerequisite for trustworthy reasoning at this kind of ambiguity.

## Design decisions, and why

| Decision | What it means | Why |
|---|---|---|
| **Task A vs. Task B split** | The AI is not trusted to *extract/type* relationships from raw unstructured text alone (Task A — proven unreliable). It *is* trusted to *reason* over already-typed relationships (Task B — proven capable). | Directly derived from the v1→v2→v3 experiment sequence above, not designed in the abstract. |
| **Trust-tiered evidence** | Tier 1 (structured, authoritative — CMDB, governance registry): AI does not reinterpret. Tier 2 (structured but inferred): AI assists, preserves provenance. Tier 3 (unstructured — email, Slack): AI proposes *candidates only*, never facts. | The AI should not be the owner of enterprise semantics — it's a reasoning layer over them, and a proposal engine for what's missing. |
| **Evidence basis, not a confidence score** | Every candidate claim carries source count, source tier, recency, the exact extraction phrase, and validation status — never a number like "confidence: 0.62." | A model-generated confidence score recreates the exact failure this project is built to avoid: *"the AI sounds precise, therefore the human trusts it."* A number without an auditable derivation is presentation, not confidence. If a sortable score is ever needed, it must be deterministic and rule-based — never model-generated. |
| **Recommendations, not silent edits** | Every candidate relationship requires explicit human confirmation before it becomes "known." The agent never autonomously edits the graph. | Humans stay accountable for enterprise-affecting decisions; the agent prepares the ground, it doesn't decide. |
| **Never invent unsupported structure** | A candidate relationship is only drawn on the graph if both entities already exist; a plausible-but-unevidenced relationship is stated as a possibility in the claims list, never fabricated as a node. | A plausible-but-unevidenced relationship is a possibility, not a fact — including visually. |
| **Seeded graph, not autonomous ingestion** | The known graph is small and hand-authored (11 entities, 8 relationships), not scraped/ingested from live systems. | The live-ingestion problem (real Task A, at scale, against real enterprise systems) is a much harder, separate risk this prototype deliberately doesn't attempt to solve yet — see [What's not built](#whats-honestly-not-built-yet). |

## What's built

- **Structured-output reasoning** (`/api/investigate`) — OpenAI structured outputs (`response_format: json_schema`, strict mode), not free text. Every claim returns a typed status (`Known` / `Confirmed` / `NewCandidate` / `Conflict` / `Unknown`), which known relationship ids it relied on, a structured proposed relationship for candidates, and an evidence basis (or `null`) — never a confidence score. This is what makes both real-time graph highlighting and automated test grading possible at all.
- **Free-form Q&A demo** (`/investigate`) — ask any question, optionally paste new unstructured evidence, get back a claims panel color-coded by status plus a live graph.
- **Visual graph with real highlighting** (`OntologyGraphCanvas.tsx`, React Flow + dagre auto-layout) — known relationships actually used in the current answer render as solid highlighted edges; everything else is present but dimmed, not hidden or resized into a separate visual class. Newly proposed relationships render as dashed edges; an entity a proposal names that doesn't exist in the graph yet still renders — as a clearly-labeled "new evidence, not yet in graph" card classified by type (Application/Process/Team) read directly from the evidence text, never dropped silently and never invented as a full ghost fact.
- **Dev-facing test-case runner** (`/investigate/tests`, `/api/tests`) — the evaluation methodology from the experiments above, made reusable: define a question, evidence, and pass/fail checks; run against the live graph and current prompt; see results. Seeded with the four scenarios that drove every design decision above (the phantom-dependency trap, the ownership-ambiguity re-test, a known-only baseline, a genuine-conflict control).
- **Graph evolution / history** (`/investigate/graph`) — every confirmed edit diffs against the previous version and appends a timestamped entry (relationships added/removed) to a visible timeline. This is the human-validation loop made concrete: a candidate the agent proposes can be reviewed and, once confirmed, becomes part of the known graph the *next* investigation reasons from.

## A real finding, documented honestly: non-determinism

Running the ownership-ambiguity scenario multiple times at `temperature: 0` produced three different sub-classifications across three runs (`operational_owner`, then `governance_owner`, then no candidate proposed at all). Worth stating precisely: **`temperature: 0` did not guarantee full determinism on interpretation-level detail** — but the one property this entire project is built to protect (never confidently assert a false contradiction) held in every single run. That distinction — API determinism vs. the actual safety property — is not blurred together here, and it's a genuine data point about this architecture's behavior at the edges of ambiguity, surfaced only because a reusable test harness exists instead of eyeballing one-off runs.

## What's honestly not built yet

- **No live enterprise data ingestion.** The graph is a small, hand-authored fixture (11 entities, 8 relationships) — the harder problem of reliably extracting structured relationships from real ServiceNow/EA-repo/Jira systems at scale remains open and untested, by design (see [The riskiest assumption](#the-riskiest-assumption)).
- **No autonomous graph construction.** The agent never builds or edits the known graph on its own — every addition is a proposed candidate awaiting explicit human confirmation.
- **No runtime process telemetry as an evidence source yet.** Execution logs from whatever system actually runs a process (ServiceNow workflow history, real usage patterns) would likely be the highest-trust evidence source available — higher-trust than a governance document, since it reflects what actually happened rather than what was recorded — but isn't wired in yet.
- **No document upload/parsing.** Evidence is pasted as text, not extracted from PDFs/DOCX — a separate, largely-solved engineering problem, deliberately not built now since it's disconnected from the actual risk this prototype tests (semantic grounding, not document parsing).

## Tech stack

Next.js (App Router) + TypeScript, end to end. React Flow + dagre for the graph visualization. OpenAI API (`gpt-4o`, structured outputs in strict mode) for the reasoning engine.

## Getting started

```bash
npm install
cp .env.local.example .env.local   # add your own OPENAI_API_KEY
npm run dev
```

Open `http://localhost:3000/investigate` and ask a question.

## Project structure

```
src/
  app/
    investigate/
      page.tsx              # Free-form Q&A demo
      graph/page.tsx         # Graph view/edit + evolution history
      tests/page.tsx         # Dev-facing test-case runner
    api/
      investigate/route.ts  # Structured-output reasoning endpoint
      graph/route.ts        # Graph read/write + history diffing
      tests/route.ts        # Test-case execution + grading
  components/
    OntologyGraphCanvas.tsx  # React Flow + dagre visual graph, highlighting, candidates
  lib/
    ontology.ts              # Graph types, load/save/validate, history diffing
    investigate.ts           # Shared reasoning call, structured schema, citation validation
prompts/
  investigation_agent_prompt.txt  # The grounded system prompt (final, in production use)
  prompt_v2.txt, prompt_v3.txt    # The two prompt-only iterations tested and superseded
  final_prompt.txt                # v3, explicitly labeled: best prompt-only attempt, not a solved fix
data/
  enterprise_graph_seed.json       # The seeded known graph (ground truth fixture)
  investigation_test_cases.json    # Test cases behind the /investigate/tests runner
  evaluations_data.csv              # The 12-case locked evaluation ledger (TAXCONF + E1-E4)
  graph_history.json                # Timestamped diff log of confirmed graph edits
reports/
  problem_definition.md             # Problem statement, personas, solution options, selection
  experiment_plan.md, experiment_results.md   # Round 1 — the initial adversarial test
  evaluation_design_report.md       # Rounds 2-3 — the full taxonomy/semantic-grounding investigation
  evaluation_results.md             # Systematic execution summary and patterns
  prompt_iterations.md              # v1/v2/v3 prompt version history
  enterprise_ontology_design.md     # The product-design bridge from findings to architecture
  journey.md                        # The full, dated build log
```

## Reports

The reasoning behind every decision above is written up in full, as it was made, not reconstructed after the fact:

- [`reports/problem_definition.md`](reports/problem_definition.md) — the problem, the personas, the four solution options considered, and why this one was selected
- [`reports/experiment_plan.md`](reports/experiment_plan.md) / [`experiment_results.md`](reports/experiment_results.md) — the first adversarial test and its results
- [`reports/evaluation_design_report.md`](reports/evaluation_design_report.md) — the full taxonomy-confusion and semantic-grounding investigation, including the v2/v3 prompt experiments and the final architectural conclusion
- [`reports/prompt_iterations.md`](reports/prompt_iterations.md) — the complete prompt version history
- [`reports/enterprise_ontology_design.md`](reports/enterprise_ontology_design.md) — how the experimental findings became the actual product architecture
- [`reports/journey.md`](reports/journey.md) — the full, dated build log
