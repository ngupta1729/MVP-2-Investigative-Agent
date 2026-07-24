# Project Journey

A running log of each bootcamp workflow stage: what problem was in focus, what got
done, what was learned, and what was decided — and why. This is working material,
not the public-facing writeup; the eventual `README.md` gets distilled from these
entries plus `specs/mvi_spec.md`, `reports/participant_profile.md`, and the
[Build Summary artifact](https://claude.ai/code/artifact/8fa3b81b-5f28-40de-bd84-19b8088ff03d).

---

## Orientation — 2026-07-23

**Problem statement**
Businesses spend real time manually drawing workflows (BPMN diagrams, SOPs) and
separately building the automation for them — and the two drift out of sync as the
process evolves. Target users are business/ops teams who need to formalize and
automate a process without doing that translation work by hand.

**Solution (vision, not yet built)**
An AI-native Business Process Operating System. A user describes how their business
works in plain language; the AI interviews them like an experienced Business Analyst
(approvers, exceptions, failure paths, systems of record) until it has enough to build
a canonical process graph — the single source of truth. From that graph the system
generates an interactive diagram, BPMN, an n8n-compatible workflow, and documentation.
Editing any of them updates the underlying graph. Core principle: always modify the
existing graph, never regenerate it from scratch — the same way Cursor edits code
instead of rewriting whole files. Explicitly positioned as "not another chatbot."

**Key insights**
- Came in with a fully-formed product vision already — the real work of orientation
  wasn't articulating the idea, it was separating that full vision from what's
  actually buildable and demoable in a few days.
- Landed on a narrow first test rather than trying to prove the whole system at once:
  can the AI reliably turn an ambiguous conversation into a *structurally correct*
  process graph, and ask the right clarifying questions? Everything else (exports,
  docs, polish) is secondary until that's shown to work.

**Key decisions**
- **Stack:** TypeScript + Next.js end-to-end, React Flow for the diagram, OpenAI API
  for the conversational engine. Chosen specifically because the build happens through
  Claude Code rather than by writing code directly — one language across the whole
  stack keeps things simple for a coding agent to reason about, versus splitting
  across two ecosystems.
- **MVI scope:** chat interface → BA-style clarifying interview → canonical process
  graph (JSON) → live interactive diagram → export to n8n workflow JSON + BPMN XML
  (Mermaid optional).
- **Definition of done:** a ~3-minute demo — describe a process, get clarifying
  questions, watch the graph build live with decision branches and human-vs-automated
  tasks visually distinguished, then export an automation-ready workflow.

**Artifacts produced**
- [`reports/participant_profile.md`](participant_profile.md) — background, project idea, project status
- [`specs/mvi_spec.md`](../specs/mvi_spec.md) — the MVI build target
- [`CLAUDE.md`](../CLAUDE.md) — personalized instructions for building this project
- Workspace structure (`src/`, `specs/`, `reports/`, `data/`, `prompts/`, `utils/`, `tests/`, `temp/`)
- Git commit `01fda31` — "Workflow complete: Orientation Workflow"

**Questions asked, and where they landed**

| Question | Answer / conclusion |
|---|---|
| Do you already have a specific project idea in mind, or are you still exploring options? | Yes — already had the full Business Process OS vision in mind. |
| Tell me about it — what do you want to build and what problem it solves? | Full vision described (AI-native Business Process Operating System, conversation → canonical process graph → synchronized outputs). Captured verbatim in the project idea section of the profile. |
| What does the MVI do, in one sentence — what goes in, what comes out? | User describes a process → AI interviews them → structured process graph, visualized and exported as BPMN + n8n. |
| What's the one thing you're most unsure AI can handle well here? | Getting the graph structure right, and asking good clarifying questions — this became the MVI's defined quality risk. |
| What platform are you planning to build this on? → *(user asked back)* How do I decide? → Are you comfortable writing code, or would you rather work through a coding agent? | Not a coder — would work through Claude Code. Recommendation given: TypeScript/Next.js end-to-end, React Flow, one LLM API. User confirmed, substituting OpenAI's API for the originally-suggested Claude API. |
| Finish the sentence: "I'll know my MVI works when I can demo ___." | The full 3-minute demo scenario — conversation → live clarifying questions → graph building on screen → export to n8n + BPMN in one sitting. Became the MVI's definition of done. |
| Closing reflection: how did your understanding of the project evolve? | Realized the real shift was scope, not the idea itself — separating the full product vision from a narrow, buildable first test; also reframed "simple tech stack" around being directed through Claude Code rather than writing code personally. |

---

## Build — 2026-07-24

**Problem statement**
Same as Orientation, sharpened by actually building: the real open question isn't
"can we render a diagram or export BPMN" (mechanical, solved by libraries) — it's
whether the AI can turn one conversational turn into a *complete and accurate* graph
edit, especially when a user packs several facts into a single answer.

**Solution / what got built**
A working MVI: chat panel + live React Flow graph side by side, backed by an
`/api/chat` route that calls OpenAI with a forced structured tool call (never free
text) so every turn returns a graph patch — an explicit diff, not a full graph
rewrite. Three export functions (n8n JSON, BPMN XML, Mermaid) all convert the same
graph object through one shared layout algorithm, so they can't structurally
disagree with each other. Verified end-to-end: direct API replay of a full two-turn
interview producing a correctly branched 10-node graph, plus a real headless-browser
walkthrough (Playwright) confirming the chat, live diagram, and export download all
work with no console errors.

**Key insights**
- Found and fixed a real bug during testing: the model could omit an edge's `id`,
  which crashed the BPMN export downstream. Root cause was a JSON schema that didn't
  mark `id` as required — fixed at the schema level, plus a defensive fallback in the
  patch-apply code so a malformed edit can never crash the app again.
- Found the actual quality risk the MVI was built to surface: the AI's chat reply
  would sometimes describe *more* graph changes than it actually applied — e.g.
  claiming it added five things after a dense multi-fact answer, when only one
  actually landed in the graph. The mismatch was invisible unless someone manually
  diffed the chat text against the graph state.

**Key decisions**
- **Server-generated change summary, not AI-narrated.** The "what changed" text
  shown in chat is now built directly from the applied patch — never from the
  model's own words — so it's structurally impossible for it to claim a change that
  didn't happen. The model's free text is now restricted to only its next question.
  This is the direct fix for the insight above: it doesn't stop the AI from
  under-capturing a dense answer, but it makes under-capture visible immediately
  instead of silently hidden.
- **Reordered the structured-output schema** so the model commits to the graph patch
  before writing its message, and added an explicit instruction to enumerate every
  distinct fact in a dense answer — a cheap complement to the summary fix above.
- **Kept exports as pure functions of one graph** (n8n / BPMN / Mermaid), all sharing
  one layout algorithm, rather than letting each format drift independently.

**Artifacts produced**
- Working Next.js app: `src/lib/graph.ts` (data model, patch engine, change summarizer), `src/lib/export.ts` (n8n/BPMN/Mermaid converters), `src/app/api/chat/route.ts` (OpenAI integration), `src/components/ChatPanel.tsx`, `src/components/GraphCanvas.tsx`, `src/app/page.tsx`
- Production build verified (`npm run build` clean, zero type errors)
- Live end-to-end test: real OpenAI calls via direct API replay + a headless-browser walkthrough (Playwright), confirming chat → graph → export with no console errors
- [Build Summary artifact](https://claude.ai/code/artifact/8fa3b81b-5f28-40de-bd84-19b8088ff03d) — published, shareable architecture + design-choices writeup
- This journal ([`reports/journey.md`](journey.md))

**Questions asked, and where they landed**

| Question | Answer / conclusion |
|---|---|
| How would you like to provide your OpenAI API key for live testing? | Asked "what is the safest way to share key with you?" — concluded: never paste it into chat; add it directly to `.env.local` outside the conversation (gitignored, never enters the transcript). |
| *(User)* What does the model-narration-vs-patch-mismatch finding mean, with an example? | Walked through the real failure case: model's chat reply claimed 6 graph additions, only 1 actually landed. Concluded: a genuine quality-risk finding (the MVI doing its job), not an app bug. |
| *(User)* Have you created any system prompts in this build? | Yes — shared the full `SYSTEM_PROMPT` text and its location (`src/app/api/chat/route.ts`). |
| *(User)* What changes can be made to the prompt to tighten this gap? | Presented four options (reorder schema / grounding rule / fact-by-fact extraction / server-generated message), recommending the first two as a cheap starting point. |
| *(User)* Why recommend the cheap options if the strong one kills the problem outright? | Conceded the point: only the server-generated-message option (#4) structurally guarantees no mismatch — the others are still just instructions to the same model that already drifted. Proposed a hybrid as middle ground. |
| Which approach do you want — the hybrid, or fully server-generated messages? | User chose #4 (fully server-generated change summary). Implemented, tested against the original failure case plus 3 replays — all now report accurately. |
| How should this journal live in the repo — one evolving README, or a separate running journal? | Separate running journal (`reports/journey.md`); `README.md` gets written once, at publish time, distilled from the journal and other artifacts. |

---

## Iteration — Schema Redesign & Reliability Hardening — 2026-07-24

**Problem statement**
Real usage of the Build-stage MVI surfaced two different problems. First, real
application bugs: the chat input box disappeared after ~3 turns, and the diagram
reshuffled itself messily whenever an answer required inserting something in the
middle of the process rather than at the end. Second, and deeper: the four-type
schema's optional fields (`role`, `isEnd`, `systemOfRecord`, `branchType`) were
routinely skipped by the AI despite explicit prompt instructions to fill them —
including the model declaring a graph "complete" twice while missing a required
field. The real question stopped being "can the AI describe a plausible process"
and became "can the AI even be prevented from emitting an incomplete one."

**Solution / what got built**
Two real bugs fixed (a `min-h-0` flexbox scroll-containment fix for the input box;
position-preservation plus neighbor-relative placement so new nodes no longer
reshuffle the whole canvas). A first pass extended the schema with optional fields,
which live testing showed wasn't reliable enough on its own — the AI could and did
ignore them. That led to research into real prior art (the BPMN standard itself,
plus direct competitors — Pipefy, n8n, ServiceNow, Flowise, and Ardoq/ShiftX) before
a full schema rewrite: five BPMN-grounded node kinds (`start_event`, `end_event`,
`intermediate_event`, `task`, `gateway`), `Lane` and `DataObject` as first-class,
required entities, and — the highest-leverage change — OpenAI **strict mode**, which
constrains the model's output at generation time so an incomplete node literally
cannot be emitted, rather than just discouraged via prompt wording. Swimlane
rendering, a click-to-select detail panel, an on-canvas legend, and upgraded exports
(real BPMN pools/lanes with typed events, smarter n8n node-type mapping) followed to
match. Refined once more based on direct comparison against Pipefy's and
ServiceNow's real swimlane/pool conventions: lanes restricted to person/role/team
only, with systems moved exclusively into `DataObject`.

Extended further, still within this same phase: mapping the product against
Ardoq/ShiftX's own stated roadmap (accessibility beyond the process team, AI-native
generation, connecting process to architecture, roadmap discipline) surfaced a real,
buildable gap — every `ProcessGraph` was an island, with no way for "Payroll"
modeled in one process to relate to "Payroll" modeled in another. Rather than defer
this to MVP2, a cross-conversation entity registry was built directly into the MVI:
`Lane` and `DataObject` entities now persist in a shared, file-backed registry and
resolve by name across conversations, with a deterministic backfill pass that
repairs any node referencing a known entity the model forgot to formally declare.

**Key insights**
- Optional fields plus prompt instructions are not a reliable enforcement
  mechanism — even explicit "ask for this on every X" language was ignored live,
  more than once, including the model claiming a graph was complete while it wasn't.
  The fix that actually worked was making the schema itself refuse an incomplete
  object (strict mode), not writing a better prompt.
- Researching real, established prior art beat guessing at "what fields should this
  have" from first principles, repeatedly. The requirement that every node have a
  lane came directly from BPMN's own swimlane convention; the decision to keep
  systems out of lanes came directly from comparing Pipefy's and ServiceNow's actual
  conventions — not from internal brainstorming.
- The reliability discipline built for the AI-authored path (deterministic
  summaries, structural completeness checks, never trusting a self-report) turned
  out to be the strongest candidate for real competitive defensibility — not the AI
  chat feature itself, which a well-resourced competitor like ServiceNow could copy
  in a product cycle, but applying that same discipline to direct canvas editing
  too, which no incumbent has had to solve because none of them interleave
  AI-authored and human-authored edits on the same object. Scoped as a design doc,
  not yet built.
- Reusing a known entity by id isn't the same as declaring it. Live testing showed
  the model referencing an existing registry entity directly on a node's `lane` or
  `writes` without also calling `add_lane`/`add_data_object` to attach it to *that*
  graph — leaving it orphaned from swimlane rendering and BPMN's lane grouping
  despite the id being technically valid. Same lesson as the rest of this phase:
  caught and fixed with a deterministic repair, not a stronger instruction.

**Key decisions**
- Adopt OpenAI strict-mode structured outputs for the graph patch schema —
  `additionalProperties: false`, every field required (nullable standing in for
  "optional") — the single highest-leverage reliability fix of this phase.
- Rebuild the node model around BPMN's five real flow-element kinds instead of the
  original bespoke four-type model.
- Add `Lane` (required on every node) and `DataObject` as first-class entities,
  replacing ad hoc `role`/`systemOfRecord` string fields.
- Restrict `Lane.type` to person/role/team only — a lane answers "who's
  accountable," never "what software." Systems live exclusively in `DataObject`,
  referenced via a task's `reads`/`writes`.
- Scope a runtime layer (process instances, a human task inbox) and a unified
  AI+canvas patch pipeline as explicit future-state / MVP2 design work — documented
  as artifacts, not built now, to keep the MVI's scope disciplined.
- Build the entity registry (Lane + DataObject reuse across conversations) now, in
  the MVI, rather than deferring it — a file-backed store, not a database, matching
  the amount of infrastructure an MVI actually needs.
- Keep Capability (a saved process referenceable as a `sub_process` node — BPMN's
  real Call Activity concept) as documented future work only. It depends on the
  same persistence layer the registry works around with a flat file for now, and
  wasn't part of what was asked for in this pass.

**Artifacts produced**
- Code: `src/lib/graph.ts` (full rewrite — 5-kind schema, Lane, DataObject, strict
  JSON schema, completeness check), `src/app/api/chat/route.ts` (rewritten system
  prompt, `strict: true`), `src/lib/export.ts` (rewritten n8n/BPMN/Mermaid
  exporters), `src/components/GraphCanvas.tsx` (new shapes, real swimlanes, detail
  panel, legend), `src/components/ChatPanel.tsx` + `src/app/page.tsx` (input-box fix)
- [Schema Diagram artifact](https://claude.ai/code/artifact/c7316dc7-dad3-4f87-982f-a01ab0bbb47b) — proposed, then updated to reflect the implemented, role-only-lane schema
- [Competitive Positioning artifact](https://claude.ai/code/artifact/aa992c72-1105-4947-a911-f8b87b73664a) — honest comparison against n8n, Pipefy, ServiceNow, Flowise
- [Unified Patch Pipeline artifact](https://claude.ai/code/artifact/b41fb6dc-0a51-4bcc-bd0f-2542841ead75) — design doc for keeping AI and direct canvas edits honestly in sync
- [Build Summary artifact](https://claude.ai/code/artifact/8fa3b81b-5f28-40de-bd84-19b8088ff03d) — rewritten to match the current schema (was left stale after the first rewrite — caught and fixed in this same phase)
- Git commits `844ced5` (schema rewrite + bug fixes), `3de9dd5` (lane restriction),
  `fa6ec60` (entity registry)
- `src/lib/registry.ts` — file-backed registry, name-based resolution, deterministic
  backfill repair
- [Shared Registry & Capabilities artifact](https://claude.ai/code/artifact/c1377c74-e193-45a7-bdec-543eb3e12535) — design doc for all three (registry, resolution, Capability); registry and resolution built this phase, Capability left as documented future work

**Questions asked, and where they landed**

| Question | Answer / conclusion |
|---|---|
| The chat input box disappears after 3 turns | Missing `min-h-0` on a flex child let the message list grow instead of scroll — fixed at two nested levels. |
| The visual diagram gets messy when an insertion isn't at the end | Full layout recompute on every turn was the cause — fixed via position preservation plus neighbor-relative placement for new nodes only. |
| What are the key components of a process model, and what does this app cover? | First honest gap analysis — actors/roles, end states, systems, and branch-type semantics were all missing or unenforced. |
| I want all the components | Clarified scope via a direct choice: the structural set (role, end state, branch type, systems) now, timing/metrics/governance deliberately deferred. |
| Why does the event node have no system of record or "who performs it"? | Traced to the prompt telling the AI role was "most relevant for human_task," deprioritizing it everywhere else — the root cause that motivated the full redesign. |
| The schema shouldn't be decided by the prompt, it should be defined — what's the correct schema for modeling any business process? | Designed the 5-kind BPMN-grounded schema with Lane and DataObject, grounded in the real standard rather than invented — published as the Schema Diagram artifact. |
| Implement it | Full schema rewrite, OpenAI strict mode adopted, verified live end-to-end. |
| Is it okay to mix role and system in swimlanes? What if multiple roles collaborate on one job? | Led to researching Pipefy's and ServiceNow's real conventions, which surfaced both the role-only-lane fix and an unrelated, still-open join-semantics gap (multiple edges converging on one node — ambiguous whether it needs all predecessors or just one). |
| What can we do so our future state has a moat against ServiceNow, with both conversation and a real canvas? | Conceded AI-chat alone isn't a moat — it's copyable. The defensible part is keeping AI-authored and human-authored edits honestly in sync, which no incumbent has had to solve. Written up as the Unified Patch Pipeline design doc. |
| I agree lanes should only be roles — make the changes | Implemented and verified live; this same phase. |
| Are all artifacts updated as well? | No — caught Build Summary describing a schema that no longer existed. Rewritten with real, freshly-verified output; this journal entry added to close the gap. |
| How will Ardoq's focus on ShiftX be covered by this product? | Mapped their four stated roadmap pillars against actual coverage: strong on natural-language generation and reliability rigor, no coverage at all on tiered stakeholder views, document ingestion, or an enterprise-scale architecture graph. |
| What can I add to address connecting process to architecture? | Proposed a shared Lane/DataObject registry, deterministic entity resolution, and a Capability concept for reusable processes. |
| I think we need 1, 2, 3 — Capability is nothing but processes or units of process as building blocks | Simplified the Capability design to exactly BPMN's Call Activity concept — a saved process referenced from another, not a new abstract entity type. Published as the Shared Registry & Capabilities design doc. |
| In MVI, it should add users with roles and systems to a central registry, and validate new vs. existing | Scoped down to items 1+2 (registry + resolution), Capability left as documented future work. Implemented now rather than deferred; found and fixed the orphaned-entity-reference gap during live testing. |

---

## Next up

- **Demo the MVI**, even informally, before running the Ideation workflow — per the
  original orientation guidance, Ideation shouldn't start before something real has
  been built and shown.
- **MVP2 direction is now scoped, not built:** a runtime layer (process instances, a
  human task inbox) and the unified AI+canvas patch pipeline are both documented as
  design work (see Artifacts above) — deliberately left for after a demo, not before.
