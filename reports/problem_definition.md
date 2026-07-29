# Problem Definition — Enterprise Investigation Agent

**Created:** 2026-07-28, during the Ideation workout (steps `frame_the_problem`
through `select_your_best_solution`). See [`journey.md`](journey.md#ideation--2026-07-28)
for the decision to treat the built MVI as prior art only, not the base for this
problem — this document targets a deliberately new, narrower scope than either the
MVI or the full ShiftX-scale vision.

## Problem Statement

Large organizations can't reliably answer "what happens if we change this?" because
operational knowledge is fragmented across BPMN diagrams, Confluence, ServiceNow,
Jira, EA repositories, and tribal knowledge, with no continuous connection between
them. This turns confident change into expensive detective work.

**Unifying job across concrete scenarios:** "Help me understand the current state
well enough to make a confident change" — validated against three distinct personas:
an EA head answering "can we replace SAP?" in one week; a process owner asked to cut
onboarding time who must first rediscover how the process actually works; a
ServiceNow platform owner who can't automate a process nobody agrees on the
definition of. Different entry points, same underlying job — intentionally kept as
one platform serving multiple personas rather than picked down to a single one.

**Current state → desired state:** today, answering these questions takes workshops,
spreadsheets, and interviews over days-to-weeks, and the answer still isn't fully
trustworthy. Desired state: a trustworthy, evidence-backed answer to "what's
affected" in minutes-to-hours, with explicit confidence and explicit unknowns rather
than false certainty.

## Constraints (non-negotiable)

1. **Every answer must be explainable** — no claim without a traceable evidence
   chain (this is the single biggest constraint; "AI chatbot" → "AI analyst").
2. **Know when you don't know** — optimize for precision over recall; uncertainty
   is information, not a gap to paper over.
3. **Don't replace the system of record** — become the reasoning layer across
   ServiceNow/SAP/Jira/Confluence/EA repos, not a replacement for them.
4. **Recommendations, not silent edits** — humans stay accountable for changes.
5. **Respect permissions** — the reasoning layer inherits existing access controls;
   never surface what the asker couldn't already see.
6. **Freshness is tracked** — every fact carries when it was last confirmed and by
   whom.
7. **Never infer unsupported structure** — a plausible-but-unevidenced relationship
   is stated as a possibility, not a fact.
8. **Reason over a graph/structured context, not free text alone.**
9. **Meet users in their existing tools** rather than requiring a new workflow.
10. **Optimize for decisions, not documentation** — the product should shorten the
    path from "should we change this?" to a confident answer.

## Assumption Challenged

Initial assumption: the hard part is AI reasoning quality (can an LLM answer
"what breaks if we change X" well). **Challenged and rejected** in favor of: the
harder, more existential risk is the **data layer** — can you get permissioned,
sufficiently fresh, trustworthy structured knowledge out of messy, contradictory,
multi-source enterprise reality in the first place. Reasoning over a clean graph is
comparatively tractable; reconstructing the graph from real-world mess is not.

**Bootcamp-scale implication:** since real enterprise system access isn't available,
the data-integration risk can't be tested directly. The experiment therefore
isolates the reasoning-under-uncertainty assumption alone, using a synthetic but
deliberately adversarial ("epistemic mess," not "cosmetic mess") evidence pack — see
[`experiment_plan.md`](experiment_plan.md).

## Solution Options Considered

| Approach | Persistent state | AI autonomy | Main value | Biggest risk |
|---|---|---|---|---|
| Living Enterprise Graph | Yes | High | Enterprise memory, compounding value | Data quality / ingestion at scale |
| Investigation Agent | No | Medium | Faster on-demand discovery | Inconsistency across repeated queries |
| Uncertainty Mapper | Partial | Low | Trust and transparency, lowest hallucination risk | Less "magical" in demos |
| Change Impact Simulator | Some | Medium-high | Decision-centric, clear ROI | Narrow scope; may be a UX wrapper over the others rather than a distinct engine |

## Selected Solution

**AI Investigation Agent with Uncertainty-Map output** — a hybrid of the
Investigation Agent (searches and connects a given evidence pack on demand) and the
Uncertainty Mapper (refuses to overstate: outputs Confirmed / Likely / Conflict /
Unknown, each with cited evidence).

- **Autonomy boundary:** Medium — investigates and reasons over a provided evidence
  pack; does not persist or own a knowledge graph; does not auto-act.
- **Human touchpoint:** humans resolve everything flagged Conflict or Needs
  Validation; humans make the actual decision (retire/keep/migrate) — the agent
  prepares the ground, it doesn't decide.
- **Success metrics:** groundedness, contradiction detection, confidence
  calibration, and actionability (full rubric and pass/fail gate in
  [`experiment_plan.md`](experiment_plan.md)), with a north-star metric of 0% unsafe
  answers (a confidently wrong statement on a critical decision) — not raw accuracy.
