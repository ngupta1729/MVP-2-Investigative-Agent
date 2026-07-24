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

## Next up

- **Ideation workflow** — once the MVI has been demoed (even informally), reflect on
  what was built and design the next experiment. Not started yet.
