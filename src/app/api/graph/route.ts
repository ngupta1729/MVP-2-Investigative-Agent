import { NextRequest, NextResponse } from "next/server";
import {
  appendGraphHistory,
  diffRelationships,
  loadEnterpriseGraph,
  loadGraphHistory,
  saveEnterpriseGraph,
  validateEnterpriseGraph,
  type EnterpriseGraph,
} from "@/lib/ontology";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    graph: loadEnterpriseGraph(),
    history: loadGraphHistory(),
  });
}

export async function PUT(req: NextRequest) {
  let body: EnterpriseGraph & { changeSummary?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(body.entities) || !Array.isArray(body.relationships) || !Array.isArray(body.vocabulary)) {
    return NextResponse.json(
      { error: "Body must include entities, relationships, and vocabulary arrays." },
      { status: 400 },
    );
  }

  const errors = validateEnterpriseGraph(body);
  if (errors.length > 0) {
    return NextResponse.json({ error: "Validation failed.", details: errors }, { status: 400 });
  }

  const previous = loadEnterpriseGraph();
  const { added, removed } = diffRelationships(previous.relationships, body.relationships);

  saveEnterpriseGraph(body);

  if (added.length > 0 || removed.length > 0) {
    appendGraphHistory({
      timestamp: new Date().toISOString(),
      summary:
        body.changeSummary ??
        [
          added.length > 0 ? `+${added.length} relationship${added.length > 1 ? "s" : ""}` : "",
          removed.length > 0 ? `-${removed.length} relationship${removed.length > 1 ? "s" : ""}` : "",
        ]
          .filter(Boolean)
          .join(", "),
      relationshipsAdded: added.map((r) => `${r.id}: ${r.source} --${r.type}--> ${r.target}`),
      relationshipsRemoved: removed.map((r) => `${r.id}: ${r.source} --${r.type}--> ${r.target}`),
    });
  }

  return NextResponse.json({ ok: true });
}
