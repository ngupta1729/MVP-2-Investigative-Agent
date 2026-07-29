# User Research Plan — Semantic Grounding Failure

**Created:** 2026-07-28, during the User Research workout. **Status: paused
after Step 1 (`refine_your_quality_risk`) and part of Step 2
(`find_and_recruit_users`) — blocked on recruitment access to a real user.
Documented honestly rather than filled with an AI-simulated persona; see
"Recruitment status" below.**

## Refined Quality Risk

The Evaluation Dataset workout's priority risk was **state-taxonomy
confusion** (the AI conflating Unknown/Conflict/Likely). After three rounds of
prompt-architecture experimentation (see
[`evaluation_design_report.md`](evaluation_design_report.md), Section 8), the
risk was refined to something more fundamental:

**New primary risk: semantic grounding failure** — the AI may not know what
business concept (entity, attribute, role) it is reasoning about *before* it
starts classifying uncertainty. Taxonomy confusion is now understood as
downstream of this: "given that the AI understands the concepts, can it
classify uncertainty correctly?" is a different, later question than "did the
AI understand the concepts in the first place?" — and the second one has to be
right first.

## User Research Goal

Not to validate the product — to test whether **semantic grounding failure is
a real problem experienced by actual enterprise people**, independent of
whether AI is involved at all. Key questions this research needs to answer:

- Is this quality risk real for the end user, or is it an artifact of watching
  an LLM fail at something humans never struggle with?
- If real, how do people currently resolve it?
- What's their next-best alternative, and where does it actually fall short?
- In what specific context does that alternative stop being good enough?

## Target Persona: Business Analyst

Chosen over Enterprise Architect, Process Owner, or Application Owner because
the BA is hypothesized to be the role most likely to experience the exact pain
being tested — described as the closest existing thing to a "semantic
translator," reconciling process documentation, system behavior, stakeholder
interviews, and fragmented records into one coherent picture.

## Pre-Research Hypothesis (not yet validated — a prediction to test, not a finding)

Recorded in full because it's specific and falsifiable, which is exactly what
makes it useful to go test:

- Semantic grounding failure is real, but AI didn't create it — humans already
  compensate for it via tribal knowledge, relationships, and informal context.
  The failure is usually invisible because experienced people silently resolve
  it before it becomes visible friction.
- Resolution path today: ask an experienced person (who acts as an informal
  "semantic translator"), cross-reference partially-maintained artifacts (RACI
  charts, CMDB records, architecture repositories — which often answer
  *different* questions about the same entity and aren't connected to each
  other), and for high-impact decisions, escalate to a group reconstruction
  involving EAs, process owners, and application owners.
- Roles that do pieces of this today: enterprise architects (systems/
  capabilities, may miss operational reality), process owners (how work
  happens, may miss technical dependencies), application owners (their system,
  may miss the business processes relying on it), business analysts (closest
  full translator role, but expensive and doesn't scale).
- Product implication if validated: the opportunity isn't replacing the person
  who knows everything (that person usually doesn't exist) — it's making
  hidden organizational context explicit and traceable. A trustworthy system
  wouldn't answer "Regional Ops owns Application Z" — it would show governance
  vs. operational ownership as separate, sourced claims, with any real
  ambiguity flagged explicitly.

**This is a prediction of what a BA would say, not something a BA has actually
said.** It needs to survive contact with a real conversation before it counts
as validated.

## Recruitment Status: Blocked

Considered three approaches (existing network, referrals, BA-specific online
communities — IIBA forums/LinkedIn groups, BA-focused subreddits, local
meetups). No real path to a BA is currently available. Explicitly declined to
substitute an AI-simulated persona (either in this conversation or via a
separate tool) for a real interview — an AI simulation can only reflect back
the hypothesis already written above, and cannot supply the one thing real
user research is for: the chance of being told something that contradicts it.

**Next step, when circumstances allow:** the lowest-effort realistic option is
an async post in an existing accessible space (a BA subreddit, an IIBA forum
thread, or a LinkedIn post) describing the semantic-grounding problem in plain
terms and asking whether it resonates — no scheduling or cold outreach
required, and even one real reply is real data this hypothesis doesn't yet
have.
