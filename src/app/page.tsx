"use client";

import { useState } from "react";
import { ChatPanel, type ChatMessage } from "@/components/ChatPanel";
import { GraphCanvas } from "@/components/GraphCanvas";
import { emptyGraph, type ProcessGraph } from "@/lib/graph";
import { toN8nWorkflow, toBpmnXml, toMermaid } from "@/lib/export";

const GREETING: ChatMessage = {
  role: "assistant",
  content:
    "Describe how a business process works — what triggers it and what should happen. I'll ask clarifying questions and build the process graph as we go.",
};

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [graph, setGraph] = useState<ProcessGraph>(emptyGraph);
  const [loading, setLoading] = useState(false);
  const [interviewComplete, setInterviewComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend(text: string) {
    const nextMessages = [...messages, { role: "user" as const, content: text }];
    setMessages(nextMessages);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages, graph }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? `Request failed (${res.status})`);
      }
      const data = await res.json();
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      setGraph(data.graph);
      setInterviewComplete(Boolean(data.interviewComplete));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function handleExport(format: "n8n" | "bpmn" | "mermaid") {
    if (format === "n8n") {
      download(
        "workflow.n8n.json",
        JSON.stringify(toN8nWorkflow(graph), null, 2),
        "application/json",
      );
    } else if (format === "bpmn") {
      download("process.bpmn", toBpmnXml(graph), "application/xml");
    } else {
      download("process.mmd", toMermaid(graph), "text/plain");
    }
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold">Process OS — MVI</h1>
          <p className="text-xs text-gray-500">
            {interviewComplete
              ? "Graph looks demo-ready — feel free to keep refining or export."
              : "Describe your process to get started."}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => handleExport("n8n")}
            disabled={graph.nodes.length === 0}
            className="rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            Export n8n
          </button>
          <button
            onClick={() => handleExport("bpmn")}
            disabled={graph.nodes.length === 0}
            className="rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            Export BPMN
          </button>
          <button
            onClick={() => handleExport("mermaid")}
            disabled={graph.nodes.length === 0}
            className="rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            Export Mermaid
          </button>
        </div>
      </header>
      {error && (
        <div className="border-b bg-red-50 px-4 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[380px_1fr] overflow-hidden">
        <div className="min-h-0 border-r">
          <ChatPanel messages={messages} onSend={handleSend} loading={loading} />
        </div>
        <div className="relative min-h-0">
          <GraphCanvas graph={graph} />
        </div>
      </div>
    </div>
  );
}
