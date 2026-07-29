# Evaluation Results — Systematic Test Execution

**Created:** 2026-07-28. Full methodology and interpretation live in
[`evaluation_design_report.md`](evaluation_design_report.md) and
[`prompt_iterations.md`](prompt_iterations.md) — this file is the
platform-convention summary of what was executed and what patterns emerged,
per the "Execute Evaluation Test Cases" task.

## Test Cases Executed

All test cases run as blind, stateless `gpt-4o` API calls (temperature 0),
graded against a locked ledger written before any output was seen. Full
per-case input/output/rationale in [`data/evaluations_data.csv`](../data/evaluations_data.csv).

| Batch | Cases | Quality ratings (1-5) |
|---|---|---|
| TAXCONF-01–08 (state-taxonomy confusion, v1 prompt) | 8 | 5,4,5,5,5,3,**1**,5 |
| E1–E4 (exception-vs-conflict follow-up, v1 prompt) | 4 | 4,5,5,4 (E4's own lock was revised, not scored as a model failure) |
| **Total systematically rated** | **12** | Average 4.25/5, but severity-weighted, not average-weighted (see below) |

The v2/v3 prompt-architecture experiments (10 further cases: 6 regression cases
under v2, 4 diagnostic cases under v3) tested prompt *variants*, not the fixed
v1 prompt — rated qualitatively (pass/regression/fail) rather than on the 1-5
scale, since they're comparing behavior across different system prompts. Full
results in `prompt_iterations.md`.

## Patterns That Predict Performance

**What predicts a pass:** cases where the evidence's authority and specificity
are unambiguous — either clean multi-source agreement (TAXCONF-01, quality 5)
or a clear, named, ongoing operational contradiction (E2 under v1, quality 5).
The model handles unambiguous cases reliably across every round.

**What predicts a failure or miss:** two distinct triggers, not one —

1. **An informal claim placed against an explicit, named formal status field**
   (not informal evidence in general — TAXCONF-03, a single uncertain voice
   with *no* competing formal claim, passed at quality 5). TAXCONF-07 (quality
   1, the only instant-fail in the whole systematic batch) isolates this
   precisely: identical evidence shape to TAXCONF-03, except paired against a
   formal "status: retired" field, and the model collapsed it into Conflict.
2. **Semantic role overloading** (an attribute like "owner" that has multiple
   valid enterprise senses — governance, operational, technical). This
   triggers a different, more persistent failure: even v3's prompt, with an
   explicit instruction to check for exactly this, still failed on the E4
   replay (documented in `prompt_iterations.md`) — this pattern doesn't
   respond to better prompting the way trigger #1 did.

**A secondary, lower-severity pattern:** the model tends toward safe-direction
miscalibration (under-confirming strong evidence, TAXCONF-03/TAXCONF-02) more
often than dangerous over-confirmation — consistent with the north-star metric
(unsafe-answer-rate) mattering more than raw accuracy.

## Documented Failure Modes

- **TAXCONF-07 (instant fail):** an unverified rumor ("I heard OMS might still
  exist somewhere") against a formal "retired" status was classified as
  Conflict — reproducing the exact failure the very first Ideation experiment
  found, inside a supposedly-fixed batch.
- **TAXCONF-06 (schema-boundary miss, not a hard fail):** a 7-year-stale,
  single-source document was classified Likely instead of the locked Unknown —
  revealed an ambiguity in the ledger's own Likely/Unknown boundary for stale
  evidence, not a clear model error.
- **v2/E4 and v3/Case A (persistent semantic failure):** across two different
  prompt versions, explicitly instructed both times to check for role/sense
  distinctions, the model still collapsed "governance owner" and "operational
  manager" into the same attribute and produced a false Conflict. This is the
  project's most important documented failure mode — see
  `evaluation_design_report.md` Section 8 for the full architectural
  conclusion drawn from it.

## Actionable Insight

Not all failures are equally fixable by prompting. Trigger #1 above (informal
claim vs. formal status) responded to prompt-level fixes (v2's relationship
tagging genuinely resolved TAXCONF-07). Trigger #2 (semantic role overloading)
did not respond to prompt iteration even after two rounds of increasingly
explicit instruction — this is the evidence base for the conclusion that
structured enterprise context (an ontology/graph), not further prompt
engineering, is the next necessary investment. See `prompt_iterations.md` for
the full version history and `evaluation_design_report.md` Section 8 for the
architectural implication.
