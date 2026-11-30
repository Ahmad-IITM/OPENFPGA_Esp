import { useEffect, useMemo, useRef, useState } from "react";
import dagre from "dagre";
import { Maximize2, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import type { NetBit, RtlCell, RtlGraph, RtlPort } from "../types";

interface RtlSchematicViewProps {
  graph: RtlGraph | null;
  busy: boolean;
  onRefresh: () => void;
}

interface LayoutNode {
  id: string;
  label: string;
  sublabel: string;
  kind: "port-in" | "port-out" | "register" | "memory" | "comb";
  x: number;
  y: number;
  width: number;
  height: number;
  inputs: string[];
  outputs: string[];
}

interface LayoutEdge {
  id: string;
  points: Array<{ x: number; y: number }>;
  busWidth: number;
  label: string;
}

function classifyCell(cellType: string): "register" | "memory" | "comb" {
  const lower = cellType.toLowerCase();
  if (
    lower.includes("dff") ||
    lower.includes("dlatch") ||
    /^fd[rcsp]e$/i.test(cellType)
  ) {
    return "register";
  }
  if (lower.includes("mem") || /^ramb/i.test(cellType)) {
    return "memory";
  }
  return "comb";
}

function shortCellName(name: string): string {
  const parts = name.split("$");
  const last = parts[parts.length - 1] || name;
  return last.length > 18 ? `${last.slice(0, 15)}...` : last;
}

function buildLayout(graph: RtlGraph): {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
} {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: "LR",
    nodesep: 38,
    ranksep: 85,
    marginx: 40,
    marginy: 40,
  });
  g.setDefaultEdgeLabel(() => ({}));

  // Track signal drivers and sinks by numeric NetBit ID
  const sigDriver = new Map<number, { nodeId: string; pin: string }>();
  const sigSinks = new Map<number, Array<{ nodeId: string; pin: string }>>();

  const nodeMeta = new Map<string, Omit<LayoutNode, "x" | "y">>();

  // 1. Top-level ports
  for (const port of graph.ports as RtlPort[]) {
    const id = `port:${port.name}`;
    const isOut = port.direction === "Output";
    const label = port.width > 1 ? `${port.name} [${port.width - 1}:0]` : port.name;
    const width = Math.max(96, label.length * 7.5 + 24);
    const height = 30;

    nodeMeta.set(id, {
      id,
      label,
      sublabel: isOut ? "OUT" : "IN",
      kind: isOut ? "port-out" : "port-in",
      width,
      height,
      inputs: isOut ? [port.name] : [],
      outputs: isOut ? [] : [port.name],
    });
    g.setNode(id, { width, height });

    for (const bit of port.bits) {
      if (typeof bit === "number") {
        if (isOut) {
          const list = sigSinks.get(bit) ?? [];
          list.push({ nodeId: id, pin: port.name });
          sigSinks.set(bit, list);
        } else {
          sigDriver.set(bit, { nodeId: id, pin: port.name });
        }
      }
    }
  }

  // 2. RTL cells
  for (const cell of graph.cells as RtlCell[]) {
    const id = `cell:${cell.name}`;
    const inputs: string[] = [];
    const outputs: string[] = [];

    for (const [pin, dir] of Object.entries(cell.port_directions)) {
      if (dir === "output") {
        outputs.push(pin);
      } else {
        inputs.push(pin);
      }
    }
    if (inputs.length === 0 && outputs.length === 0) {
      for (const pin of Object.keys(cell.connections)) {
        if (pin === "Y" || pin === "Q" || pin === "O") outputs.push(pin);
        else inputs.push(pin);
      }
    }

    const pinRows = Math.max(inputs.length, outputs.length, 1);
    const height = Math.max(46, 26 + pinRows * 15);
    const title = cell.cell_type.replace(/^\$/, "");
    const width = Math.max(124, title.length * 8 + 44);

    nodeMeta.set(id, {
      id,
      label: title,
      sublabel: shortCellName(cell.name),
      kind: classifyCell(cell.cell_type),
      width,
      height,
      inputs,
      outputs,
    });
    g.setNode(id, { width, height });

    for (const [pin, bits] of Object.entries(cell.connections)) {
      const isOut =
        cell.port_directions[pin] === "output" ||
        (!cell.port_directions[pin] && (pin === "Y" || pin === "Q" || pin === "O"));

      for (const bit of bits as NetBit[]) {
        if (typeof bit === "number") {
          if (isOut) {
            sigDriver.set(bit, { nodeId: id, pin });
          } else {
            const list = sigSinks.get(bit) ?? [];
            list.push({ nodeId: id, pin });
            sigSinks.set(bit, list);
          }
        }
      }
    }
  }

  // 3. Group bit-level connections into bus edges between (driverNode -> sinkNode)
  const groupedEdges = new Map<
    string,
    { src: string; dst: string; bits: Set<number>; pinLabel: string }
  >();

  for (const [sig, driver] of sigDriver.entries()) {
    const sinks = sigSinks.get(sig);
    if (!sinks) continue;
    for (const sink of sinks) {
      if (driver.nodeId === sink.nodeId) continue;
      const key = `${driver.nodeId}->${sink.nodeId}:${driver.pin}->${sink.pin}`;
      let entry = groupedEdges.get(key);
      if (!entry) {
        entry = {
          src: driver.nodeId,
          dst: sink.nodeId,
          bits: new Set<number>(),
          pinLabel: `${driver.pin}→${sink.pin}`,
        };
        groupedEdges.set(key, entry);
      }
      entry.bits.add(sig);
    }
  }

  for (const [key, e] of groupedEdges.entries()) {
    g.setEdge(e.src, e.dst, { busWidth: e.bits.size, label: e.pinLabel }, key);
  }

  dagre.layout(g);

  const nodes: LayoutNode[] = [];
  for (const id of g.nodes()) {
    const pos = g.node(id);
    const meta = nodeMeta.get(id);
    if (pos && meta) {
      nodes.push({
        ...meta,
        x: pos.x - meta.width / 2,
        y: pos.y - meta.height / 2,
      });
    }
  }

  const edges: LayoutEdge[] = [];
  for (const e of g.edges()) {
    const edgeData = g.edge(e) as {
      points?: Array<{ x: number; y: number }>;
      busWidth?: number;
    };
    const bw = edgeData?.busWidth ?? 1;
    edges.push({
      id: `${e.v}-${e.w}-${e.name ?? ""}`,
      points: edgeData?.points ?? [],
      busWidth: bw,
      label: bw > 1 ? `[${bw - 1}:0]` : "",
    });
  }

  const graphMeta = g.graph();
  return {
    nodes,
    edges,
    width: Math.max(400, (graphMeta?.width ?? 600) + 40),
    height: Math.max(300, (graphMeta?.height ?? 400) + 40),
  };
}

function buildOrthoPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) / 2;
    d += ` L ${midX.toFixed(1)} ${prev.y.toFixed(1)} L ${midX.toFixed(1)} ${curr.y.toFixed(1)} L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

export function RtlSchematicView({
  graph,
  busy,
  onRefresh,
}: RtlSchematicViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const layout = useMemo(() => (graph ? buildLayout(graph) : null), [graph]);

  const fitToView = () => {
    if (!layout || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const scaleX = (rect.width - 32) / layout.width;
    const scaleY = (rect.height - 32) / layout.height;
    const nextZoom = Math.min(1.4, Math.max(0.25, Math.min(scaleX, scaleY)));
    setZoom(nextZoom);
    setPan({
      x: Math.max(16, (rect.width - layout.width * nextZoom) / 2),
      y: Math.max(16, (rect.height - layout.height * nextZoom) / 2),
    });
  };

  useEffect(() => {
    fitToView();
  }, [layout]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.min(3, Math.max(0.2, z * factor)));
  };

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Schematic Toolbar */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-[#F8F9FA] px-3 select-none">
        <div className="flex items-center gap-3 text-[11px] text-[#5A626A]">
          <span className="font-semibold text-[#1E1E1E]">
            {graph ? `Elaborated Design: ${graph.module_name}` : "RTL Schematic"}
          </span>
          {graph && (
            <span className="font-mono">
              {graph.ports.length} ports · {graph.cells.length} cells ·{" "}
              {graph.nets.length} nets
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, z * 1.15))}
            title="Zoom In"
            className="rounded border border-[#C8CDD2] bg-white p-1 text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.2, z * 0.85))}
            title="Zoom Out"
            className="rounded border border-[#C8CDD2] bg-white p-1 text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            title="Fit to View"
            className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            className="flex items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
            Elaborate
          </button>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={(e) => {
          setDragging(true);
          dragOrigin.current = {
            x: e.clientX,
            y: e.clientY,
            panX: pan.x,
            panY: pan.y,
          };
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          setPan({
            x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x),
            y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y),
          });
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
        className="relative min-h-0 flex-1 cursor-grab overflow-hidden bg-white active:cursor-grabbing"
        style={{
          backgroundImage:
            "linear-gradient(to right, #E8ECF0 1px, transparent 1px), linear-gradient(to bottom, #E8ECF0 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      >
        {!layout ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[#5A626A]">
            <p>
              Click <strong>Elaborate</strong> or select{" "}
              <strong>Open Elaborated Design</strong> in the Flow Navigator to
              generate the RTL schematic.
            </p>
          </div>
        ) : (
          <svg className="h-full w-full">
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Wires */}
              {layout.edges.map((edge) => {
                const isBus = edge.busWidth > 1;
                const mid = edge.points[Math.floor(edge.points.length / 2)];
                return (
                  <g key={edge.id}>
                    <path
                      d={buildOrthoPath(edge.points)}
                      fill="none"
                      stroke={isBus ? "#0066B8" : "#4A5568"}
                      strokeWidth={isBus ? 2.2 : 1.2}
                    />
                    {edge.label && mid && (
                      <text
                        x={mid.x}
                        y={mid.y - 4}
                        textAnchor="middle"
                        fontSize={9}
                        fontFamily="Consolas, monospace"
                        fill="#0066B8"
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {layout.nodes.map((node) => {
                const palette =
                  node.kind === "register"
                    ? { fill: "#E6F4EA", stroke: "#1A7F37", header: "#1A7F37" }
                    : node.kind === "memory"
                      ? { fill: "#FFF4E5", stroke: "#B25E00", header: "#B25E00" }
                      : node.kind === "port-in" || node.kind === "port-out"
                        ? { fill: "#F5F6F7", stroke: "#5A626A", header: "#5A626A" }
                        : { fill: "#DCEBF7", stroke: "#0066B8", header: "#0066B8" };

                return (
                  <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                    <rect
                      width={node.width}
                      height={node.height}
                      rx={node.kind.startsWith("port") ? 3 : 2}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={1.3}
                    />
                    <text
                      x={node.width / 2}
                      y={15}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={600}
                      fontFamily="Segoe UI, sans-serif"
                      fill="#1E1E1E"
                    >
                      {node.label}
                    </text>
                    <text
                      x={node.width / 2}
                      y={26}
                      textAnchor="middle"
                      fontSize={9}
                      fontFamily="Consolas, monospace"
                      fill="#5A626A"
                    >
                      {node.sublabel}
                    </text>

                    {/* Pin labels for cells */}
                    {!node.kind.startsWith("port") && (
                      <>
                        {node.inputs.slice(0, 6).map((pin, idx) => (
                          <text
                            key={`in-${pin}`}
                            x={6}
                            y={38 + idx * 12}
                            fontSize={8.5}
                            fontFamily="Consolas, monospace"
                            fill="#1E1E1E"
                          >
                            {pin}
                          </text>
                        ))}
                        {node.outputs.slice(0, 6).map((pin, idx) => (
                          <text
                            key={`out-${pin}`}
                            x={node.width - 6}
                            y={38 + idx * 12}
                            textAnchor="end"
                            fontSize={8.5}
                            fontFamily="Consolas, monospace"
                            fill="#1E1E1E"
                          >
                            {pin}
                          </text>
                        ))}
                      </>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>
    </div>
  );
}
