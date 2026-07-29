"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface TestCase {
  id: string;
  description: string;
  question: string;
  evidence: string;
  checks: unknown[];
}

interface CheckResult {
  check: { type: string; status: string; match: string } | null;
  pass: boolean;
  detail: string;
}

interface TestResult {
  id: string;
  description: string;
  pass: boolean;
  checkResults: CheckResult[];
}

/**
 * Dev-facing test-case runner extending the evaluation methodology already
 * built this session (the TAXCONF/E1-E4 batches in data/evaluations_data.csv)
 * into a reusable UI against the current graph + Investigation Agent, rather
 * than a one-off script.
 */
export default function TestsPage() {
  const [cases, setCases] = useState<TestCase[]>([]);
  const [results, setResults] = useState<TestResult[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/tests")
      .then((res) => res.json())
      .then((data) => setCases(data.cases));
  }, []);

  async function runAll() {
    setRunning(true);
    setError(null);
    setResults(null);
    try {
      const res = await fetch("/api/tests", { method: "POST" });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      setResults(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setRunning(false);
    }
  }

  const passCount = results?.filter((r) => r.pass).length ?? 0;

  return (
    <div className="mx-auto flex h-screen max-w-4xl flex-col overflow-hidden">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold">Investigation Agent — test cases</h1>
          <p className="text-xs text-gray-500">
            Runs each case against the current graph and grades the result — extends the evaluation
            methodology in reports/evaluation_design_report.md into a reusable UI.
          </p>
        </div>
        <Link href="/investigate" className="whitespace-nowrap text-xs font-medium text-blue-600 hover:underline">
          ← Back to Investigate
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <button
          onClick={runAll}
          disabled={running}
          className="mb-4 rounded bg-black px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
        >
          {running ? "Running…" : `Run all ${cases.length} test cases`}
        </button>

        {error && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        {results && (
          <p className="mb-3 text-xs font-medium text-gray-600">
            {passCount} / {results.length} passed
          </p>
        )}

        <div className="space-y-3">
          {cases.map((tc) => {
            const result = results?.find((r) => r.id === tc.id);
            return (
              <div
                key={tc.id}
                className={`rounded border px-3 py-2 text-xs ${
                  result ? (result.pass ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50") : "border-gray-200"
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono font-semibold">{tc.id}</span>
                  {result && (
                    <span className={`font-semibold ${result.pass ? "text-green-700" : "text-red-700"}`}>
                      {result.pass ? "PASS" : "FAIL"}
                    </span>
                  )}
                </div>
                <p className="mb-1 text-gray-600">{tc.description}</p>
                <p className="mb-1 italic text-gray-500">&ldquo;{tc.question}&rdquo;</p>
                {result && (
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px] text-gray-600">
                    {result.checkResults.map((cr, i) => (
                      <li key={i} className={cr.pass ? "" : "font-medium text-red-700"}>
                        {cr.detail}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
