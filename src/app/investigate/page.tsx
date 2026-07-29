"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OntologyGraphCanvas, type CandidateRelationship } from "@/components/OntologyGraphCanvas";
import type { EnterpriseGraph } from "@/lib/ontology";
import type { InvestigationClaim } from "../api/investigate/route";

/**
 * Free-form Q&A demo for the Investigation Agent, per
 * reports/enterprise_ontology_design.md. Kept separate from the original
 * process-graph-builder page (src/app/page.tsx), since the MVI was
 * deliberately set aside as prior art during Ideation, not extended.
 */

const EXAMPLE_QUESTIONS = [
  {
    question: "Can we safely retire the Order Management System (OMS)?",
    evidence: `ServiceNow: OMS status = retired.
Jira: Returns migration completed.
Slack: "Germany returns team may still use OMS."`,
  },
  {
    question: "Who is responsible for Application Z, and is the governance record accurate?",
    evidence: `Email thread: "Regional Ops has been managing Z's configuration for the last year, since Finance handed it off informally. The governance registry has not been updated."`,
  },
  {
    question: "What systems does the CRM support, and who uses it?",
    evidence: "",
  },
];

const STATUS_STYLE: Record<string, string> = {
  Known: "border-gray-200 bg-gray-50",
  Confirmed: "border-green-200 bg-green-50",
  NewCandidate: "border-amber-200 bg-amber-50",
  Conflict: "border-red-200 bg-red-50",
  Unknown: "border-blue-200 bg-blue-50",
};

// Evidence-driven claims are the interesting part of any answer — put them
// first so they're never scrolled past a wall of routine Known claims.
const STATUS_PRIORITY: Record<string, number> = {
  Conflict: 0,
  NewCandidate: 1,
  Unknown: 2,
  Confirmed: 3,
  Known: 4,
};

export default function InvestigatePage() {
  const [question, setQuestion] = useState(EXAMPLE_QUESTIONS[0].question);
  const [evidence, setEvidence] = useState(EXAMPLE_QUESTIONS[0].evidence);
  const [graph, setGraph] = useState<EnterpriseGraph | null>(null);
  const [claims, setClaims] = useState<InvestigationClaim[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/graph")
      .then((res) => res.json())
      .then((data) => setGraph(data.graph));
  }, []);

  function applyExample(i: number) {
    setQuestion(EXAMPLE_QUESTIONS[i].question);
    setEvidence(EXAMPLE_QUESTIONS[i].evidence);
    setClaims(null);
    setError(null);
  }

  async function handleInvestigate() {
    setLoading(true);
    setError(null);
    setClaims(null);
    try {
      const res = await fetch("/api/investigate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, evidence }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? `Request failed (${res.status})`);
      }
      const data = await res.json();
      const sortedClaims: InvestigationClaim[] = [...data.claims].sort(
        (a, b) => (STATUS_PRIORITY[a.status] ?? 99) - (STATUS_PRIORITY[b.status] ?? 99),
      );
      setClaims(sortedClaims);
      setGraph(data.graph);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  const highlightedRelationshipIds = (claims ?? []).flatMap((c) => c.relationship_ids_used);
  const candidateRelationships: CandidateRelationship[] = (claims ?? [])
    .filter((c) => c.proposed_relationship)
    .map((c) => c.proposed_relationship!);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold">Investigation Agent — ontology-grounded demo</h1>
          <p className="text-xs text-gray-500">
            Reasons over a small, seeded graph plus new evidence. See reports/enterprise_ontology_design.md.
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/investigate/tests" className="text-xs font-medium text-blue-600 hover:underline">
            Test cases →
          </Link>
          <Link href="/investigate/graph" className="text-xs font-medium text-blue-600 hover:underline">
            View / edit graph →
          </Link>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[420px_1fr] overflow-hidden">
        <div className="flex min-h-0 flex-col border-r px-4 py-4">
          {/* shrink-0: a <textarea>'s native scrollability gives it an
              automatic flex min-height of 0, so without shrink-0 the
              flexbox compresses it down to nothing once the claims list
              below grows tall, instead of leaving it at h-28 and letting
              the panel scroll. */}
          <div className="shrink-0">
            <label className="mb-1 block text-xs font-medium text-gray-600">Example questions</label>
            <div className="mb-4 flex flex-wrap gap-1.5">
              {EXAMPLE_QUESTIONS.map((ex, i) => (
                <button
                  key={i}
                  onClick={() => applyExample(i)}
                  className="rounded-full border px-2.5 py-1 text-[11px] hover:bg-gray-50"
                >
                  {ex.question.length > 40 ? ex.question.slice(0, 40) + "…" : ex.question}
                </button>
              ))}
            </div>

            <label className="mb-1 block text-xs font-medium text-gray-600">Question</label>
            <input
              className="mb-4 w-full rounded border px-2 py-1.5 text-sm"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />

            <label className="mb-1 block text-xs font-medium text-gray-600">
              New evidence (unstructured, optional)
            </label>
            <textarea
              className="mb-4 h-28 w-full rounded border px-2 py-1.5 font-mono text-xs"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="Paste an email, Slack message, ticket, etc. — leave blank to ask purely about the known graph."
            />

            <button
              onClick={handleInvestigate}
              disabled={loading}
              className="mb-4 rounded bg-black px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
            >
              {loading ? "Investigating…" : "Investigate"}
            </button>

            {error && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
          </div>

          {claims && (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
              {claims.map((c, i) => (
                <div key={i} className={`rounded border px-3 py-2 text-xs ${STATUS_STYLE[c.status]}`}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wide text-[10px]">{c.status}</span>
                  </div>
                  <p className="mb-1">{c.statement}</p>
                  {c.relationship_ids_used.length > 0 && (
                    <p className="text-[10px] text-gray-500">Uses: {c.relationship_ids_used.join(", ")}</p>
                  )}
                  {c.evidence_basis && (
                    <div className="mt-1 rounded bg-white/60 px-2 py-1 text-[10px] text-gray-600">
                      <div>Sources: {c.evidence_basis.source_count} ({c.evidence_basis.source_tiers})</div>
                      <div>Recency: {c.evidence_basis.recency}</div>
                      <div>Basis: &ldquo;{c.evidence_basis.extraction_phrase}&rdquo;</div>
                      <div>Status: {c.evidence_basis.validation_status}</div>
                    </div>
                  )}
                  {c.recommended_action && (
                    <p className="mt-1 text-[10px] italic text-gray-600">→ {c.recommended_action}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative min-h-0">
          {graph ? (
            <OntologyGraphCanvas
              graph={graph}
              highlightedRelationshipIds={highlightedRelationshipIds}
              candidateRelationships={candidateRelationships}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">Loading graph…</div>
          )}
        </div>
      </div>
    </div>
  );
}
