# Prompt Iterations — Enterprise Uncertainty Mapper

**Created:** 2026-07-28. Documents the version history from the original
system prompt (v1) through two rounds of targeted iteration (v2, v3), what
each version changed, and its measured impact. Full experimental writeup and
the final architectural conclusion are in
[`evaluation_design_report.md`](evaluation_design_report.md), Section 8.

## v1 — Original (Ideation experiment + TAXCONF/E1-E4 batches)

Full text: [`prompts/testing_prompt.txt`](../prompts/testing_prompt.txt).
Four-state classifier only (Confirmed/Likely/Unknown/Conflict), no
intermediate reasoning step.

**Top failure pattern identified:** TAXCONF-07 — an unverified rumor against a
formal "retired" status collapsed into Conflict. This was the single instant
fail across 12 systematically-graded cases (see `evaluation_results.md`).

## v2 — Claim-Relationship Layer

Full text: [`prompts/prompt_v2.txt`](../prompts/prompt_v2.txt). Added: tag each
evidence-claim relationship (Supports/Contradicts/Qualifies/Questions/
Supersedes/Ambiguous) before assigning the final state, with a same-claim
guardrail (entity/attribute/scope/timeframe) required before allowing
"Contradicts."

**Targeted:** the TAXCONF-07 failure pattern (informal claim vs. formal status
collapsing into false Conflict).

**Impact, tested against a 6-case regression + diagnostic set:**
- TAXCONF-07: **fixed** (tagged "Questions," not "Contradicts" → Unknown).
- TAXCONF-03, TAXCONF-04: held (no regression).
- E2 (shadow process): **regressed** — reclassified from Conflict (v1) down to
  Likely via "Qualifies," a possible under-escalation of a decision-relevant
  exception. On review, this traced not to a flaw in the relationship
  taxonomy but to the *evaluated claim being stated too loosely* — fixed later
  in v3 (Case C), independent of any new relationship category.
- E4 (ownership ambiguity): **failed, more confidently than v1** — the model
  explicitly reasoned "this passes the same-claim check as it refers to the
  same application and ownership attribute" before producing Contradicts →
  Conflict, actively arguing past the "Ambiguous" category rather than merely
  missing it.
- F1 (new overcorrection-trap case): passed — correctly avoided Conflict on a
  genuinely harmless exception.

**Verdict:** v2 fixed its target failure but introduced a new judgment problem
(E2) and revealed a deeper, unfixed one (E4) — the claim-relationship layer is
directionally right but the mapping and definitions weren't mature enough yet.

## v3 — Claim Alignment Layer

Full text: [`prompts/prompt_v3.txt`](../prompts/prompt_v3.txt). Added: state
the precise claim being evaluated first (Step 0), then check five alignment
dimensions — entity, attribute, **role/sense**, timeframe, scope — before
allowing "Contradicts." Role/sense was added specifically to catch overloaded
enterprise terms like "owner."

**Targeted:** the E4 failure specifically, reframed as an architectural
question — can a model reliably infer enterprise semantics from unstructured
evidence, or does it need structured context first? A pre-registered decision
rule was set before running: if alignment doesn't fix the E4 replay, the
conclusion is that an explicit ontology/graph is needed, not more prompting.

**Impact, tested against 4 diagnostic cases (Case A = E4 replay, Case B =
genuine-conflict control, Case C = claim-precision test, Case D = exception
replay):**
- **Case A — decisive failure.** Even given the exact role/sense alignment
  check designed to catch it, the model stated "Role/sense: Yes, both refer to
  governance ownership," collapsing an operational-management claim into
  governance ownership, and produced Contradicts → Conflict.
- Case B: correctly detected genuine Conflict — the alignment check did not
  over-suppress a real conflict.
- **Case C — the one real, reusable fix from this whole round.** When the
  claim was stated precisely ("no manual steps for *any* transaction"), the
  model correctly found Contradicts → Conflict without needing any new
  taxonomy. This is worth keeping regardless of the bigger architectural
  question — the E2 regression in v2 wasn't really about a missing severity
  dimension, it was that the evaluated claim was too vague.
- Case D: minor secondary regression (Likely instead of Unknown), with some
  drift toward answering the business question directly rather than mapping
  it.

**Verdict, per the pre-registered rule:** alignment did not fix Case A →
the model needs explicit structured enterprise context (an ontology/graph
mapping entities to defined role types), not further prompt iteration. This
settled the architectural question and closed the experimentation thread —
see `evaluation_design_report.md` Section 8 for the full conclusion.

## Final Prompt

[`prompts/final_prompt.txt`](../prompts/final_prompt.txt) — a copy of v3,
explicitly labeled as the most refined prompt-only attempt tested, **not** a
solved fix. Its own header states plainly what it's good for (claim-
relationship reasoning generally, including the original TAXCONF-07 fix and
the claim-precision fix from Case C) and what it is not good for (reliably
distinguishing overloaded enterprise role terms from raw text).

## Summary Table

| Version | Change | Fixed | Regressed/Failed |
|---|---|---|---|
| v1 | Baseline 4-state classifier | — | TAXCONF-07 |
| v2 | Relationship tagging + same-claim guardrail | TAXCONF-07 | E2 (regression), E4 (still failed, more confidently) |
| v3 | + explicit claim statement + role/sense alignment | Case C (claim-precision fix) | Case A / E4 replay (decisive failure — settled the architectural question) |
