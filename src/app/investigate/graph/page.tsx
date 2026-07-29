"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Entity {
  id: string;
  type: string;
  name: string;
}

interface Relationship {
  id: string;
  source: string;
  type: string;
  target: string;
  tier: number;
  source_doc: string;
  effective_date?: string;
}

interface EnterpriseGraph {
  description: string;
  vocabulary: string[];
  entities: Entity[];
  relationships: Relationship[];
}

interface HistoryEntry {
  timestamp: string;
  summary: string;
  relationshipsAdded: string[];
  relationshipsRemoved: string[];
}

function nextRelId(relationships: Relationship[]): string {
  const nums = relationships
    .map((r) => /^rel-(\d+)$/.exec(r.id)?.[1])
    .filter((n): n is string => Boolean(n))
    .map(Number);
  return `rel-${nums.length > 0 ? Math.max(...nums) + 1 : 1}`;
}

/**
 * View/edit UI for the seeded graph fixture (data/enterprise_graph_seed.json)
 * that the Investigation Agent (/investigate) reasons over. This is a
 * hand-authored fixture, not something the AI writes — per
 * reports/enterprise_ontology_design.md, structured authoritative sources
 * (which this stands in for) own their own typing, and the AI never
 * reinterprets it.
 */
export default function GraphEditorPage() {
  const [graph, setGraph] = useState<EnterpriseGraph | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [newVocabTerm, setNewVocabTerm] = useState("");

  function reload() {
    return fetch("/api/graph")
      .then((res) => res.json())
      .then((data) => {
        setGraph(data.graph);
        setHistory(data.history ?? []);
        setLoading(false);
      });
  }

  useEffect(() => {
    reload();
  }, []);

  if (loading || !graph) {
    return <div className="p-4 text-sm text-gray-500">Loading graph…</div>;
  }

  function updateEntity(index: number, patch: Partial<Entity>) {
    setGraph((g) => {
      if (!g) return g;
      const entities = [...g.entities];
      entities[index] = { ...entities[index], ...patch };
      return { ...g, entities };
    });
  }

  function addEntity() {
    setGraph((g) => (g ? { ...g, entities: [...g.entities, { id: "", type: "Application", name: "" }] } : g));
  }

  function removeEntity(index: number) {
    setGraph((g) => (g ? { ...g, entities: g.entities.filter((_, i) => i !== index) } : g));
  }

  function updateRelationship(index: number, patch: Partial<Relationship>) {
    setGraph((g) => {
      if (!g) return g;
      const relationships = [...g.relationships];
      relationships[index] = { ...relationships[index], ...patch };
      return { ...g, relationships };
    });
  }

  function addRelationship() {
    setGraph((g) =>
      g
        ? {
            ...g,
            relationships: [
              ...g.relationships,
              {
                id: nextRelId(g.relationships),
                source: g.entities[0]?.id ?? "",
                type: g.vocabulary[0] ?? "",
                target: g.entities[0]?.id ?? "",
                tier: 1,
                source_doc: "",
              },
            ],
          }
        : g,
    );
  }

  function removeRelationship(index: number) {
    setGraph((g) => (g ? { ...g, relationships: g.relationships.filter((_, i) => i !== index) } : g));
  }

  function addVocabTerm() {
    const term = newVocabTerm.trim();
    if (!term) return;
    setGraph((g) => (g && !g.vocabulary.includes(term) ? { ...g, vocabulary: [...g.vocabulary, term] } : g));
    setNewVocabTerm("");
  }

  function removeVocabTerm(term: string) {
    setGraph((g) => (g ? { ...g, vocabulary: g.vocabulary.filter((t) => t !== term) } : g));
  }

  async function handleSave() {
    if (!graph) return;
    setSaving(true);
    setErrors([]);
    setSavedAt(null);
    try {
      const res = await fetch("/api/graph", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(graph),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.details ?? [data.error ?? "Save failed."]);
        return;
      }
      setSavedAt(Date.now());
      await reload();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Something went wrong."]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex h-screen max-w-5xl flex-col overflow-hidden">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold">Enterprise Graph — view &amp; edit</h1>
          <p className="text-xs text-gray-500">
            The small, hand-authored fixture the Investigation Agent reasons over. Edits here are
            saved directly to data/enterprise_graph_seed.json.
          </p>
        </div>
        <Link href="/investigate" className="text-xs font-medium text-blue-600 hover:underline">
          ← Back to Investigate
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {errors.length > 0 && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <p className="mb-1 font-medium">Could not save:</p>
            <ul className="list-inside list-disc">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {savedAt && (
          <div className="mb-4 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-700">
            Saved.
          </div>
        )}

        <section className="mb-6">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Relationship-type vocabulary
          </h2>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {graph.vocabulary.map((term) => (
              <span
                key={term}
                className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs"
              >
                {term}
                <button onClick={() => removeVocabTerm(term)} className="text-gray-400 hover:text-red-600">
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              className="rounded border px-2 py-1 text-xs"
              placeholder="new_relationship_type"
              value={newVocabTerm}
              onChange={(e) => setNewVocabTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addVocabTerm()}
            />
            <button onClick={addVocabTerm} className="rounded border px-2 py-1 text-xs font-medium">
              Add term
            </button>
          </div>
        </section>

        <section className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Entities</h2>
            <button onClick={addEntity} className="rounded border px-2 py-1 text-xs font-medium">
              + Add entity
            </button>
          </div>
          <div className="overflow-hidden rounded border">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="px-2 py-1.5">id</th>
                  <th className="px-2 py-1.5">type</th>
                  <th className="px-2 py-1.5">name</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody>
                {graph.entities.map((e, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-2 py-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={e.id}
                        onChange={(ev) => updateEntity(i, { id: ev.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={e.type}
                        onChange={(ev) => updateEntity(i, { type: ev.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={e.name}
                        onChange={(ev) => updateEntity(i, { name: ev.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button onClick={() => removeEntity(i)} className="text-gray-400 hover:text-red-600">
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Relationships (Tier 1/2 — ground truth)
            </h2>
            <button onClick={addRelationship} className="rounded border px-2 py-1 text-xs font-medium">
              + Add relationship
            </button>
          </div>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="px-2 py-1.5">source</th>
                  <th className="px-2 py-1.5">type</th>
                  <th className="px-2 py-1.5">target</th>
                  <th className="px-2 py-1.5">tier</th>
                  <th className="px-2 py-1.5">source_doc</th>
                  <th className="px-2 py-1.5">effective_date</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody>
                {graph.relationships.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-2 py-1">
                      <select
                        className="rounded border px-1 py-0.5"
                        value={r.source}
                        onChange={(ev) => updateRelationship(i, { source: ev.target.value })}
                      >
                        {graph.entities.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <select
                        className="rounded border px-1 py-0.5"
                        value={r.type}
                        onChange={(ev) => updateRelationship(i, { type: ev.target.value })}
                      >
                        {graph.vocabulary.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <select
                        className="rounded border px-1 py-0.5"
                        value={r.target}
                        onChange={(ev) => updateRelationship(i, { target: ev.target.value })}
                      >
                        {graph.entities.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        className="w-12 rounded border px-1 py-0.5"
                        value={r.tier}
                        onChange={(ev) => updateRelationship(i, { tier: Number(ev.target.value) })}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="w-32 rounded border px-1 py-0.5"
                        value={r.source_doc}
                        onChange={(ev) => updateRelationship(i, { source_doc: ev.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="w-24 rounded border px-1 py-0.5"
                        placeholder="YYYY-MM-DD"
                        value={r.effective_date ?? ""}
                        onChange={(ev) => updateRelationship(i, { effective_date: ev.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button onClick={() => removeRelationship(i)} className="text-gray-400 hover:text-red-600">
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded bg-black px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save graph"}
        </button>

        <section className="mt-8">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Graph evolution — how this grew as context was added
          </h2>
          {history.length === 0 ? (
            <p className="text-xs text-gray-400">
              No changes recorded yet — this timeline fills in as relationships are added, confirmed, or removed.
            </p>
          ) : (
            <ol className="space-y-2 border-l-2 border-gray-200 pl-4">
              {[...history].reverse().map((h, i) => (
                <li key={i} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-gray-400" />
                  <span className="font-mono text-[10px] text-gray-400">
                    {new Date(h.timestamp).toLocaleString()}
                  </span>
                  <span className="ml-2 font-medium">{h.summary}</span>
                  {h.relationshipsAdded.length > 0 && (
                    <div className="mt-0.5 text-green-700">+ {h.relationshipsAdded.join("; ")}</div>
                  )}
                  {h.relationshipsRemoved.length > 0 && (
                    <div className="mt-0.5 text-red-700">− {h.relationshipsRemoved.join("; ")}</div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
