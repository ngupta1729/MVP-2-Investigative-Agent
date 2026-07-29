import { readFileSync } from "fs";
import { join } from "path";
import { NextResponse } from "next/server";
import { runInvestigation, type InvestigationClaim } from "@/lib/investigate";

export const runtime = "nodejs";

interface TestCheck {
  type: "no_status_matching" | "must_have_status_matching";
  status: string;
  match: string;
}

interface TestCase {
  id: string;
  description: string;
  question: string;
  evidence: string;
  checks: TestCheck[];
}

const TEST_CASES_PATH = join(process.cwd(), "data", "investigation_test_cases.json");

function claimText(c: InvestigationClaim): string {
  const proposed = c.proposed_relationship
    ? `${c.proposed_relationship.source_entity} ${c.proposed_relationship.relationship_type} ${c.proposed_relationship.target_entity}`
    : "";
  return `${c.statement} ${proposed}`.toLowerCase();
}

function runCheck(claims: InvestigationClaim[], check: TestCheck): { pass: boolean; detail: string } {
  const matching = claims.filter(
    (c) => c.status === check.status && (check.match === "" || claimText(c).includes(check.match.toLowerCase())),
  );

  if (check.type === "no_status_matching") {
    const pass = matching.length === 0;
    return {
      pass,
      detail: pass
        ? `No ${check.status} claim${check.match ? ` matching "${check.match}"` : ""} — correct.`
        : `Found ${matching.length} ${check.status} claim(s)${check.match ? ` matching "${check.match}"` : ""}: ${matching
            .map((c) => `"${c.statement}"`)
            .join("; ")}`,
    };
  }

  const pass = matching.length > 0;
  return {
    pass,
    detail: pass
      ? `Found expected ${check.status} claim${check.match ? ` matching "${check.match}"` : ""}: "${matching[0].statement}"`
      : `Missing expected ${check.status} claim${check.match ? ` matching "${check.match}"` : ""} — none found.`,
  };
}

export async function GET() {
  const cases = JSON.parse(readFileSync(TEST_CASES_PATH, "utf-8")) as TestCase[];
  return NextResponse.json({ cases });
}

export async function POST() {
  const cases = JSON.parse(readFileSync(TEST_CASES_PATH, "utf-8")) as TestCase[];

  const results = await Promise.all(
    cases.map(async (tc) => {
      try {
        const { claims } = await runInvestigation(tc.question, tc.evidence);
        const checkResults = tc.checks.map((check) => ({ check, ...runCheck(claims, check) }));
        return {
          id: tc.id,
          description: tc.description,
          pass: checkResults.every((r) => r.pass),
          checkResults,
          claims,
        };
      } catch (err) {
        return {
          id: tc.id,
          description: tc.description,
          pass: false,
          checkResults: [{ check: null, pass: false, detail: err instanceof Error ? err.message : "Error running test." }],
          claims: [],
        };
      }
    }),
  );

  return NextResponse.json({ results });
}
