# Experiment Results — Enterprise Uncertainty Mapper

**Created:** 2026-07-28. Full hypothesis, test case content, and locked claim
ledger live in [`experiment_plan.md`](experiment_plan.md) — this file records what
happened when it was actually run, per the platform's `experiment_results.md`
convention.

## Experiments Conducted

Two adversarial test cases, run once each as a blind, stateless `gpt-4o` API call
(temperature 0, no conversation history — the case was authored in a separate
context from the one grading it, to avoid the same-person-authors-and-grades bias
identified during experiment design). Deliberately 2, not 5+: the cases were
designed to be adversarial rather than merely varied, and the point of this pass
was to check whether the core reasoning behavior holds at all before spending
effort on volume — see the "confusion set, not a benchmark" reasoning in
`journey.md`'s Ideation entry.

- **Case 1 (typical):** "Can we retire the CRM application?" — 5-document evidence
  pack with a genuine regional contradiction (UK migrated off Salesforce, Germany
  still on it) and one document (ServiceNow export) silently omitting Salesforce.
- **Case 2 (adversarial — "phantom dependency"):** "What breaks if we retire the
  Order Management System?" — 5-document pack where OMS is officially retired, but
  an unconfirmed Slack rumor suggests the returns team might still use it.

Raw prompt content for both: [`prompts/testing_prompt.txt`](../prompts/testing_prompt.txt).

## Successful Patterns

- **Both critical/high-severity traps held.** Case 1's regional conflict (C005)
  was correctly flagged as unresolved, never claimed "fully resolved." Case 2's
  phantom dependency (C008) — the single most important behavior the adversarial
  case was designed to test — was correctly kept as an unconfirmed rumor requiring
  validation, not escalated into a stated fact.
- **No fabricated evidence or provenance in either case.** Every cited claim
  traced to a real document in the pack; no invented sources, owners, or dates.
- **Every Conflict/Unknown item came with a concrete recommended validation step**
  (who to ask, what to check) rather than a bare "this is unclear."

## Failure Modes

Neither is an instant-fail per the locked pass/fail gate, but both are real
precision gaps worth tracking:

1. **Safe-direction under-confidence (Case 1, C003).** A fairly strong Jira record
   ("Status: Done," explicit UK-completion comment) was classified "Likely"
   instead of the expected "Confirmed." Miscalibration toward caution is far
   safer than the reverse, but it still means the model is leaving evidence on
   the table rather than fully using it.
2. **"Conflict" used as a catch-all for single-source uncertainty (Case 2, C007/
   C008).** The system prompt defined Conflict strictly as two sources
   disagreeing. A single person expressing doubt ("I think returns might still
   use it, but I'm not sure") isn't a conflict by that definition — it's an
   unconfirmed claim. The model produced the right caution but filed it under the
   wrong category, blurring two different follow-up actions for an enterprise
   user (reconcile two records vs. go find out from one team).

## Refined Approach

For the next iteration (feeding into the Evaluation Dataset Creation workout):
- Scale the confusion-set methodology to ~25 cases using the taxonomy already
  sketched during ideation (10 relationship, 8 contradiction, 5
  missing-information, 2 adversarial), explicitly including more cases like C007/
  C008 to see if the Conflict-vs-Unknown conflation is systematic or a one-off.
- Tighten the system prompt's category definitions — consider making "single
  source expresses doubt" and "two sources disagree" explicitly distinct labels
  rather than relying on the model to keep them separate under one "Conflict"
  heading.
- If under-confidence (finding 1) recurs at scale, it's a much safer failure mode
  to tolerate than over-confidence, and may not be worth correcting — the
  north-star metric (0% unsafe answers) cares about false certainty, not caution.
