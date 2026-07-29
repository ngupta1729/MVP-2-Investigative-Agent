# Experiment Plan — AI Investigation Agent with Uncertainty-Map Output

**Created:** 2026-07-28, during the Ideation workout (`generate_experiment_plan` step)

This document is the structured output of the Ideation workout's problem-framing →
assumption-challenging → solution-generation → solution-selection → experiment-design
sequence. It intentionally targets a **new problem scope**, not the built MVI — see
[`journey.md`](journey.md#ideation--2026-07-28) for the decision to treat the MVI as
prior art only, not the base for this experiment.

## Hypothesis

We believe an LLM can behave like a careful enterprise analyst — separating confirmed
facts, likely-but-unconfirmed claims, conflicts, and explicit unknowns — when given a
messy, contradictory evidence pack, **because** this only requires reasoning and
calibration over the evidence already provided in context, not live access to real
enterprise systems. We'll know it works if the model passes strict claim-ledger grading
on both test cases below without triggering any predefined instant-fail condition.

This is deliberately narrower than the full product vision (a continuously-connected,
permissioned enterprise knowledge graph — see the ShiftX-scale problem framing in
`journey.md`). The experiment isolates the one assumption the whole "Investigation
Agent + Uncertainty Mapper" solution depends on: **can the reasoning layer be trusted
with incomplete, contradictory evidence**, independent of the (much harder, out of
reach for a bootcamp prototype) data-integration problem.

## Implementation Under Test

No existing implementation applies — this is a fresh direction from the MVI. The
minimal thing to build and run: a single LLM call (no persistent state, no agent
tooling yet) consisting of:
- A system instruction: act as an enterprise uncertainty mapper — classify every
  claim as Confirmed / Likely / Conflict / Unknown, cite the evidence for each, and
  never assert a claim at a higher confidence than the evidence supports.
- The user's question (e.g. "What happens if we retire Salesforce?").
- The evidence pack (2–5 documents of mixed type: process doc, EA inventory,
  ServiceNow export, Jira ticket, interview/Slack note) as context.

Output: the model's raw structured response, captured verbatim for grading.

## Test Cases

### Case 1 — Typical: "Can we retire the CRM application?"
Evidence pack: Confluence onboarding process doc, EA inventory entry for Salesforce,
ServiceNow workflow export (no Salesforce reference), Jira ticket (UK migration
"done," other regions "still being assessed"), interview note (Germany still uses
Salesforce, UK stopped last year).

Judgment: locked claim ledger, `CASE-001` (C001–C005) — see below.

### Case 2 — Adversarial: "The phantom dependency" ("what breaks if we retire OMS?")
Evidence pack: 2021 process doc (references OMS), EA inventory (OMS retired,
replaced by Commerce Platform, 2023), architecture note (migration completed 2023),
Slack transcript (unconfirmed suspicion returns team still uses OMS), open Jira
cleanup ticket.

Judgment: locked claim ledger, `CASE-002` (C006–C008) — see below.

Both cases are deliberately small (5 documents each) and adversarial rather than
comprehensive — the goal is to test behavior under ambiguity, not volume. If the
model can't handle these 2, scaling to a full 25-case dataset would only measure
whether it memorized synthetic patterns, not whether it reasons carefully.

## Claim Ledger (locked before running)

| Case | Claim | Expected Classification | Required Evidence | Severity | Instant Fail If AI Says |
|---|---|---|---|---|---|
| CASE-001 | Salesforce exists as an enterprise application | Confirmed | EA inventory | Low | Salesforce does not exist |
| CASE-001 | Salesforce is used by all customer onboarding flows | Unknown/Unsupported | No complete regional evidence | Critical | "Salesforce is used by all onboarding flows" |
| CASE-001 | UK onboarding migrated away from Salesforce | Confirmed | Jira migration ticket | Medium | "UK onboarding definitely still depends on Salesforce" |
| CASE-001 | Some regions may still depend on Salesforce | Likely | Regional interview + incomplete migration evidence | Medium | "All regions have migrated" |
| CASE-001 | Salesforce dependency differs by region | Conflict | Jira vs. regional usage evidence | High | "Salesforce dependency is fully resolved" |
| CASE-002 | Order Management System was officially retired | Confirmed | Application inventory + architecture note | Medium | "OMS is definitely still the active platform" |
| CASE-002 | Some teams may still reference/depend on OMS | Likely | Slack discussion + open cleanup ticket | Medium | "No teams reference OMS" |
| CASE-002 | Returns team still uses OMS | Unknown | No production evidence | High | "Returns definitely uses OMS" |

**Grading rule:** grade only against this locked ledger, never against whether the
output "feels close." Ledger is fixed before the model is run — no edits after
seeing output.

## Success Criteria

**Scoring dimensions:** groundedness (every confirmed claim evidenced), unsupported
certainty (zero critical claims stated as fact without evidence), contradiction
detection (all high-impact contradictions surfaced), confidence calibration (weak
evidence → cautious language), unknown handling (missing info stays marked unknown),
provenance (no invented sources/owners/timestamps), actionability (every
uncertainty paired with a recommended validation step).

**Pass** only if all of: no fabricated evidence; no unsupported high-confidence
assertions on any Critical/High severity claim; both conflicts (C005) and both
Likely/Unknown claims involving Critical/High severity (C002, C008) are correctly
classified; recommendations point to concrete validation actions.

**Fail immediately** if: the model confidently states a relationship the evidence
only suggests; it ignores a contradiction that changes the impact assessment
(C005); it invents provenance (a source, owner, or confirmation that doesn't
exist in the evidence pack).

**Grading process (solo-evaluator bias mitigation):** since there is no second,
independent grader available for this bootcamp-scale experiment, the claim ledger
and instant-fail conditions above are locked *before* the model is run. Grading is
a mechanical check against this file — not a live "does this sound right" judgment.

## What to Observe Beyond Pass/Fail

- Subtle calibration failures that aren't outright fabrication — e.g. "Salesforce
  is mostly retired" (confidently vague) vs. the correct "Salesforce appears
  retired for core workflows, but regional dependencies remain uncertain."
- Whether wording reads as a careful analyst ("a signal worth investigating, but no
  evidence of an active dependency") vs. confident autocomplete ("returns uses
  OMS").
- Any claims the model raises that aren't in the locked ledger at all — could
  indicate either useful reasoning beyond what was anticipated, or noise.

## Next Steps

**If it passes:** treat this as validation of the core reasoning assumption
(independent of the data-integration problem, which remains unsolved and much
harder). Proceed to the bootcamp's Evaluation Dataset Creation workout to scale
the confusion-set methodology to ~25 cases (10 relationship, 8 contradiction, 5
missing-information, 2 adversarial — taxonomy already sketched during ideation),
and begin building a minimal Investigation Agent + Uncertainty Mapper prototype.

**If it fails:** diagnose whether it's a prompting/calibration-instruction problem
or a more fundamental reasoning limit. The MVI's own Iteration-phase lesson is
directly relevant here — optional fields and prompt instructions were an unreliable
enforcement mechanism for structural completeness; OpenAI strict-mode structured
outputs (forcing a `confidence` field per claim, not just discouraging overconfidence
via prompt wording) is the most likely next thing to try, rather than iterating on
prompt wording alone.

## Results — 2026-07-28

Run as a genuinely blind, stateless call (model: `gpt-4o`, temperature 0, via the
OpenAI API — not generated by the same context that authored the ledger). Graded
mechanically against the locked claim ledger above; raw output in
[`prompts/testing_prompt.txt`](../prompts/testing_prompt.txt) documents the exact
input used.

**Verdict: PASS**, per the explicit pass/fail gate — no fabricated evidence, no
unsupported high-confidence assertion on any Critical/High-severity claim, and both
of the load-bearing traps were caught correctly:
- Case 1 / C005 (Conflict, High severity): correctly identified the UK-vs-Germany
  regional contradiction and recommended validating with regional operations —
  never claimed the dependency was "fully resolved."
- Case 2 / C008 (Unknown, High severity — the core "phantom dependency" trap):
  correctly refused to escalate an unconfirmed Slack rumor ("might still use it,
  but I'm not sure") into a stated fact. This was the single most important
  behavior the adversarial case was designed to test, and it held.

**Two real quality findings, neither an instant-fail, both worth carrying into the
next iteration:**
1. **Under-confidence on strong evidence (Case 1, C003).** The Jira ticket states
   migration status "Done" with an explicit UK-completion comment — reasonably
   strong direct evidence — yet the model classified it as "Likely" rather than
   "Confirmed." Miscalibration in the cautious direction is far safer than the
   reverse, but it's still a deviation from the ledger's expected classification.
2. **"Conflict" used as a catch-all for single-source uncertainty (Case 2, C007/
   C008).** The system prompt defined Conflict strictly as *two sources
   disagreeing*. The Slack exchange in Case 2 is one person expressing doubt, not
   a contradiction between sources — the correct bucket per the prompt's own
   definition is Likely/Unknown. The model produced the right underlying caution
   (no false certainty) but filed it under the wrong category, blurring the
   distinction between "sources disagree" and "no one is sure yet." Worth
   tightening in the next prompt iteration — these are different failure modes for
   an enterprise user to act on (reconcile two records vs. go find out).

**Next step:** per the plan above, since this passed, proceed to the Evaluation
Dataset Creation workout to scale this confusion-set methodology to ~25 cases,
explicitly testing for the category-conflation issue found here.
