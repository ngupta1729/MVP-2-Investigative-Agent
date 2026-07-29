import { NextRequest, NextResponse } from "next/server";
import { runInvestigation, type InvestigationClaim } from "@/lib/investigate";

export type { InvestigationClaim };

export const runtime = "nodejs";

interface InvestigateRequestBody {
  question: string;
  evidence: string;
}

export async function POST(req: NextRequest) {
  let body: InvestigateRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.question?.trim()) {
    return NextResponse.json({ error: "question is required." }, { status: 400 });
  }

  try {
    const { claims, graph } = await runInvestigation(body.question, body.evidence ?? "");
    return NextResponse.json({ claims, graph, question: body.question });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong.";
    const status = message.includes("OPENAI_API_KEY") ? 500 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
