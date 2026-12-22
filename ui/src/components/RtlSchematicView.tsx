import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dagre from "dagre";
import {
  Flame,
  Maximize2,
  Map as MapIcon,
  RefreshCw,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { NetBit, RtlCell, RtlGraph, RtlPort } from "../types";
import {
  getHeatTierStyle,
  type SignalToggleActivity,
  type WaveformToggleSummary,
} from "../utils/toggleActivity";

export interface RtlSchematicViewProps {
  graph: RtlGraph | null;
  busy: boolean;
  onRefresh: () => void;
  /** Optional switching activity summary (from `computeWaveformToggleActivity`) or per-net map. */
  netActivity?: WaveformToggleSummary | Record<string, SignalToggleActivity> | null;
}

type NodeKind =
  | "port-in"
  | "port-out"
  | "port-inout"
  | "register"
  | "arith"
  | "mux"
  | "memory"
  | "comb";

interface LayoutNode {
  id: string;
  label: string;
  sublabel: string;
  kind: NodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  inputs: string[];
  outputs: string[];
  portBits: number[];
  portName?: string;
}

interface LayoutEdge {
  id: string;
  srcId: string;
  dstId: string;
  srcPin: string;
  dstPin: string;
  points: Array<{ x: number; y: number }>;
  busWidth: number;
  bits: number[];
  netKey: string;
  netName: string;
  label: string;
  labelPos: { x: number; y: number };
}

interface ThemePalette {
  canvasBg: string;
  gridLine: string;
  toolbarBg: string;
  toolbarBorder: string;
  panelBg: string;
  panelBorder: string;
  text: string;
  muted: string;
  wire: string;
  busWire: string;
  wireHighlight: string;
  labelBg: string;
  labelBorder: string;
  labelText: string;
  pinDot: string;
  minimapBg: string;
  minimapBorder: string;
  viewportFill: string;
  viewportStroke: string;
  nodes: Record<NodeKind, { fill: string; headerFill: string; stroke: string; badge: string; badgeText: string }>;
}

const DARK_PALETTE: ThemePalette = {
  canvasBg: "#0a0e13",
  gridLine: "rgba(148, 163, 184, 0.08)",
  toolbarBg: "#151b24",
  toolbarBorder: "#28313f",
  panelBg: "rgba(15, 20, 27, 0.92)",
  panelBorder: "#2c3747",
  text: "#e6ecf2",
  muted: "#8b98a8",
  wire: "#64748b",
  busWire: "#38bdf8",
  wireHighlight: "#22d3ee",
  labelBg: "rgba(11, 15, 21, 0.9)",
  labelBorder: "#334155",
  labelText: "#cbd5e1",
  pinDot: "#94a3b8",
  minimapBg: "rgba(10, 14, 19, 0.9)",
  minimapBorder: "#334155",
  viewportFill: "rgba(56, 189, 248, 0.14)",
  viewportStroke: "#38bdf8",
  nodes: {
    "port-in": {
      fill: "#0f1c22",
      headerFill: "#132a33",
      stroke: "#0ea5e9",
      badge: "#0369a1",
      badgeText: "#e0f2fe",
    },
    "port-out": {
      fill: "#1f1810",
      headerFill: "#2f2213",
      stroke: "#f59e0b",
      badge: "#b45309",
      badgeText: "#fef3c7",
    },
    "port-inout": {
      fill: "#0f1f1e",
      headerFill: "#142e2c",
      stroke: "#14b8a6",
      badge: "#0f766e",
      badgeText: "#ccfbf1",
    },
    register: {
      fill: "#0e1d16",
      headerFill: "#132d21",
      stroke: "#22c55e",
      badge: "#15803d",
      badgeText: "#dcfce7",
    },
    arith: {
      fill: "#1f1910",
      headerFill: "#2f2412",
      stroke: "#d97706",
      badge: "#b45309",
      badgeText: "#fef3c7",
    },
    mux: {
      fill: "#0e1f1e",
      headerFill: "#122f2c",
      stroke: "#14b8a6",
      badge: "#0f766e",
      badgeText: "#ccfbf1",
    },
    memory: {
      fill: "#221610",
      headerFill: "#332016",
      stroke: "#ea580c",
      badge: "#c2410c",
      badgeText: "#ffedd5",
    },
    comb: {
      fill: "#101a28",
      headerFill: "#16263a",
      stroke: "#3b82f6",
      badge: "#1d4ed8",
      badgeText: "#dbeafe",
    },
  },
};

const LIGHT_PALETTE: ThemePalette = {
  canvasBg: "#f8fafc",
  gridLine: "rgba(100, 116, 139, 0.14)",
  toolbarBg: "#eef2f6",
  toolbarBorder: "#cbd5e1",
  panelBg: "rgba(255, 255, 255, 0.94)",
  panelBorder: "#cbd5e1",
  text: "#0f172a",
  muted: "#475569",
  wire: "#475569",
  busWire: "#0284c7",
  wireHighlight: "#0369a1",
  labelBg: "rgba(255, 255, 255, 0.92)",
  labelBorder: "#cbd5e1",
  labelText: "#1e293b",
  pinDot: "#475569",
  minimapBg: "rgba(241, 245, 249, 0.94)",
  minimapBorder: "#94a3b8",
  viewportFill: "rgba(2, 132, 199, 0.14)",
  viewportStroke: "#0284c7",
  nodes: {
    "port-in": {
      fill: "#e0f2fe",
      headerFill: "#bae6fd",
      stroke: "#0284c7",
      badge: "#0369a1",
      badgeText: "#ffffff",
    },
    "port-out": {
      fill: "#fef3c7",
      headerFill: "#fde68a",
      stroke: "#d97706",
      badge: "#b45309",
      badgeText: "#ffffff",
    },
    "port-inout": {
      fill: "#ccfbf1",
      headerFill: "#99f6e4",
      stroke: "#0d9488",
      badge: "#0f766e",
      badgeText: "#ffffff",
    },
    register: {
      fill: "#dcfce7",
      headerFill: "#bbf7d0",
      stroke: "#16a34a",
      badge: "#15803d",
      badgeText: "#ffffff",
    },
    arith: {
      fill: "#ffedd5",
      headerFill: "#fed7aa",
      stroke: "#d97706",
      badge: "#b45309",
      badgeText: "#ffffff",
    },
    mux: {
      fill: "#ccfbf1",
      headerFill: "#99f6e4",
      stroke: "#0d9488",
      badge: "#0f766e",
      badgeText: "#ffffff",
    },
    memory: {
      fill: "#fee2e2",
      headerFill: "#fecaca",
      stroke: "#c2410c",
      badge: "#9a3412",
      badgeText: "#ffffff",
    },
    comb: {
      fill: "#dbeafe",
      headerFill: "#bfdbfe",
      stroke: "#2563eb",
      badge: "#1d4ed8",
      badgeText: "#ffffff",
    },
  },
};

function useResolvedTheme(): "dark" | "light" {
  const read = (): "dark" | "light" => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.getAttribute("data-theme") === "light"
      ? "light"
      : "dark";
  };
  const [theme, setTheme] = useState<"dark" | "light">(read);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const obs = new MutationObserver(() => setTheme(read()));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  return theme;
}

function classifyCell(cellType: string): NodeKind {
  const lower = cellType.toLowerCase();
  if (
    lower.includes("dff") ||
    lower.includes("dlatch") ||
    lower.includes("sdff") ||
    lower.includes("adff") ||
    /^fd[rcsp]e$/i.test(cellType)
  ) {
    return "register";
  }
  if (lower.includes("mem") || /^ramb/i.test(cellType)) {
    return "memory";
  }
  if (lower.includes("mux") || lower.includes("pmux") || lower.includes("tribuf")) {
    return "mux";
  }
  if (
    lower.includes("add") ||
    lower.includes("sub") ||
    lower.includes("mul") ||
    lower.includes("div") ||
    lower.includes("alu") ||
    lower.includes("shl") ||
    lower.includes("shr") ||
    lower.includes("sshl") ||
    lower.includes("sshr") ||
    lower.includes("eq") ||
    lower.includes("ne") ||
    lower.includes("lt") ||
    lower.includes("gt") ||
    lower.includes("carry")
  ) {
    return "arith";
  }
  return "comb";
}

function shortCellName(name: string): string {
  const parts = name.split("$");
  const last = parts[parts.length - 1] || name;
  return last.length > 20 ? `${last.slice(0, 17)}...` : last;
}

function cellHeaderHeight(kind: NodeKind): number {
  return kind.startsWith("port") ? 32 : 30;
}

function getPinAnchor(
  node: LayoutNode,
  pinName: string,
  isOutput: boolean
): { x: number; y: number } {
  if (node.kind.startsWith("port")) {
    return {
      x: isOutput ? node.x + node.width : node.x,
      y: node.y + node.height / 2,
    };
  }
  const list = isOutput ? node.outputs : node.inputs;
  const idx = list.indexOf(pinName);
  const clampedIdx = idx >= 0 ? Math.min(idx, 11) : 0;
  return {
    x: isOutput ? node.x + node.width : node.x,
    y: node.y + cellHeaderHeight(node.kind) + 10 + clampedIdx * 14,
  };
}

function buildManhattanPath(
  start: { x: number; y: number },
  end: { x: number; y: number },
  viaPoints: Array<{ x: number; y: number }>,
  laneOffset: number
): { d: string; labelPos: { x: number; y: number } } {
  const stub = 14;
  // Backward / feedback edge routes cleanly around with an explicit vertical drop
  if (end.x <= start.x + stub * 1.5) {
    const exitX = start.x + stub + Math.abs(laneOffset % 16);
    const enterX = end.x - stub - Math.abs(laneOffset % 16);
    const detourY =
      (viaPoints.length > 0
        ? viaPoints.reduce((acc, p) => acc + p.y, 0) / viaPoints.length
        : Math.min(start.y, end.y) - 34) -
      28 -
      (laneOffset % 24);
    const pts = [
      start,
      { x: exitX, y: start.y },
      { x: exitX, y: detourY },
      { x: enterX, y: detourY },
      { x: enterX, y: end.y },
      end,
    ];
    const d = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    return {
      d,
      labelPos: { x: (exitX + enterX) / 2, y: detourY - 5 },
    };
  }

  // Forward orthogonal Manhattan routing through a clean channel X
  const rawMidX =
    viaPoints.length > 2
      ? viaPoints[Math.floor(viaPoints.length / 2)].x
      : (start.x + end.x) / 2;
  const minMid = start.x + stub;
  const maxMid = end.x - stub;
  const midX = Math.max(minMid, Math.min(maxMid, rawMidX + laneOffset));

  const d =
    Math.abs(start.y - end.y) < 0.8
      ? `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`
      : `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${midX.toFixed(1)} ${start.y.toFixed(1)} L ${midX.toFixed(1)} ${end.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;

  return {
    d,
    labelPos: {
      x: Math.abs(start.y - end.y) < 0.8 ? (start.x + end.x) / 2 : midX,
      y: (start.y + end.y) / 2 - 5,
    },
  };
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
    nodesep: 42,
    ranksep: 108,
    marginx: 48,
    marginy: 48,
  });
  g.setDefaultEdgeLabel(() => ({}));

  // Map NetBit id -> readable net name
  const bitToNetName = new Map<number, string>();
  for (const net of graph.nets) {
    const cleanName = net.name.replace(/^\\/, "");
    for (const bit of net.bits) {
      if (typeof bit === "number" && !bitToNetName.has(bit)) {
        bitToNetName.set(bit, cleanName);
      }
    }
  }

  const sigDriver = new Map<number, { nodeId: string; pin: string }>();
  const sigSinks = new Map<number, Array<{ nodeId: string; pin: string }>>();
  const nodeMeta = new Map<string, Omit<LayoutNode, "x" | "y">>();

  // 1. Top-level ports
  for (const port of graph.ports as RtlPort[]) {
    const id = `port:${port.name}`;
    const isOut = port.direction === "Output";
    const isInOut = port.direction === "InOut";
    const kind: NodeKind = isInOut
      ? "port-inout"
      : isOut
        ? "port-out"
        : "port-in";
    const label = port.width > 1 ? `${port.name}[${port.width - 1}:0]` : port.name;
    const width = Math.max(112, label.length * 7.2 + 54);
    const height = 32;
    const numericBits = port.bits.filter((b): b is number => typeof b === "number");

    for (const bit of numericBits) {
      if (!bitToNetName.has(bit)) bitToNetName.set(bit, port.name);
    }

    nodeMeta.set(id, {
      id,
      label,
      sublabel: isInOut ? "IO" : isOut ? "OUT" : "IN",
      kind,
      width,
      height,
      inputs: isOut || isInOut ? [port.name] : [],
      outputs: !isOut ? [port.name] : [],
      portBits: numericBits,
      portName: port.name,
    });
    g.setNode(id, { width, height });

    for (const bit of numericBits) {
      if (isOut) {
        const list = sigSinks.get(bit) ?? [];
        list.push({ nodeId: id, pin: port.name });
        sigSinks.set(bit, list);
      } else {
        sigDriver.set(bit, { nodeId: id, pin: port.name });
        if (isInOut) {
          const list = sigSinks.get(bit) ?? [];
          list.push({ nodeId: id, pin: port.name });
          sigSinks.set(bit, list);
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
      if (dir === "output") outputs.push(pin);
      else inputs.push(pin);
    }
    if (inputs.length === 0 && outputs.length === 0) {
      for (const pin of Object.keys(cell.connections)) {
        if (pin === "Y" || pin === "Q" || pin === "O") outputs.push(pin);
        else inputs.push(pin);
      }
    }

    inputs.sort();
    outputs.sort();

    const visiblePinRows = Math.min(Math.max(inputs.length, outputs.length, 1), 12);
    const kind = classifyCell(cell.cell_type);
    const height = Math.max(52, cellHeaderHeight(kind) + 12 + visiblePinRows * 14);
    const title = cell.cell_type.replace(/^\$/, "");
    const maxPinLen = Math.max(
      ...inputs.map((p) => p.length),
      ...outputs.map((p) => p.length),
      2
    );
    const width = Math.max(138, title.length * 7.8 + 42, maxPinLen * 12 + 64);

    nodeMeta.set(id, {
      id,
      label: title,
      sublabel: shortCellName(cell.name),
      kind,
      width,
      height,
      inputs,
      outputs,
      portBits: [],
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

  // 3. Group bit-level connections into bus edges
  const groupedEdges = new Map<
    string,
    {
      src: string;
      dst: string;
      srcPin: string;
      dstPin: string;
      bits: Set<number>;
      netName: string;
    }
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
          srcPin: driver.pin,
          dstPin: sink.pin,
          bits: new Set<number>(),
          netName: bitToNetName.get(sig) ?? driver.pin,
        };
        groupedEdges.set(key, entry);
      }
      entry.bits.add(sig);
    }
  }

  for (const [key, e] of groupedEdges.entries()) {
    g.setEdge(
      e.src,
      e.dst,
      {
        srcPin: e.srcPin,
        dstPin: e.dstPin,
        bits: Array.from(e.bits).sort((a, b) => a - b),
        busWidth: e.bits.size,
        netName: e.netName,
      },
      key
    );
  }

  dagre.layout(g);

  const nodes: LayoutNode[] = [];
  const nodeMap = new Map<string, LayoutNode>();
  for (const id of g.nodes()) {
    const pos = g.node(id);
    const meta = nodeMeta.get(id);
    if (pos && meta) {
      const node: LayoutNode = {
        ...meta,
        x: pos.x - meta.width / 2,
        y: pos.y - meta.height / 2,
      };
      nodes.push(node);
      nodeMap.set(id, node);
    }
  }

  const edges: LayoutEdge[] = [];
  let edgeIdx = 0;
  for (const e of g.edges()) {
    const edgeData = g.edge(e) as {
      points?: Array<{ x: number; y: number }>;
      busWidth?: number;
      bits?: number[];
      srcPin?: string;
      dstPin?: string;
      netName?: string;
    };
    const srcNode = nodeMap.get(e.v);
    const dstNode = nodeMap.get(e.w);
    if (!srcNode || !dstNode) continue;

    const srcPin = edgeData?.srcPin ?? "";
    const dstPin = edgeData?.dstPin ?? "";
    const start = getPinAnchor(srcNode, srcPin, true);
    const end = getPinAnchor(dstNode, dstPin, false);
    const bw = edgeData?.busWidth ?? 1;
    const netName = edgeData?.netName ?? srcPin;
    const netKey = `${netName}:${(edgeData?.bits ?? []).join(",")}`;
    const laneOffset = ((edgeIdx % 7) - 3) * 7;
    const { labelPos } = buildManhattanPath(
      start,
      end,
      edgeData?.points ?? [],
      laneOffset
    );
    edgeIdx += 1;

    edges.push({
      id: `${e.v}-${e.w}-${e.name ?? edgeIdx}`,
      srcId: e.v,
      dstId: e.w,
      srcPin,
      dstPin,
      points: [start, ...(edgeData?.points ?? []), end],
      busWidth: bw,
      bits: edgeData?.bits ?? [],
      netKey,
      netName,
      label: bw > 1 ? `${netName}[${bw - 1}:0]` : netName,
      labelPos,
    });
  }

  const graphMeta = g.graph();
  return {
    nodes,
    edges,
    width: Math.max(460, (graphMeta?.width ?? 640) + 60),
    height: Math.max(320, (graphMeta?.height ?? 420) + 60),
  };
}

function resolveActivity(
  netActivity:
    | WaveformToggleSummary
    | Record<string, SignalToggleActivity>
    | null
    | undefined,
  netName: string
): SignalToggleActivity | null {
  if (!netActivity) return null;
  const byName: Record<string, SignalToggleActivity> =
    "bySignalName" in netActivity && netActivity.bySignalName
      ? (netActivity.bySignalName as Record<string, SignalToggleActivity>)
      : (netActivity as Record<string, SignalToggleActivity>);

  if (byName[netName]) return byName[netName];
  const base = netName.replace(/\[.*\]$/, "");
  if (byName[base]) return byName[base];
  const lower = base.toLowerCase();
  for (const [k, v] of Object.entries(byName)) {
    const kb = k.replace(/\[.*\]$/, "").toLowerCase();
    if (kb === lower) return v;
  }
  return null;
}

const MINIMAP_W = 168;
const MINIMAP_H = 112;

export function RtlSchematicView({
  graph,
  busy,
  onRefresh,
  netActivity,
}: RtlSchematicViewProps) {
  const theme = useResolvedTheme();
  const palette = theme === "light" ? LIGHT_PALETTE : DARK_PALETTE;

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 800, height: 500 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const minimapDragging = useRef(false);

  const [showLabels, setShowLabels] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(Boolean(netActivity));
  const [showMinimap, setShowMinimap] = useState(true);
  const [selectedNetBits, setSelectedNetBits] = useState<Set<number> | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const layout = useMemo(() => (graph ? buildLayout(graph) : null), [graph]);
  const hasActivity = Boolean(netActivity);

  useEffect(() => {
    if (hasActivity) setShowHeatmap(true);
  }, [hasActivity]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewport({ width: Math.max(100, rect.width), height: Math.max(100, rect.height) });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const fitToView = useCallback(() => {
    if (!layout || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const scaleX = (rect.width - 40) / layout.width;
    const scaleY = (rect.height - 40) / layout.height;
    const nextZoom = Math.min(1.4, Math.max(0.2, Math.min(scaleX, scaleY)));
    setZoom(nextZoom);
    setPan({
      x: Math.max(16, (rect.width - layout.width * nextZoom) / 2),
      y: Math.max(16, (rect.height - layout.height * nextZoom) / 2),
    });
  }, [layout]);

  useEffect(() => {
    fitToView();
    setSelectedNetBits(null);
    setSelectedLabel(null);
  }, [layout, fitToView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedNetBits(null);
        setSelectedLabel(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((prevZoom) => {
      const nextZoom = Math.min(3.5, Math.max(0.18, prevZoom * factor));
      if (rect) {
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        setPan((prevPan) => ({
          x: mx - ((mx - prevPan.x) / prevZoom) * nextZoom,
          y: my - ((my - prevPan.y) / prevZoom) * nextZoom,
        }));
      }
      return nextZoom;
    });
  };

  // Active highlight set: clicked selection takes priority, else hovered edge
  const activeBits = useMemo(() => {
    if (selectedNetBits && selectedNetBits.size > 0) return selectedNetBits;
    if (hoveredEdgeId && layout) {
      const edge = layout.edges.find((e) => e.id === hoveredEdgeId);
      if (edge) return new Set(edge.bits);
    }
    return null;
  }, [selectedNetBits, hoveredEdgeId, layout]);

  const { highlightedEdges, highlightedNodes } = useMemo(() => {
    const hEdges = new Set<string>();
    const hNodes = new Set<string>();
    if (!layout || !activeBits) return { highlightedEdges: hEdges, highlightedNodes: hNodes };

    for (const edge of layout.edges) {
      if (edge.bits.some((b) => activeBits.has(b))) {
        hEdges.add(edge.id);
        hNodes.add(edge.srcId);
        hNodes.add(edge.dstId);
      }
    }
    return { highlightedEdges: hEdges, highlightedNodes: hNodes };
  }, [layout, activeBits]);

  const selectEdge = (edge: LayoutEdge, e: React.MouseEvent) => {
    e.stopPropagation();
    const isSame = selectedLabel === edge.label;
    if (isSame) {
      setSelectedNetBits(null);
      setSelectedLabel(null);
    } else {
      setSelectedNetBits(new Set(edge.bits));
      setSelectedLabel(edge.label);
    }
  };

  const selectNode = (node: LayoutNode, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!layout) return;
    if (node.kind.startsWith("port") && node.portBits.length > 0) {
      const lbl = `Port: ${node.label}`;
      if (selectedLabel === lbl) {
        setSelectedNetBits(null);
        setSelectedLabel(null);
      } else {
        setSelectedNetBits(new Set(node.portBits));
        setSelectedLabel(lbl);
      }
      return;
    }
    const bits = new Set<number>();
    for (const edge of layout.edges) {
      if (edge.srcId === node.id || edge.dstId === node.id) {
        for (const b of edge.bits) bits.add(b);
      }
    }
    if (bits.size > 0) {
      const lbl = `Cell: ${node.label} (${node.sublabel})`;
      if (selectedLabel === lbl) {
        setSelectedNetBits(null);
        setSelectedLabel(null);
      } else {
        setSelectedNetBits(bits);
        setSelectedLabel(lbl);
      }
    }
  };

  // Minimap coordinate mapping
  const minimapScale = layout
    ? Math.min((MINIMAP_W - 12) / layout.width, (MINIMAP_H - 12) / layout.height)
    : 1;
  const minimapOffsetX = layout ? (MINIMAP_W - layout.width * minimapScale) / 2 : 0;
  const minimapOffsetY = layout ? (MINIMAP_H - layout.height * minimapScale) / 2 : 0;

  const panFromMinimapEvent = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!layout) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - minimapOffsetX) / minimapScale;
    const worldY = (my - minimapOffsetY) / minimapScale;
    setPan({
      x: viewport.width / 2 - worldX * zoom,
      y: viewport.height / 2 - worldY * zoom,
    });
  };

  return (
    <div
      className="flex h-full flex-col"
      style={{ backgroundColor: palette.canvasBg, color: palette.text }}
    >
      {/* Schematic Toolbar */}
      <div
        className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1 select-none"
        style={{
          backgroundColor: palette.toolbarBg,
          borderColor: palette.toolbarBorder,
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5 text-[11px]">
          <span className="font-semibold" style={{ color: palette.text }}>
            {graph ? `Elaborated Design: ${graph.module_name}` : "RTL Schematic"}
          </span>
          {graph && (
            <span className="font-mono" style={{ color: palette.muted }}>
              {graph.ports.length} ports · {graph.cells.length} cells ·{" "}
              {graph.nets.length} nets
            </span>
          )}
          {selectedLabel && (
            <button
              type="button"
              onClick={() => {
                setSelectedNetBits(null);
                setSelectedLabel(null);
              }}
              className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                borderColor: palette.wireHighlight,
                color: palette.wireHighlight,
                backgroundColor:
                  theme === "light"
                    ? "rgba(2,132,199,0.08)"
                    : "rgba(34,211,238,0.1)",
              }}
              title="Click or press Esc to clear net highlight"
            >
              <span>{selectedLabel}</span>
              <X className="h-2.5 w-2.5" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            title="Toggle Net Labels"
            className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors"
            style={{
              borderColor: showLabels ? palette.busWire : palette.panelBorder,
              color: showLabels ? palette.busWire : palette.muted,
              backgroundColor: showLabels
                ? theme === "light"
                  ? "rgba(2,132,199,0.1)"
                  : "rgba(56,189,248,0.12)"
                : "transparent",
            }}
          >
            <Tag className="h-3 w-3" />
            Labels
          </button>
          <button
            type="button"
            disabled={!hasActivity}
            onClick={() => setShowHeatmap((v) => !v)}
            title={
              hasActivity
                ? "Toggle Power / Switching Activity Heatmap Tint"
                : "Run Sim / ILA capture with activity data to enable heatmap tint"
            }
            className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-45"
            style={{
              borderColor:
                showHeatmap && hasActivity ? "#f59e0b" : palette.panelBorder,
              color: showHeatmap && hasActivity ? "#f59e0b" : palette.muted,
              backgroundColor:
                showHeatmap && hasActivity
                  ? "rgba(245,158,11,0.14)"
                  : "transparent",
            }}
          >
            <Flame className="h-3 w-3" />
            Heat
          </button>
          <button
            type="button"
            onClick={() => setShowMinimap((v) => !v)}
            title="Toggle Minimap"
            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors"
            style={{
              borderColor: showMinimap ? palette.busWire : palette.panelBorder,
              color: showMinimap ? palette.busWire : palette.muted,
            }}
          >
            <MapIcon className="h-3 w-3" />
          </button>
          <div
            className="mx-0.5 h-4 w-px"
            style={{ backgroundColor: palette.toolbarBorder }}
          />
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, z * 1.18))}
            title="Zoom In"
            className="rounded border p-1 transition-colors"
            style={{
              borderColor: palette.panelBorder,
              color: palette.text,
              backgroundColor: palette.panelBg,
            }}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <span
            className="w-10 text-center font-mono text-[10px]"
            style={{ color: palette.muted }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.18, z * 0.85))}
            title="Zoom Out"
            className="rounded border p-1 transition-colors"
            style={{
              borderColor: palette.panelBorder,
              color: palette.text,
              backgroundColor: palette.panelBg,
            }}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            title="Zoom to Fit"
            className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition-colors"
            style={{
              borderColor: palette.panelBorder,
              color: palette.text,
              backgroundColor: palette.panelBg,
            }}
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            className="inline-flex items-center gap-1 rounded border border-[#0284c7] bg-[#0284c7] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#0369a1] disabled:opacity-50"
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
        onClick={() => {
          if (selectedLabel) {
            setSelectedNetBits(null);
            setSelectedLabel(null);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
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
        className="relative min-h-0 flex-1 cursor-grab overflow-hidden active:cursor-grabbing"
        style={{
          backgroundColor: palette.canvasBg,
          backgroundImage: `linear-gradient(to right, ${palette.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${palette.gridLine} 1px, transparent 1px)`,
          backgroundSize: "20px 20px",
        }}
      >
        {!layout ? (
          <div
            className="flex h-full flex-col items-center justify-center gap-2 text-xs"
            style={{ color: palette.muted }}
          >
            <p>
              Click <strong style={{ color: palette.text }}>Elaborate</strong> or
              select{" "}
              <strong style={{ color: palette.text }}>
                Open Elaborated Design
              </strong>{" "}
              in the Flow Navigator to generate the RTL schematic.
            </p>
          </div>
        ) : (
          <svg className="h-full w-full">
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Orthogonal Manhattan Wires */}
              {layout.edges.map((edge, idx) => {
                const src = layout.nodes.find((n) => n.id === edge.srcId);
                const dst = layout.nodes.find((n) => n.id === edge.dstId);
                if (!src || !dst) return null;

                const start = getPinAnchor(src, edge.srcPin, true);
                const end = getPinAnchor(dst, edge.dstPin, false);
                const { d, labelPos } = buildManhattanPath(
                  start,
                  end,
                  edge.points.slice(1, -1),
                  ((idx % 7) - 3) * 7
                );

                const isBus = edge.busWidth > 1;
                const isHighlighted = highlightedEdges.has(edge.id);
                const isDimmed = Boolean(activeBits) && !isHighlighted;
                const act =
                  showHeatmap && hasActivity
                    ? resolveActivity(netActivity, edge.netName)
                    : null;
                const heatStyle = act ? getHeatTierStyle(act.tier) : null;

                const stroke = isHighlighted
                  ? palette.wireHighlight
                  : heatStyle
                    ? heatStyle.color
                    : isBus
                      ? palette.busWire
                      : palette.wire;
                const strokeWidth = isHighlighted
                  ? isBus
                    ? 3.2
                    : 2.4
                  : heatStyle
                    ? isBus
                      ? 2.6
                      : 1.5 + act!.normalized * 1.4
                    : isBus
                      ? 2.2
                      : 1.3;

                const shouldShowLabel =
                  isHighlighted || (showLabels && (isBus || layout.edges.length <= 45));

                return (
                  <g
                    key={edge.id}
                    opacity={isDimmed ? 0.16 : 1}
                    style={{ transition: "opacity 120ms ease" }}
                  >
                    {/* Invisible fat hit target for crisp hover/click */}
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredEdgeId(edge.id)}
                      onMouseLeave={() => setHoveredEdgeId(null)}
                      onClick={(e) => selectEdge(edge, e)}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeLinejoin="miter"
                      className="pointer-events-none"
                    />
                    {/* Bus slash tick */}
                    {isBus && (
                      <line
                        x1={labelPos.x - 3}
                        y1={labelPos.y + 8}
                        x2={labelPos.x + 3}
                        y2={labelPos.y + 2}
                        stroke={stroke}
                        strokeWidth={1.3}
                        className="pointer-events-none"
                      />
                    )}
                    {shouldShowLabel && edge.label && (
                      <g className="pointer-events-none">
                        <rect
                          x={labelPos.x - (edge.label.length * 3.1 + 4)}
                          y={labelPos.y - 8}
                          width={edge.label.length * 6.2 + 8}
                          height={12}
                          rx={2}
                          fill={palette.labelBg}
                          stroke={isHighlighted ? palette.wireHighlight : palette.labelBorder}
                          strokeWidth={0.7}
                        />
                        <text
                          x={labelPos.x}
                          y={labelPos.y + 1}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontFamily="Consolas, monospace"
                          fill={isHighlighted ? palette.wireHighlight : heatStyle ? heatStyle.color : palette.labelText}
                        >
                          {edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {layout.nodes.map((node) => {
                const style = palette.nodes[node.kind];
                const isPort = node.kind.startsWith("port");
                const isHighlighted = highlightedNodes.has(node.id);
                const isDimmed = Boolean(activeBits) && !isHighlighted;
                const nodeAct =
                  showHeatmap && hasActivity && isPort && node.portName
                    ? resolveActivity(netActivity, node.portName)
                    : null;
                const heatTint = nodeAct ? getHeatTierStyle(nodeAct.tier) : null;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={isDimmed ? 0.3 : 1}
                    className="cursor-pointer"
                    style={{ transition: "opacity 120ms ease" }}
                    onClick={(e) => selectNode(node, e)}
                  >
                    {isPort ? (
                      <>
                        {/* Directional Port Badge Shape */}
                        <rect
                          width={node.width}
                          height={node.height}
                          rx={4}
                          fill={style.fill}
                          stroke={
                            isHighlighted
                              ? palette.wireHighlight
                              : heatTint
                                ? heatTint.color
                                : style.stroke
                          }
                          strokeWidth={isHighlighted ? 2.2 : 1.4}
                        />
                        {/* Direction chevron pill */}
                        <rect
                          x={4}
                          y={6}
                          width={node.sublabel === "OUT" ? 30 : node.sublabel === "IO" ? 22 : 22}
                          height={20}
                          rx={3}
                          fill={style.badge}
                        />
                        <text
                          x={node.sublabel === "OUT" ? 19 : 15}
                          y={19.5}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontWeight={700}
                          fontFamily="Consolas, monospace"
                          fill={style.badgeText}
                        >
                          {node.sublabel}
                        </text>
                        <text
                          x={node.sublabel === "OUT" ? 41 : 33}
                          y={19.5}
                          fontSize={10.5}
                          fontWeight={600}
                          fontFamily="Consolas, monospace"
                          fill={palette.text}
                        >
                          {node.label}
                        </text>
                        {/* Port anchor dot */}
                        {node.kind !== "port-out" && (
                          <circle
                            cx={node.width}
                            cy={node.height / 2}
                            r={2.8}
                            fill={style.stroke}
                          />
                        )}
                        {node.kind !== "port-in" && (
                          <circle
                            cx={0}
                            cy={node.height / 2}
                            r={2.8}
                            fill={style.stroke}
                          />
                        )}
                      </>
                    ) : (
                      <>
                        {/* Cell body */}
                        <rect
                          width={node.width}
                          height={node.height}
                          rx={3}
                          fill={style.fill}
                          stroke={isHighlighted ? palette.wireHighlight : style.stroke}
                          strokeWidth={isHighlighted ? 2.2 : 1.3}
                        />
                        {/* Cell header band */}
                        <rect
                          width={node.width}
                          height={cellHeaderHeight(node.kind)}
                          rx={3}
                          fill={style.headerFill}
                        />
                        <rect
                          y={cellHeaderHeight(node.kind) - 3}
                          width={node.width}
                          height={3}
                          fill={style.headerFill}
                        />
                        <line
                          x1={0}
                          y1={cellHeaderHeight(node.kind)}
                          x2={node.width}
                          y2={cellHeaderHeight(node.kind)}
                          stroke={style.stroke}
                          strokeWidth={0.8}
                          strokeOpacity={0.6}
                        />
                        <text
                          x={node.width / 2}
                          y={13}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight={700}
                          fontFamily="Segoe UI, sans-serif"
                          fill={palette.text}
                        >
                          {node.label}
                        </text>
                        <text
                          x={node.width / 2}
                          y={24}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontFamily="Consolas, monospace"
                          fill={palette.muted}
                        >
                          {node.sublabel}
                        </text>

                        {/* Input pins + dots */}
                        {node.inputs.slice(0, 12).map((pin, idx) => {
                          const py = cellHeaderHeight(node.kind) + 10 + idx * 14;
                          return (
                            <g key={`in-${pin}`}>
                              <circle cx={0} cy={py} r={2.3} fill={palette.pinDot} />
                              <text
                                x={7}
                                y={py + 3}
                                fontSize={8.5}
                                fontFamily="Consolas, monospace"
                                fill={palette.text}
                              >
                                {pin}
                              </text>
                            </g>
                          );
                        })}

                        {/* Output pins + dots */}
                        {node.outputs.slice(0, 12).map((pin, idx) => {
                          const py = cellHeaderHeight(node.kind) + 10 + idx * 14;
                          return (
                            <g key={`out-${pin}`}>
                              <circle
                                cx={node.width}
                                cy={py}
                                r={2.3}
                                fill={style.stroke}
                              />
                              <text
                                x={node.width - 7}
                                y={py + 3}
                                textAnchor="end"
                                fontSize={8.5}
                                fontFamily="Consolas, monospace"
                                fill={palette.text}
                              >
                                {pin}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Bottom-left Cell Type Legend */}
        {layout && (
          <div
            className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-[10px] font-mono backdrop-blur-xs"
            style={{
              backgroundColor: palette.panelBg,
              borderColor: palette.panelBorder,
              color: palette.muted,
            }}
          >
            {(
              [
                ["register", "FF/Reg"],
                ["arith", "ALU/Arith"],
                ["mux", "MUX"],
                ["comb", "LUT/Gate"],
                ["memory", "MEM"],
              ] as Array<[NodeKind, string]>
            ).map(([kind, label]) => (
              <span key={kind} className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-xs border"
                  style={{
                    backgroundColor: palette.nodes[kind].headerFill,
                    borderColor: palette.nodes[kind].stroke,
                  }}
                />
                {label}
              </span>
            ))}
          </div>
        )}

        {/* Bottom-right Interactive Minimap */}
        {layout && showMinimap && (
          <div
            className="absolute right-2.5 bottom-2.5 overflow-hidden rounded border shadow-lg"
            style={{
              backgroundColor: palette.minimapBg,
              borderColor: palette.minimapBorder,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <svg
              width={MINIMAP_W}
              height={MINIMAP_H}
              className="block cursor-crosshair"
              onPointerDown={(e) => {
                e.stopPropagation();
                minimapDragging.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                panFromMinimapEvent(e);
              }}
              onPointerMove={(e) => {
                if (!minimapDragging.current) return;
                e.stopPropagation();
                panFromMinimapEvent(e);
              }}
              onPointerUp={(e) => {
                minimapDragging.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
            >
              <g transform={`translate(${minimapOffsetX}, ${minimapOffsetY}) scale(${minimapScale})`}>
                {layout.nodes.map((node) => (
                  <rect
                    key={`mm-${node.id}`}
                    x={node.x}
                    y={node.y}
                    width={node.width}
                    height={node.height}
                    rx={2}
                    fill={
                      highlightedNodes.has(node.id)
                        ? palette.wireHighlight
                        : palette.nodes[node.kind].stroke
                    }
                    opacity={
                      activeBits && !highlightedNodes.has(node.id) ? 0.25 : 0.8
                    }
                  />
                ))}
                {/* Viewport indicator rectangle */}
                <rect
                  x={-pan.x / zoom}
                  y={-pan.y / zoom}
                  width={viewport.width / zoom}
                  height={viewport.height / zoom}
                  fill={palette.viewportFill}
                  stroke={palette.viewportStroke}
                  strokeWidth={Math.max(1 / minimapScale, 2)}
                />
              </g>
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
