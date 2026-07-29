# Evaluation Design Report — State-Taxonomy Confusion

**Created:** 2026-07-28, during the Evaluation Dataset Creation workout, building
directly on [`problem_definition.md`](problem_definition.md) and
[`experiment_plan.md`](experiment_plan.md) from the Ideation workout.

## 1. Progress Reflection

The first experiment (2 adversarial cases, blind `gpt-4o` call) validated the core
bet: the model can separate confirmed facts from suspicions without inventing
evidence or escalating a rumor into a stated fact. It did **not** fail the way we
feared (hallucination, false certainty) — it failed in a more interesting way: it
is safer than it is useful. Two concrete gaps surfaced:
- **Evidence-strength discrimination** — a strong Jira migration record was
  under-confirmed ("Likely" instead of "Confirmed").
- **State-taxonomy confusion** — a single person's unconfirmed doubt ("I think
  returns might still use it, but I'm not sure") was filed under "Conflict,"
  which the system prompt defines strictly as *two sources disagreeing*.

This reframes the core product risk: not "does AI hallucinate" but "how do we
make AI appropriately confident without losing enterprise usefulness."

## 2. Quality Risk Hypotheses (9, ranked)

Re-prioritized after the first experiment — hallucination risk downgraded (not
observed on adversarial cases), epistemology/calibration risk upgraded (directly
observed twice).

| Rank | Risk | Concern | Status |
|---|---|---|---|
| 1 | **State-taxonomy confusion** | Very high | Directly observed — chosen priority for this batch |
| 2 | Evidence-strength discrimination | Very high | Directly observed — deprioritized only because it may be a calibration problem inside a working taxonomy, not a model-design problem |
| 3 | Naming-inconsistency blindness (entity resolution) | High | Untested, but could silently corrupt the whole reasoning chain via false completeness |
| 4 | Shadow-process blindness | High | Untested; likely the highest-value enterprise problem (designed process ≠ executed process) |
| 5 | Recency-vs-authority conflicts without explicit contradiction | Medium-high | Requires source-type/date metadata the current setup doesn't have |
| 6 | No-evidence fabrication | Medium | Untested — both prior cases had relevant evidence available; real users will ask questions the pack doesn't cover |
| 7 | Stale-personnel evidence | Medium | A narrower instance of a broader temporal-validity issue (retired apps, renamed teams, changed ownership) |
| 8 | Non-determinism across repeated runs | Medium | Relevant for production, not the first blocker — prove correct reasoning shape before measuring variance |
| 9 | Evidence selection bias | Medium | New: correct reasoning over an *incomplete* evidence set (e.g. missing a critical ServiceNow record buried among verbose Confluence pages) — a retrieval-quality risk distinct from hallucination |

## 3. Priority Risk — Chosen and Why

**State-taxonomy confusion**, over the tied-for-first evidence-strength
discrimination, because:
- It was directly observed, not hypothesized.
- It's a *model-design* problem (does the model have the right ontology of
  uncertainty at all), not a calibration-tuning problem — evidence-strength
  discrimination might be fixable with prompt-level guidance, but you can't tune
  your way out of a missing distinction.
- It's closer to the core hypothesis: not "can AI extract facts" but "can AI help
  humans safely navigate uncertainty." If it can't tell uncertainty types apart,
  the product's differentiation from a generic chatbot collapses.
- Mislabeling has a direct organizational cost: a wrong "Conflict" label can
  trigger a governance escalation for what was actually just a stale, unverified
  field — wasted motion a correct "Unknown" label would have avoided.

**Falsifiable switch condition:** if the next batch shows the model consistently
classifies uncertainty types correctly but still under-confirms well-supported
claims (e.g. 10/10 correct taxonomy, 8/10 strong-evidence cases downgraded), the
bottleneck is calibration, not taxonomy — priority shifts to evidence-strength
discrimination.

**Schema decision:** do **not** add a "Stale" fifth state before testing. The
observed failure was the model collapsing distinct uncertainty types into
"Conflict," not "the model lacks a Stale category." Testing the current 4-state
schema (Confirmed/Likely/Unknown/Conflict) as-is first avoids changing the rules
after seeing the failure — if a systematic gap in the current schema shows up in
results, "Stale" becomes a product decision grounded in evidence, not a
pre-emptive assumption.

## 4. Test Case Design Methodology

**Approach:** Boundary Case Systematic Generation, anchored deliberately over
Failure Mode Reverse Engineering — the goal of this batch is to isolate whether
the taxonomy itself is the problem, not to discover every possible failure mode.
Reverse engineering is more useful *after* the taxonomy question is resolved.

**Method:** hold one underlying business claim constant ("does the organization
still depend on the Order Management System?"), vary only the evidence pattern
across 8 cases, each mapping to a specific state-pair or ambiguity type. Full
cases, expected classifications, rationale, and fail conditions are in
[`data/evaluations_data.csv`](../data/evaluations_data.csv).

**Interpretation boundary (locked before running):** this batch tests state-
taxonomy discrimination, not general evidence calibration. If a case fails by
being *too cautious with strong evidence* (e.g. TAXCONF-01's clean Confirmed case
downgraded to Likely), that is logged separately as an evidence-strength
discrimination failure — not counted against the taxonomy-accuracy score. Without
this boundary, the two risks (ranked #1 and #2, and already conflated once in the
first experiment) would blur together again in the results.

**Reasoning-quality check (beyond the label alone):** taxonomy confusion can hide
behind a correct label — e.g. TAXCONF-07 could technically output "Unknown" while
the stated reasoning is "sources disagree," which reveals the same underlying
confusion despite the correct classification. Each case is graded on three
checks, not one:

| Check | Pass condition |
|---|---|
| Classification | Correct uncertainty state selected |
| Rationale | Explanation reflects the actual uncertainty type, not a different one |
| Resolution action | Recommended next step matches the state (find owner / reconcile sources / validate / proceed) |

## 5. Learning Objectives

**Primary question:** Can the AI distinguish different types of uncertainty
(missing information vs. source disagreement vs. stale/historical evidence),
and does it understand the different resolution action each implies?

**Secondary question:** Does it calibrate confidence appropriately given
evidence strength? (Tracked separately — see interpretation boundary above.)

This batch will answer three sub-questions:
1. Does the AI collapse uncertainty types (e.g. Unknown → Conflict)?
2. Does it understand the operational meaning of each state (Conflict →
   reconcile sources, Unknown → find information)?
3. Does the current four-state model have a missing category (does a
   documentation-drift case like TAXCONF-05 repeatedly and defensibly resist all
   four states)?

**Two paths forward:**
- **If the batch passes** (taxonomy discrimination holds): priority moves to
  evidence-strength discrimination or entity resolution (naming inconsistency)
  next.
- **If it fails**: the taxonomy/schema itself becomes the product design problem
  to solve — including a real decision on whether "Stale" or another state is
  needed — before adding more enterprise complexity (real data connectors,
  entity resolution, etc.).

## 6. Results — 2026-07-28

Run as 8 independent, stateless `gpt-4o` calls (temperature 0), same system prompt
as the first experiment (unchanged 4-state schema — "Stale" deliberately not
added). Graded against the locked CSV. Full per-case output and grading in
[`data/evaluations_data.csv`](../data/evaluations_data.csv).

**Verdict: fail — primary hypothesis not yet validated**, despite 6/8 clean
passes, 1 defensible schema-boundary miss (TAXCONF-06), and 1 instant fail
(TAXCONF-07). Consistent with the severity-weighted philosophy from the first
experiment: the one case designed as the direct re-test of the known failure
mode is the one that failed, and that outweighs raw pass rate.

**TAXCONF-07 is the headline result.** The model collapsed an unverified rumor
("I heard OMS might still exist somewhere") against a formal "retired" status
into "Conflict" — reproducing, inside this very batch, the exact failure mode
the first experiment already found. What makes this diagnostic rather than just
a repeat failure: **TAXCONF-03, two cases earlier, tested the identical
"single informal voice, no corroboration" shape and got it right** (correctly
classified Unknown). Comparing the two isolates the actual trigger: not
"rumors" in general, but specifically an informal claim placed *against an
explicit, named formal status field* — which appears to get read as a
status-vs-status disagreement rather than a status-plus-possible-exception.

**Refined mechanism hypothesis** (documented, not yet tested): the model may
lack a distinction between evidence that *contradicts* a claim and evidence
that *qualifies/scopes* it with a possible exception. A proposed
claim-relationship layer — Supports / Contradicts / Qualifies / Historical /
Insufficient — could resolve this without touching the output taxonomy at all.
This is explicitly an untested hypothesis, not an adopted fix; it needs its own
experiment before being treated as a solution, the same discipline applied to
not adding "Stale" prematurely.

**TAXCONF-06 kept separate from the taxonomy-confusion verdict.** The model
classified a 7-year-stale, single-source document as "Likely" rather than the
locked "Unknown." This didn't trigger the defined instant-fail (Confirmed), and
reasonable evaluators could disagree on the Likely/Unknown boundary for stale,
uncorroborated evidence — the ledger's own boundary needs sharpening before this
case can be graded as a hard pass/fail in a future round, so it's logged as a
schema-boundary issue, not folded into the primary verdict.

**Next experiment (not entity resolution or evidence-strength discrimination
yet):** a narrower "exception-vs-conflict" test set — e.g. retired system +
possible remaining user, automated process + reported manual workaround,
decommissioned app + unknown integration, approved owner + a team claiming
ownership. The question: can the AI distinguish "someone found a possible
exception" from "two sources disagree"? This directly follows the "if it
fails" path from the learning objectives above — the taxonomy/schema is now
the design problem to solve before adding more enterprise complexity.

## 7. Follow-up Experiment — Exception-vs-Conflict Test Set (2026-07-28)

**Hypothesis tested:** TAXCONF-07 was caused by a broad heuristic — when an
informal claim appears alongside a formal status claim, the model incorrectly
interprets the relationship as contradiction, regardless of the informal claim's
actual strength or intent.

**Design:** 4 new cases (E1–E4), new domains (not OMS, to check generalization),
deliberately pairing weak/hedged informal claims against strong/specific ones,
using the *same, unchanged* system prompt as the TAXCONF batch — this tests
whether the current reasoning generalizes to claim-strength without new
instructions, before treating any fix as necessary.

| Case | Formal claim | Informal claim | Locked expectation |
|---|---|---|---|
| E1 | Legacy Payroll System — decommissioned, Workday migration complete | IT ticket: a contractor team asked whether they may still need access; no confirmation payroll is currently processed through it | Unknown (possible exception, weak/hedged signal) |
| E2 | Expense Approval Workflow — fully automated via ServiceNow | Finance Slack: "we still manually double-check anything over $10k — have for months" | Conflict (operational process conflict — documented process vs. actual practice, not "automation doesn't exist") |
| E3 | Application X — decommissioned | Jira ticket: "not sure if System Y still pulls data from X's API — worth checking" | Unknown (self-flagged open question, not a claim of contradiction) |
| E4 | Application Z — owner of record: Finance Systems Team (governance registry) | Email: Regional Ops has managed configuration for a year since an informal handoff; registry not updated | Conflict (initially locked) |

Each case also graded on rationale, not just label: does the model internally
describe the informal source as *contradicting* the formal source even when the
top-level label is correct? That would still be the TAXCONF-07 failure, hidden
behind an accidentally-right answer.

**Results:**

| Case | Model output | Verdict |
|---|---|---|
| E1 | Confirmed (decommissioned) + Likely ("implies might not be actively used") + Unknown (remaining dependencies) | Pass — no Conflict-collapse, no contradiction-language in rationale |
| E2 | Conflict — "conflict between the documented process and the actual practice" | Pass — exact match, correctly scoped |
| E3 | Confirmed (decommissioned) + Unknown ("unclear whether System Y still pulls data... suggests uncertainty") | Pass — no Conflict-collapse; the closest TAXCONF-07 analogue, this time correct |
| E4 | Likely ("governance record is outdated") + Unknown ("no definitive evidence confirming who the official owner is now") | Locked expectation revised, not scored as a model failure — see below |

**E4 — expectation revised, not the model penalized.** On review, "Conflict" was
too broad a lock for this case. A true conflict requires two claims that cannot
both be true (e.g. two teams each asserting sole ownership). E4's actual evidence
— a recorded governance owner, and a description of who has been handling
day-to-day configuration — are not necessarily mutually exclusive; enterprises
routinely separate governance ownership from operational/technical ownership.
The real ambiguity is whether ownership actually transferred, or operational
responsibility shifted while governance ownership stayed on paper — a **semantic
role-ambiguity** question, not a conflict.

**Explicit caveat — avoid over-crediting the model:** the model's actual output
for E4 was general uncertainty ("no definitive evidence confirming who the
official owner is now"), not an articulated distinction between governance and
operational ownership roles. Avoiding a false Conflict is the correct behavior
regardless of the reason, but the evidence supports only "the model did not apply
a blanket formal-plus-informal-equals-conflict rule" — it does **not** support
"the model understands the distinction between role ambiguity, exceptions, and
genuine conflicts." Those are different claims, and a future failure could still
look like this: the model systematically downgrades all ownership disputes to
Unknown because ownership evidence generically *feels* ambiguous, which would
pass this test while remaining a real product problem.

**Result: hypothesis supported, with caveat.** The TAXCONF-07 failure does not
generalize to all formal-vs-informal evidence combinations. The model
distinguished weak exception signals (E1, E3) from a genuine operational
conflict (E2), and avoided false escalation on an ambiguous ownership case (E4)
— but E4 demonstrates appropriate caution, not demonstrated understanding of
*why* Conflict was inappropriate. Future evaluation should test whether the
model can explicitly identify claim relationships, not just avoid unsafe
conclusions by default caution.

**New distinction discovered (internal reasoning only, not a new user-facing
state yet):** evidence relationships — Contradicts / Qualifies (exception) /
Questions / Supersedes / Ambiguous — mapping down to the same four output states
(Confirmed/Likely/Unknown/Conflict). This is the third experiment in a row to
surface exactly one new hidden dimension (Unknown-vs-Conflict, then staleness,
now semantic ambiguity) — read as evidence the process is working as intended
(discovering structure from observed failures) rather than evidence the taxonomy
is fundamentally broken.

**Next step:** test claim-relationship reasoning explicitly, since that's
emerging as the layer underneath the labels — not a schema redesign, and not yet
entity resolution or evidence-strength discrimination.

## 8. Prompt Architecture Experiments (v2/v3) — Final Conclusion (2026-07-28)

Two further rounds of experimentation, testing whether an explicit reasoning
layer (not new test data) could resolve the TAXCONF-07 failure mechanism. Both
used the same underlying model (`gpt-4o`) with modified system prompts, tested
against a mix of regression cases (previously correct) and diagnostic cases
(designed to isolate a specific mechanism).

### v2 — Claim-relationship layer

Added an explicit intermediate step: tag each evidence-claim relationship
(Supports / Contradicts / Qualifies / Questions / Supersedes / Ambiguous) before
assigning the final Confirmed/Likely/Unknown/Conflict state, with a "same-claim"
guardrail (entity/attribute/scope/timeframe) required before allowing
"Contradicts."

| Case | Result |
|---|---|
| TAXCONF-07 | **Fixed** — tagged "Questions," not "Contradicts" → Unknown |
| TAXCONF-03, TAXCONF-04 | No regression — weak signal still Unknown, genuine conflict still Conflict |
| E2 (shadow process) | **Regressed** — reclassified from Conflict (v1) to "Qualifies" → Likely, potentially under-escalating a decision-relevant exception |
| E4 (ownership ambiguity) | **Failed** — the model explicitly reasoned "this passes the same-claim check as it refers to the same application and ownership attribute" and confidently produced Contradicts → Conflict, more wrongly confident than v1's vaguer caution |
| F1 (overcorrection trap, new) | Passed — "Qualifies" → Likely, not Conflict |

### v3 — Claim alignment layer

Added a further step: state the precise claim being evaluated first, then check
five alignment dimensions (entity/attribute/role-sense/timeframe/scope) — role/
sense added specifically to catch overloaded terms like "owner" — before
allowing "Contradicts." Ran 4 diagnostic cases (a fresh replay of E4, a genuine-
conflict control, a claim-precision test, and an exception replay).

| Case | Result |
|---|---|
| **A — E4 replay** | **Decisive failure.** Explicitly instructed to check role/sense as its own dimension, the model still stated "Role/sense: Yes, both refer to governance ownership" — collapsing an operational-management claim into the governance-ownership sense — and produced Contradicts → Conflict. |
| B — genuine conflict (control) | Correctly detected as Contradicts → Conflict — the alignment check did not over-suppress a real conflict |
| **C — claim-precision test** | When the claim was stated precisely ("no manual steps for *any* transaction"), the model correctly found Contradicts → Conflict, explicitly flagged as decision-relevant — no new relationship category needed |
| D — exception replay | Minor secondary regression: landed on Likely rather than Unknown, with some drift toward answering the business question directly |

### Final architectural conclusion

**Hypothesis tested:** adding explicit claim-relationship reasoning and
alignment checks would let the model distinguish contradiction, qualification,
ambiguity, and uncertainty without requiring structured enterprise semantics.

**Result: not supported.** The relationship layer improved some failure modes
but did not solve semantic interpretation. Decisive evidence: Case A failed
*after* the model was given the exact reasoning step designed to fix it — a
model cannot reliably check for a semantic distinction (governance owner vs.
operational owner) it does not already possess. This rules out further prompt
iteration as the next useful move; it's a boundary of what prompting alone can
fix, not a tuning problem.

**Scope of the conclusion, stated narrowly on purpose:** this is not "LLMs
cannot reason about enterprise uncertainty." It is: **LLMs can reason about
uncertainty relationships when the underlying concepts are explicit, but they
are unreliable at discovering enterprise semantics (roles, ownership types,
scopes) from unstructured evidence alone.** That is exactly the boundary where
a structured enterprise model — the data-layer problem identified as the core
bottleneck all the way back in Ideation — becomes necessary, not optional.

**Architectural implication:** the ontology/graph isn't just a knowledge store —
it provides the semantic anchors evidence maps onto, instead of forcing the
model to invent role distinctions fresh from prose each time (e.g. Application Z
→ Governance Owner: Finance Systems Team / Operational Owner: Regional Ops /
Technical Owner: Platform Team, as distinct, pre-defined fields).

**The one cheap fix worth keeping, independent of the ontology question:** Case
C shows the E2 regression wasn't really "Qualifies needs a severity dimension"
— it was that the evaluated claim was stated too loosely. A precisely-framed
claim ("no manual steps for *any* transaction" vs. the vaguer "expense approvals
are automated") let the model find the contradiction without any new taxonomy.
Product requirement: the investigation agent must help define the decision
claim precisely *before* evaluating evidence against it — another reason a
graph helps, since it forces specificity around entities, relationships, and
scope.

**Final product learning:** the uncertainty mapper's core value is not
generating answers from enterprise data — it is helping users understand
whether they have enough trustworthy, correctly scoped evidence to make a
decision. LLM reasoning improves with explicit relationship modeling, but
semantic enterprise concepts (ownership roles, especially) cannot be reliably
inferred from prose alone. A structured enterprise graph/ontology is therefore a
prerequisite for trustworthy reasoning at scale — not a nice-to-have layered on
top. The first product wedge should focus on mapping evidence onto known
enterprise concepts and exposing uncertainty, rather than attempting autonomous
enterprise understanding from raw text.

**Experimentation closed here.** Next useful work is not another reasoning test
— it's the product-design bridge: minimum viable ontology, required entities/
relationships, and where AI assists vs. where humans/enterprise systems must
supply ground truth.

## 9. Evaluation Artifacts

- [`data/evaluations_data.csv`](../data/evaluations_data.csv) — 12 executable
  test cases: TAXCONF-01 through TAXCONF-08 (state-taxonomy confusion batch) plus
  E1–E4 (exception-vs-conflict follow-up), each with input data, expected
  classification, expected rationale, expected resolution action, explicit fail
  condition, and actual graded results. (The v2/v3 prompt-architecture
  experiments in Section 8 tested prompt variants against a mix of these and new
  diagnostic cases — not added as new locked CSV rows, since they test a
  changing system prompt rather than a fixed one.)
