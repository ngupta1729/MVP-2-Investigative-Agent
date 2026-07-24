import type { ProcessGraph, ProcessNode } from "./graph";

/** Assigns each node a (layer, position-within-layer) via a simple topological layering, so all three export formats — and the on-screen graph — lay nodes out left-to-right consistently. */
export function computeLayers(graph: ProcessGraph): Map<string, { layer: number; index: number }> {
  const incoming = new Map<string, number>();
  for (const node of graph.nodes) incoming.set(node.id, 0);
  for (const edge of graph.edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }

  const layerOf = new Map<string, number>();
  let frontier = graph.nodes.filter((n) => (incoming.get(n.id) ?? 0) === 0).map((n) => n.id);
  const visited = new Set<string>();
  let layer = 0;

  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      if (visited.has(id)) continue;
      visited.add(id);
      layerOf.set(id, layer);
      for (const edge of graph.edges) {
        if (edge.source === id && !visited.has(edge.target)) next.push(edge.target);
      }
    }
    frontier = next;
    layer += 1;
  }

  // Anything left (e.g. a cycle) goes in a trailing layer so export never drops a node.
  for (const node of graph.nodes) {
    if (!layerOf.has(node.id)) layerOf.set(node.id, layer);
  }

  const perLayerCount = new Map<number, number>();
  const result = new Map<string, { layer: number; index: number }>();
  for (const node of graph.nodes) {
    const l = layerOf.get(node.id) ?? 0;
    const index = perLayerCount.get(l) ?? 0;
    perLayerCount.set(l, index + 1);
    result.set(node.id, { layer: l, index });
  }
  return result;
}

const N8N_TYPE_BY_NODE_TYPE: Record<ProcessNode["type"], string> = {
  event: "n8n-nodes-base.manualTrigger",
  automation: "n8n-nodes-base.noOp",
  human_task: "n8n-nodes-base.noOp",
  decision: "n8n-nodes-base.if",
};

export function toN8nWorkflow(graph: ProcessGraph, name = "Process Workflow") {
  const layout = computeLayers(graph);
  const nameById = new Map(graph.nodes.map((n) => [n.id, n.label || n.id]));

  const nodes = graph.nodes.map((node) => {
    const pos = layout.get(node.id) ?? { layer: 0, index: 0 };
    return {
      id: node.id,
      name: node.label || node.id,
      type: N8N_TYPE_BY_NODE_TYPE[node.type],
      typeVersion: 1,
      position: [pos.layer * 260, pos.index * 160],
      parameters:
        node.type === "human_task"
          ? { notes: `Manual step: ${node.description ?? node.label}` }
          : node.type === "decision"
            ? { notes: node.description ?? "" }
            : { notes: node.description ?? "" },
    };
  });

  const connections: Record<string, { main: { node: string; type: "main"; index: number }[][] }> = {};
  const outgoingByNode = new Map<string, typeof graph.edges>();
  for (const edge of graph.edges) {
    const list = outgoingByNode.get(edge.source) ?? [];
    list.push(edge);
    outgoingByNode.set(edge.source, list);
  }

  for (const node of graph.nodes) {
    const outgoing = outgoingByNode.get(node.id);
    if (!outgoing || outgoing.length === 0) continue;
    const sourceName = nameById.get(node.id) ?? node.id;

    if (node.type === "decision") {
      // n8n's IF node has exactly two outputs; extra branches collapse into the second output.
      const branches: { node: string; type: "main"; index: number }[][] = [[], []];
      outgoing.forEach((edge, i) => {
        const outputIndex = i === 0 ? 0 : 1;
        branches[outputIndex].push({
          node: nameById.get(edge.target) ?? edge.target,
          type: "main",
          index: 0,
        });
      });
      connections[sourceName] = { main: branches };
    } else {
      connections[sourceName] = {
        main: [
          outgoing.map((edge) => ({
            node: nameById.get(edge.target) ?? edge.target,
            type: "main" as const,
            index: 0,
          })),
        ],
      };
    }
  }

  return {
    name,
    nodes,
    connections,
    active: false,
    settings: {},
  };
}

function xmlEscape(value: string | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BPMN_TAG_BY_NODE_TYPE: Record<ProcessNode["type"], string> = {
  event: "startEvent",
  automation: "task",
  human_task: "userTask",
  decision: "exclusiveGateway",
};

export function toBpmnXml(graph: ProcessGraph, processName = "Process"): string {
  const layout = computeLayers(graph);
  const processId = "Process_1";

  const flowElements = graph.nodes
    .map((node) => {
      const tag = BPMN_TAG_BY_NODE_TYPE[node.type];
      const outgoing = graph.edges.filter((e) => e.source === node.id);
      const incoming = graph.edges.filter((e) => e.target === node.id);
      const refs = [
        ...incoming.map((e) => `      <bpmn:incoming>${xmlEscape(e.id)}</bpmn:incoming>`),
        ...outgoing.map((e) => `      <bpmn:outgoing>${xmlEscape(e.id)}</bpmn:outgoing>`),
      ].join("\n");
      return `    <bpmn:${tag} id="${xmlEscape(node.id)}" name="${xmlEscape(node.label)}">\n${refs ? refs + "\n" : ""}    </bpmn:${tag}>`;
    })
    .join("\n");

  const sequenceFlows = graph.edges
    .map(
      (edge) =>
        `    <bpmn:sequenceFlow id="${xmlEscape(edge.id)}" sourceRef="${xmlEscape(edge.source)}" targetRef="${xmlEscape(edge.target)}"${edge.label ? ` name="${xmlEscape(edge.label)}"` : ""} />`,
    )
    .join("\n");

  const shapes = graph.nodes
    .map((node) => {
      const pos = layout.get(node.id) ?? { layer: 0, index: 0 };
      const x = 150 + pos.layer * 220;
      const y = 100 + pos.index * 140;
      const w = node.type === "decision" ? 50 : 100;
      const h = node.type === "decision" ? 50 : 80;
      return `      <bpmndi:BPMNShape id="${xmlEscape(node.id)}_di" bpmnElement="${xmlEscape(node.id)}">\n        <dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}" />\n      </bpmndi:BPMNShape>`;
    })
    .join("\n");

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeDi = graph.edges
    .map((edge) => {
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      const sPos = source ? (layout.get(source.id) ?? { layer: 0, index: 0 }) : { layer: 0, index: 0 };
      const tPos = target ? (layout.get(target.id) ?? { layer: 0, index: 0 }) : { layer: 0, index: 0 };
      const x1 = 150 + sPos.layer * 220 + 100;
      const y1 = 100 + sPos.index * 140 + 40;
      const x2 = 150 + tPos.layer * 220;
      const y2 = 100 + tPos.index * 140 + 40;
      return `      <bpmndi:BPMNEdge id="${xmlEscape(edge.id)}_di" bpmnElement="${xmlEscape(edge.id)}">\n        <di:waypoint x="${x1}" y="${y1}" />\n        <di:waypoint x="${x2}" y="${y2}" />\n      </bpmndi:BPMNEdge>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                   xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                   xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                   xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
                   id="Definitions_1"
                   targetNamespace="http://process-os.local/bpmn">
  <bpmn:process id="${processId}" name="${xmlEscape(processName)}" isExecutable="false">
${flowElements}
${sequenceFlows}
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${processId}">
${shapes}
${edgeDi}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;
}

function mermaidShape(node: ProcessNode): [string, string] {
  const label = node.label.replace(/"/g, "'");
  switch (node.type) {
    case "event":
      return [`((${label}))`, ""];
    case "decision":
      return [`{${label}}`, ""];
    case "human_task":
      return [`[/${label}/]`, ""];
    case "automation":
    default:
      return [`[${label}]`, ""];
  }
}

export function toMermaid(graph: ProcessGraph): string {
  const lines = ["flowchart TD"];
  for (const node of graph.nodes) {
    const [shape] = mermaidShape(node);
    lines.push(`  ${node.id}${shape}`);
  }
  for (const edge of graph.edges) {
    lines.push(`  ${edge.source} -->${edge.label ? `|${edge.label}|` : ""} ${edge.target}`);
  }
  return lines.join("\n");
}
