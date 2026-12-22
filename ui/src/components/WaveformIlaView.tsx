import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  ChevronRight,
  Crosshair,
  Download,
  Flame,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings2,
  Sliders,
  Square,
  Trash2,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  MAX_ILA_SAMPLES,
  type AnalyzerMode,
  type DeviceTelemetryFrame,
  type EspModelId,
  type ForceSpec,
  type IlaCaptureMode,
  type IlaConfig,
  type IlaStatus,
  type IlaTriggerCondition,
  type ResolvedBinding,
  type SignalForce,
  type SimulationConfig,
  type StaReport,
  type TargetMode,
  type WaveRadix,
  type WaveSignal,
  type WaveformData,
} from "../types";
import { VivadoContextMenu, type ContextMenuItem } from "./VivadoContextMenu";
import { ForceModal, type ForceTab } from "./ForceModal";
import { ResizeSplitter, usePersistedSize } from "./ResizeSplitter";
import type { ProbeDirection, ProbeOption } from "../utils/hdlProbes";
import {
  computeWaveformToggleActivity,
  formatActivityBadge,
  formatActivityTooltip,
  getHeatTierStyle,
  getToggleActivityBarStyle,
} from "../utils/toggleActivity";

export type { ProbeOption };

type DisplayRadix = WaveRadix | "Ascii";
type WaveStyle = "digital" | "analog_step" | "analog_linear";
type TraceColor = "#22C55E" | "#06B6D4" | "#F59E0B" | "#EC4899";

const TRACE_COLORS: Array<{ value: TraceColor; label: string }> = [
  { value: "#22C55E", label: "Classic Green (#22C55E)" },
  { value: "#06B6D4", label: "Cyan (#06B6D4)" },
  { value: "#F59E0B", label: "Amber (#F59E0B)" },
  { value: "#EC4899", label: "Magenta (#EC4899)" },
];

interface WaveformIlaViewProps {
  waveform: WaveformData | null;
  waveformSource: "sim" | "ila" | "stimulus" | null;
  ilaStatus: IlaStatus;
  ilaProgress?: number | null;
  ilaTriggerIdx?: number | null;
  isHlaRunning?: boolean;
  hlaStopped?: boolean;
  hlaTriggerMarkers?: number[];
  onStopIla?: () => void;
  onClearHla?: () => void;
  connected: boolean;
  esp32Detected: boolean;
  drcBindings?: ResolvedBinding[];
  telemetry: DeviceTelemetryFrame | null;
  virtualInputsMask: number;
  targetMode: TargetMode;
  espModel: EspModelId;
  simConfig: SimulationConfig;
  availableProbes?: ProbeOption[];
  onChangeSimConfig: (next: SimulationConfig) => void;
  onArmIla: (config: IlaConfig) => void;
  onRunImmediateIla: (config: IlaConfig) => void;
  onSimulateForces: (config: SimulationConfig) => void;
  onResetWaveform: () => void;
  onForceVlaInputs: (mask: number) => void;
  onRunSim: () => void;
  simBusy: boolean;
  staReport?: StaReport | null;
  projectDir?: string | null;
  onLog?: (msg: string) => void;
}

type BottomTab = "split" | "trigger" | "settings" | "status" | "forces";
type TriggerOp = "RisingEdge" | "FallingEdge" | "AnyEdge" | "Equals" | "NotEquals" | "GreaterOrEqual" | "LessOrEqual";

const TIMESCALES = ["1fs", "10fs", "100fs", "1ps", "10ps", "100ps", "1ns", "10ns", "100ns", "1us", "1ms"];
const SAMPLE_DEPTHS = [64, 128, 256, 512, 1024];

const DEFAULT_PROBES: ProbeOption[] = [
  { name: "sysclk", width: 1 },
  { name: "sw[0]", width: 1 },
  { name: "sw[1]", width: 1 },
  { name: "btn[0]", width: 1 },
  { name: "btn[1]", width: 1 },
  { name: "ld[0]", width: 1 },
  { name: "ld[1]", width: 1 },
  { name: "ld[2]", width: 1 },
  { name: "ld[3]", width: 1 },
  { name: "cnt[7:0]", width: 8 },
];

function parseNumericVal(raw: string): number {
  const s = raw.trim();
  if (!s) return 0;
  if (/^[01xzXZ_]+$/.test(s)) {
    const clean = s.replace(/[xzXZ]/g, "0").replace(/_/g, "");
    return Number.parseInt(clean || "0", 2);
  }
  const n = Number.parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n;
}

function formatSignalValue(raw: string, width: number, radix: DisplayRadix): string {
  if (!raw) return width > 1 ? `${width}'b0` : "0";
  if (raw.includes("x") || raw.includes("X") || raw.includes("z") || raw.includes("Z")) {
    return raw;
  }
  const num = parseNumericVal(raw);
  if (radix === "Ascii") {
    const ch = num & 0xff;
    return ch >= 32 && ch <= 126 ? `'${String.fromCharCode(ch)}'` : `\\x${ch.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  if (radix === "Bin") {
    return width === 1 ? (num ? "1" : "0") : `${width}'b${(num >>> 0).toString(2).padStart(width, "0")}`;
  }
  if (radix === "Hex") {
    const hexDigits = Math.max(1, Math.ceil(width / 4));
    return `0x${(num >>> 0).toString(16).toUpperCase().padStart(hexDigits, "0")}`;
  }
  if (radix === "Unsigned") {
    return `${num >>> 0}`;
  }
  // Dec (signed if MSB set for width > 1)
  if (width > 1 && width <= 31 && (num & (1 << (width - 1))) !== 0) {
    const signed = num - (1 << width);
    return `${signed}`;
  }
  return `${num}`;
}

function valueAtTime(sig: WaveSignal, time: number): string {
  let val = sig.transitions.length > 0 ? sig.transitions[0][1] : "0";
  for (const [t, v] of sig.transitions) {
    if (t <= time) val = v;
    else break;
  }
  return val;
}

function formatForceBadge(spec: ForceSpec): string {
  switch (spec.type) {
    case "Clock":
      return `CLK ${spec.period}`;
    case "Constant":
      return `CONST ${spec.value}`;
    case "Pulse":
      return `PULSE @${spec.start_time}`;
    case "Pattern":
      return `PAT (${spec.values.length})`;
  }
}

function formatForceSummary(spec: ForceSpec, timescale: string): string {
  switch (spec.type) {
    case "Constant":
      return `Value=${spec.value} (${spec.radix})${spec.start_time !== null ? `, start=${spec.start_time}${timescale}` : ""}${spec.duration !== null ? `, dur=${spec.duration}${timescale}` : ""}`;
    case "Clock":
      return `Period=${spec.period}${timescale}, Duty=${spec.duty_pct}%, Init=${spec.initial_level}, Phase=${spec.phase_delay}${timescale}`;
    case "Pulse":
      return `Init=${spec.initial_level} -> ${spec.pulse_level} at ${spec.start_time}${timescale} for ${spec.width}${timescale}`;
    case "Pattern":
      return `[${spec.values.join(", ")}] step=${spec.step_period}${timescale}${spec.repeat ? " (repeat)" : ""}`;
  }
}

function inferBusWidth(name: string, fallback: number): number {
  const m = name.match(/\[(\d+):(\d+)\]\s*$/);
  if (m) {
    const hi = Number.parseInt(m[1], 10);
    const lo = Number.parseInt(m[2], 10);
    if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
      return Math.max(fallback, Math.abs(hi - lo) + 1);
    }
  }
  return Math.max(1, fallback);
}

export function WaveformIlaView({
  waveform,
  waveformSource,
  ilaStatus,
  ilaProgress = null,
  ilaTriggerIdx = null,
  isHlaRunning = false,
  hlaStopped = false,
  hlaTriggerMarkers = [],
  onStopIla,
  onClearHla,
  connected,
  esp32Detected,
  drcBindings,
  telemetry,
  virtualInputsMask,
  targetMode,
  espModel,
  simConfig,
  availableProbes,
  onChangeSimConfig,
  onArmIla,
  onRunImmediateIla,
  onSimulateForces,
  onResetWaveform,
  onForceVlaInputs,
  onRunSim,
  simBusy,
  staReport = null,
  projectDir = null,
  onLog,
}: WaveformIlaViewProps) {
  const probeCatalog = useMemo(() => {
    const map = new Map<string, { width: number; direction: ProbeDirection }>();
    const seed = availableProbes && availableProbes.length > 0 ? availableProbes : DEFAULT_PROBES;
    for (const p of seed) {
      const w = inferBusWidth(p.name, p.width);
      const prev = map.get(p.name);
      map.set(p.name, {
        width: prev ? Math.max(prev.width, w) : w,
        direction: p.direction ?? prev?.direction ?? "INTERNAL",
      });
    }
    for (const s of waveform?.signals ?? []) {
      const w = inferBusWidth(s.name, s.width);
      const prev = map.get(s.name);
      if (!prev) {
        map.set(s.name, { width: w, direction: "INTERNAL" });
      } else if (w > prev.width) {
        map.set(s.name, { ...prev, width: w });
      }
    }
    for (const f of simConfig.forces) {
      const w = inferBusWidth(f.signal, f.width);
      if (!map.has(f.signal)) {
        map.set(f.signal, { width: w, direction: "INTERNAL" });
      }
    }
    return Array.from(map.entries()).map(([name, meta]) => ({
      name,
      width: meta.width,
      direction: meta.direction,
    }));
  }, [availableProbes, waveform, simConfig.forces]);

  const [selectedProbes, setSelectedProbes] = useState<string[]>([]);
  const [probePickerOpen, setProbePickerOpen] = useState(false);
  const [probeSearch, setProbeSearch] = useState("");
  const [probeDirFilter, setProbeDirFilter] = useState<"ALL" | ProbeDirection>("ALL");
  const [customProbeName, setCustomProbeName] = useState("");
  const [customProbes, setCustomProbes] = useState<ProbeOption[]>([]);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [timingMode, setTimingMode] = useState(false);

  useEffect(() => {
    if (!isFullScreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullScreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullScreen]);

  // Per-signal display overrides (radix, waveform style, trace color, HIL input source)
  const [radixMap, setRadixMap] = useState<Record<string, DisplayRadix>>({});
  const [styleMap, setStyleMap] = useState<Record<string, WaveStyle>>({});
  const [colorMap, setColorMap] = useState<Record<string, TraceColor>>({});
  const [hilSourceOverride, setHilSourceOverride] = useState<Record<string, "virtual" | "physical">>({});

  // Resizable ILA pane dimensions (persisted in localStorage)
  const [signalTableWidth, setSignalTableWidth] = usePersistedSize("ila_sig_w", 510, 280, 820);
  const [bottomDeckHeight, setBottomDeckHeight] = usePersistedSize("ila_deck_h", 235, 130, 480);
  const [trigPaneWidth, setTrigPaneWidth] = usePersistedSize("ila_trig_w", 360, 200, 650);
  const [settingsPaneWidth, setSettingsPaneWidth] = usePersistedSize("ila_set_w", 340, 200, 600);
  const [collapsedPanes, setCollapsedPanes] = useState<Record<"trigger" | "settings" | "status", boolean>>({
    trigger: false,
    settings: false,
    status: false,
  });

  // Trigger setup state
  const [triggerProbe, setTriggerProbe] = useState("ld[0]");
  const [triggerOp, setTriggerOp] = useState<TriggerOp>("RisingEdge");
  const [triggerRadix, setTriggerRadix] = useState<WaveRadix>("Hex");
  const [triggerValue, setTriggerValue] = useState("1");

  // ILA settings state (strict 1..1024 sample ceiling)
  const [captureMode, setCaptureMode] = useState<IlaCaptureMode>("Basic");
  const [sampleDepth, setSampleDepth] = useState(256);
  const [triggerPosPct, setTriggerPosPct] = useState(25);
  const [manualAnalyzerMode, setManualAnalyzerMode] = useState<AnalyzerMode | null>(null);

  const hlaAvailable = esp32Detected || connected;
  const analyzerMode: AnalyzerMode =
    manualAnalyzerMode === "HLA" && !hlaAvailable
      ? "VLA"
      : manualAnalyzerMode ?? (hlaAvailable ? "HLA" : "VLA");

  // Bottom tab (defaults to 3-pane split overview)
  const [bottomTab, setBottomTab] = useState<BottomTab>("split");

  // Zoom & cursor
  const [zoom, setZoom] = useState(1);
  const [cursorTime, setCursorTime] = useState<number>(0);
  const [heatmapEnabled, setHeatmapEnabled] = useState(true);

  const toggleActivity = useMemo(
    () => computeWaveformToggleActivity(waveform),
    [waveform]
  );

  // Context menu & Force modal
  const [ctxMenu, setCtxMenu] = useState<
    | { kind: "signal"; x: number; y: number; signal: string; width: number }
    | { kind: "canvas"; x: number; y: number; signal: string; width: number; clickedTime: number; clickedVal: number }
    | null
  >(null);
  const [forceModal, setForceModal] = useState<{ open: boolean; signal: string; width: number; tab: ForceTab }>({
    open: false,
    signal: "sysclk",
    width: 1,
    tab: "constant",
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!waveform) return;
    const containerW = scrollContainerRef.current?.clientWidth ?? 680;
    const availW = Math.max(320, containerW - 48);
    // Fit active pulse window (or up to 250ns / captured span) cleanly
    let lastActive = 0;
    for (const s of waveform.signals) {
      for (const [t] of s.transitions) {
        if (t > lastActive) lastActive = t;
      }
    }
    const fitSpan = Math.max(
      20,
      lastActive > 0 ? Math.min(waveform.end_time, Math.max(250, Math.ceil(lastActive * 1.15))) : Math.min(waveform.end_time, 250)
    );
    const fitZoom = Math.min(4, Math.max(0.2, availW / (fitSpan * 3.2)));
    setZoom(Number(fitZoom.toFixed(2)));
  }, [waveform]);

  const clampedDepth = Math.min(MAX_ILA_SAMPLES, Math.max(1, sampleDepth));
  const preTriggerSamples = Math.max(
    0,
    Math.min(clampedDepth - 1, Math.round((clampedDepth * triggerPosPct) / 100))
  );
  const postTriggerSamples = Math.max(1, clampedDepth - preTriggerSamples);

  const buildIlaConfig = (overrideMode?: IlaCaptureMode): IlaConfig => {
    const val = parseNumericVal(triggerValue);
    let condition: IlaTriggerCondition = "RisingEdge";
    if (triggerOp === "RisingEdge") condition = "RisingEdge";
    else if (triggerOp === "FallingEdge") condition = "FallingEdge";
    else if (triggerOp === "AnyEdge") condition = "AnyEdge";
    else if (triggerOp === "Equals") condition = { Equals: val };
    else if (triggerOp === "NotEquals") condition = { NotEquals: val };
    else if (triggerOp === "GreaterOrEqual") condition = { GreaterOrEqual: val };
    else if (triggerOp === "LessOrEqual") condition = { LessOrEqual: val };

    return {
      probe_signals: selectedProbes.length > 0 ? selectedProbes : probeCatalog.map((p) => p.name),
      trigger_signal: triggerProbe,
      condition,
      sample_depth: clampedDepth,
      pre_trigger_samples: preTriggerSamples,
      capture_mode: overrideMode ?? captureMode,
    };
  };

  const endTime = Math.max(10, waveform?.end_time ?? simConfig.duration);
  const triggerTime =
    ilaTriggerIdx != null && waveformSource === "ila"
      ? ilaTriggerIdx
      : Math.round((endTime * triggerPosPct) / 100);
  const basePxPerUnit = 3.2 * zoom;
  const svgWidth = Math.max(540, Math.round(endTime * basePxPerUnit) + 40);
  const rowHeight = 36;
  const rulerHeight = 24;

  const visibleSignals: WaveSignal[] = useMemo(() => {
    if (!waveform || selectedProbes.length === 0) return [];
    const dedup = new Map<string, WaveSignal>();
    for (const s of waveform.signals) {
      const w = inferBusWidth(s.name, s.width);
      const existing = dedup.get(s.name);
      if (!existing || w > existing.width) {
        dedup.set(s.name, { ...s, width: w });
      }
    }
    const selectedSet = new Set(selectedProbes);
    return Array.from(dedup.values()).filter((s) => selectedSet.has(s.name));
  }, [waveform, selectedProbes]);

  const forceBySignal = useMemo(() => {
    const map = new Map<string, SignalForce>();
    for (const f of simConfig.forces) map.set(f.signal, f);
    return map;
  }, [simConfig.forces]);

  const bindingBySignal = useMemo(() => {
    const map = new Map<string, ResolvedBinding>();
    for (const b of drcBindings ?? []) {
      map.set(b.port_name, b);
    }
    return map;
  }, [drcBindings]);

  const getSignalSourceBadge = (signalName: string): { label: string; cls: string } => {
    const force = forceBySignal.get(signalName);
    if (force) {
      return {
        label: `VIRTUAL / ${formatForceBadge(force.spec)}`,
        cls: "border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]",
      };
    }
    const binding = bindingBySignal.get(signalName);
    if (binding && binding.esp32_gpio > 0) {
      if (espModel === "frdm_mcxa156") {
        const mcxaPinMap: Record<string, string> = {
          N15: "P3_12",
          G17: "P3_13",
          L15: "P3_0",
          D19: "P1_7",
          D20: "P0_6 / P3_29",
          H16: "P3_1",
          M15: "P2_4",
          L14: "P2_5",
          G14: "P2_6",
        };
        const mcxaPin = mcxaPinMap[binding.package_pin] ?? `GPIO${binding.esp32_gpio}`;
        return {
          label: `PIN ${mcxaPin}`,
          cls: "border border-[#22C55E]/40 bg-[#22C55E]/14 text-[#86EFAC]",
        };
      }
      return {
        label: `PIN GPIO${binding.esp32_gpio}`,
        cls: "border border-[#22C55E]/40 bg-[#22C55E]/14 text-[#86EFAC]",
      };
    }
    const isKnownTopPort =
      (availableProbes ?? []).some((p) => p.name === signalName) ||
      /^(sysclk|sw|btn|ld|ja|jb)/.test(signalName);
    if (isKnownTopPort) {
      return {
        label: "VIRTUAL / FORCED",
        cls: "border border-[#0EA5E9]/40 bg-[#0EA5E9]/14 text-[#7DD3FC]",
      };
    }
    return {
      label: "INTERNAL NET",
      cls: "border border-[#334155] bg-[#18202B] text-[#94A3B8]",
    };
  };

  const upsertForce = (force: SignalForce) => {
    const next = simConfig.forces.filter((f) => f.signal !== force.signal);
    next.push(force);
    onChangeSimConfig({ ...simConfig, forces: next });
  };

  const releaseForce = (signal: string) => {
    onChangeSimConfig({
      ...simConfig,
      forces: simConfig.forces.filter((f) => f.signal !== signal),
    });
  };

  const releaseAllForces = () => {
    onChangeSimConfig({ ...simConfig, forces: [] });
  };

  const handleQuickConstantChange = (signalName: string, width: number, nextVal: string) => {
    let nextForces: SignalForce[];
    if (!nextVal) {
      nextForces = simConfig.forces.filter((f) => f.signal !== signalName);
    } else {
      const radix = width === 1 ? "Bin" : "Hex";
      const updated: SignalForce = {
        signal: signalName,
        width: Math.max(1, width),
        spec: {
          type: "Constant",
          value: nextVal,
          radix,
          start_time: null,
          duration: null,
        },
      };
      nextForces = [...simConfig.forces.filter((f) => f.signal !== signalName), updated];
    }
    const nextConfig: SimulationConfig = { ...simConfig, forces: nextForces };
    onChangeSimConfig(nextConfig);
    if (waveform === null && analyzerMode === "VLA") {
      onSimulateForces(nextConfig);
    }
  };

  const getQuickConstantOptions = (width: number): Array<{ value: string; label: string }> => {
    if (width <= 1) {
      return [
        { value: "0", label: "0" },
        { value: "1", label: "1" },
      ];
    }
    if (width <= 4) {
      return Array.from({ length: Math.min(16, 1 << width) }, (_, n) => {
        const hex = n.toString(16).toUpperCase();
        const bin = n.toString(2).padStart(width, "0");
        return { value: hex, label: `${hex} (${bin})` };
      });
    }
    const allOnes = ((1 << Math.min(16, width)) - 1).toString(16).toUpperCase();
    return [
      { value: "00", label: "0x00" },
      { value: "0F", label: "0x0F" },
      { value: "55", label: "0x55" },
      { value: "AA", label: "0xAA" },
      { value: allOnes, label: `0x${allOnes}` },
    ];
  };

  const jumpToTime = (t: number) => {
    if (!scrollContainerRef.current) return;
    const x = Math.max(0, t * basePxPerUnit - scrollContainerRef.current.clientWidth / 2);
    scrollContainerRef.current.scrollTo({ left: x, behavior: "smooth" });
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left - 8);
    const t = Math.min(endTime, Math.max(0, Math.round(x / basePxPerUnit)));
    setCursorTime(t);
  };

  const totalSamplesInWave = useMemo(() => {
    if (!waveform || waveform.signals.length === 0) return 0;
    if (waveformSource === "ila") return endTime + 1;
    return Math.max(1, Math.round(endTime / Math.max(1, simConfig.default_period)) + 1);
  }, [waveform, waveformSource, endTime, simConfig.default_period]);

  // Auto-pan to the right edge as continuous HLA samples append
  useEffect(() => {
    if (!isHlaRunning || !scrollContainerRef.current) return;
    scrollContainerRef.current.scrollLeft = scrollContainerRef.current.scrollWidth;
  }, [isHlaRunning, totalSamplesInWave]);

  const cursorSampleIdx = Math.round(cursorTime / Math.max(1, simConfig.default_period));
  const triggerSampleIdx = Math.round(triggerTime / Math.max(1, simConfig.default_period));

  const targetLabel =
    targetMode === "real_fpga"
      ? "Real FPGA (JTAG)"
      : espModel === "frdm_mcxa156"
      ? "FRDM-MCXA156 HIL"
      : espModel === "esp32-s2-devkitm-1"
      ? "ESP32-S2 HIL"
      : "ESP32-S3 HIL";

  const dataSourceLabel =
    waveformSource === "ila"
      ? "HIL ILA Stream"
      : waveformSource === "stimulus"
      ? "Forced Stimulus"
      : waveformSource === "sim"
      ? "Simulation / VCD"
      : "None";

  const statusBadgeText =
    isHlaRunning && ilaStatus === "Armed"
      ? "Armed — Continuous Capture"
      : hlaStopped
      ? `Stopped — Captured ${totalSamplesInWave} samples`
      : ilaStatus === "Armed"
      ? "Armed — Waiting for Trigger"
      : ilaStatus === "Triggered"
      ? "Triggered — Capture Complete"
      : waveform
      ? "Idle — Capture Ready"
      : "No Capture";

  const exportWaveformToPng = async () => {
    if (!waveform || visibleSignals.length === 0) return;

    const dpr = 2;
    const headerH = 44;
    const leftColW = 290;
    const rulerH = 24;
    const expRowH = 40;
    const container = scrollContainerRef.current;
    const scrollX = container?.scrollLeft ?? 0;
    const visibleCanvasPx = container && container.clientWidth > 200 ? container.clientWidth : 960;

    // Determine visible time window matching current zoom/scroll
    const viewStartTime = Math.max(0, Math.floor((scrollX - 8) / basePxPerUnit));
    const viewSpanTime = Math.max(1, visibleCanvasPx / basePxPerUnit);
    const viewEndTime = Math.min(endTime, Math.ceil(viewStartTime + viewSpanTime));
    const pxPerUnit = visibleCanvasPx / Math.max(1, viewEndTime - viewStartTime || 1);

    const totalW = leftColW + visibleCanvasPx;
    const totalH = headerH + rulerH + visibleSignals.length * expRowH + 12;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(totalW * dpr);
    canvas.height = Math.round(totalH * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(dpr, dpr);

    // Background & Header Bar
    ctx.fillStyle = "#05070A";
    ctx.fillRect(0, 0, totalW, totalH);

    ctx.fillStyle = "#F0F0F0";
    ctx.fillRect(0, 0, totalW, headerH);
    ctx.strokeStyle = "#C8CDD2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, headerH);
    ctx.lineTo(totalW, headerH);
    ctx.stroke();

    const ts = waveform.timescale ?? simConfig.timescale;
    ctx.fillStyle = "#1E1E1E";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(`OpenFPGA-ESP Waveform — ${targetLabel} (${analyzerMode})`, 12, 18);

    ctx.fillStyle = "#444444";
    ctx.font = "11px monospace";
    const metaLine = `Samples: ${totalSamplesInWave} | Source: ${dataSourceLabel} | C: ${cursorTime}${ts} | T: ${triggerTime}${ts} | ${statusBadgeText}`;
    ctx.fillText(metaLine, 12, 35);

    // Left Signal Column
    ctx.fillStyle = "#F8F9FA";
    ctx.fillRect(0, headerH, leftColW, totalH - headerH);
    ctx.fillStyle = "#E6E8EB";
    ctx.fillRect(0, headerH, leftColW, rulerH);
    ctx.strokeStyle = "#C8CDD2";
    ctx.beginPath();
    ctx.moveTo(leftColW, headerH);
    ctx.lineTo(leftColW, totalH);
    ctx.moveTo(0, headerH + rulerH);
    ctx.lineTo(leftColW, headerH + rulerH);
    ctx.stroke();

    ctx.fillStyle = "#444444";
    ctx.font = "bold 10px sans-serif";
    ctx.fillText("Name", 10, headerH + 16);
    ctx.fillText("W", 150, headerH + 16);
    ctx.fillText("Source / Pin", 180, headerH + 16);

    // Right Ruler
    ctx.fillStyle = "#0B110D";
    ctx.fillRect(leftColW, headerH, visibleCanvasPx, rulerH);
    ctx.strokeStyle = "#1E3A2A";
    ctx.beginPath();
    ctx.moveTo(leftColW, headerH + rulerH);
    ctx.lineTo(totalW, headerH + rulerH);
    ctx.stroke();

    const timeSpan = Math.max(1, viewEndTime - viewStartTime);
    const tickStep = Math.max(1, Math.ceil(timeSpan / 10));
    const toCanvasX = (t: number) => leftColW + 8 + (t - viewStartTime) * pxPerUnit;

    for (let t = viewStartTime; t <= viewEndTime; t += tickStep) {
      const gx = toCanvasX(t);
      if (gx < leftColW || gx > totalW) continue;
      ctx.strokeStyle = "#22C55E";
      ctx.beginPath();
      ctx.moveTo(gx, headerH + rulerH - 6);
      ctx.lineTo(gx, headerH + rulerH);
      ctx.stroke();

      ctx.strokeStyle = "#16221A";
      ctx.beginPath();
      ctx.moveTo(gx, headerH + rulerH);
      ctx.lineTo(gx, totalH);
      ctx.stroke();

      ctx.fillStyle = "#86EFAC";
      ctx.font = "10px monospace";
      ctx.fillText(`${t}${ts}`, gx + 3, headerH + 15);
    }

    // Clip waveform drawing area
    ctx.save();
    ctx.beginPath();
    ctx.rect(leftColW, headerH + rulerH, visibleCanvasPx, totalH - headerH - rulerH);
    ctx.clip();

    visibleSignals.forEach((sig, idx) => {
      const yTop = headerH + rulerH + idx * expRowH;
      const yHigh = yTop + 14;
      const yLow = yTop + expRowH - 6;
      const yMid = (yHigh + yLow) / 2;
      const traceColor = colorMap[sig.name] ?? "#22C55E";
      const strokeClr = traceColor === "#22C55E" ? "#00FF66" : traceColor;
      const transitions = sig.transitions.length > 0 ? sig.transitions : [[0, "0"] as [number, string]];
      const effRadix = radixMap[sig.name] ?? sig.radix;
      const traceStyle = styleMap[sig.name] ?? "digital";

      // Row divider
      ctx.strokeStyle = "#16221A";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftColW, yTop + expRowH);
      ctx.lineTo(totalW, yTop + expRowH);
      ctx.stroke();

      if (traceStyle !== "digital") {
        const maxVal = sig.width >= 16 ? 65535 : Math.max(1, (1 << sig.width) - 1);
        ctx.strokeStyle = strokeClr;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        for (let i = 0; i < transitions.length; i++) {
          const [t, val] = transitions[i];
          const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
          const num = Math.min(maxVal, Math.max(0, parseNumericVal(val)));
          const y = yLow - (num / maxVal) * (yLow - yHigh);
          const x1 = toCanvasX(t);
          const x2 = toCanvasX(nextT);
          if (i === 0) ctx.moveTo(x1, y);
          else if (traceStyle === "analog_step") {
            const prevNum = Math.min(maxVal, Math.max(0, parseNumericVal(transitions[i - 1][1])));
            const prevY = yLow - (prevNum / maxVal) * (yLow - yHigh);
            ctx.lineTo(x1, prevY);
            ctx.lineTo(x1, y);
          } else {
            ctx.lineTo(x1, y);
          }
          if (traceStyle === "analog_step") ctx.lineTo(x2, y);
        }
        ctx.stroke();
      } else if (sig.width === 1) {
        ctx.strokeStyle = strokeClr;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < transitions.length; i++) {
          const [t, val] = transitions[i];
          const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
          const x1 = toCanvasX(t);
          const x2 = toCanvasX(nextT);
          const y = val === "1" ? yHigh : yLow;
          if (i === 0) {
            ctx.moveTo(x1, y);
          } else {
            const prevY = transitions[i - 1][1] === "1" ? yHigh : yLow;
            ctx.lineTo(x1, prevY);
            ctx.lineTo(x1, y);
          }
          ctx.lineTo(x2, y);
        }
        ctx.stroke();
      } else {
        for (let i = 0; i < transitions.length; i++) {
          const [t, val] = transitions[i];
          const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
          const x1 = toCanvasX(t);
          const x2 = Math.max(x1 + 4, toCanvasX(nextT));
          ctx.fillStyle = "#0F291A";
          ctx.strokeStyle = strokeClr;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x1, yMid);
          ctx.lineTo(x1 + 4, yHigh);
          ctx.lineTo(x2 - 4, yHigh);
          ctx.lineTo(x2, yMid);
          ctx.lineTo(x2 - 4, yLow);
          ctx.lineTo(x1 + 4, yLow);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          if (x2 - x1 > 28) {
            ctx.fillStyle = "#A7F3D0";
            ctx.font = "10px monospace";
            ctx.fillText(formatSignalValue(val, sig.width, effRadix), x1 + 6, yMid + 3);
          }
        }
      }
    });

    // Trigger Marker (T) - Red dashed
    const tx = toCanvasX(triggerTime);
    if (tx >= leftColW && tx <= totalW) {
      ctx.save();
      ctx.strokeStyle = "#EF4444";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      ctx.moveTo(tx, headerH);
      ctx.lineTo(tx, totalH);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#EF4444";
      ctx.fillRect(tx - 7, headerH + 2, 14, 13);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 9px sans-serif";
      ctx.fillText("T", tx - 3, headerH + 12);
    }

    // Cursor Marker (C) - Cyan
    const cx = toCanvasX(cursorTime);
    if (cx >= leftColW && cx <= totalW) {
      ctx.strokeStyle = "#06B6D4";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, headerH);
      ctx.lineTo(cx, totalH);
      ctx.stroke();
      ctx.fillStyle = "#06B6D4";
      ctx.fillRect(cx - 7, headerH + 2, 14, 13);
      ctx.fillStyle = "#05070A";
      ctx.font = "bold 9px sans-serif";
      ctx.fillText("C", cx - 3, headerH + 12);
    }
    ctx.restore();

    // Draw Left Signal Labels & Pin Badges
    visibleSignals.forEach((sig, idx) => {
      const yTop = headerH + rulerH + idx * expRowH;
      ctx.strokeStyle = "#EAEDF0";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, yTop + expRowH);
      ctx.lineTo(leftColW, yTop + expRowH);
      ctx.stroke();

      ctx.fillStyle = "#1E1E1E";
      ctx.font = "bold 11px monospace";
      ctx.fillText(sig.name.slice(0, 18), 10, yTop + 24);

      ctx.fillStyle = "#666666";
      ctx.font = "10px monospace";
      ctx.fillText(`${sig.width}`, 152, yTop + 24);

      const badge = getSignalSourceBadge(sig.name);
      ctx.fillStyle = "#DCFCE7";
      ctx.fillRect(178, yTop + 12, 102, 16);
      ctx.fillStyle = "#15803D";
      ctx.font = "bold 9px monospace";
      ctx.fillText(badge.label.slice(0, 16), 182, yTop + 23);
    });

    const dataUrl = canvas.toDataURL("image/png");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fname = `openfpga_waveform_${stamp}.png`;

    try {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}

    try {
      const savedPath = await invoke<string>("save_waveform_png", {
        projectDir,
        filename: fname,
        pngBase64: dataUrl,
      });
      onLog?.(`[WAVE] Exported waveform PNG -> ${savedPath}`);
    } catch (e) {
      onLog?.(`[WAVE][ERR] Failed to save waveform PNG (${fname}): ${String(e)}`);
    }
  };

  const exportWaveformToVcd = async () => {
    if (!waveform) return;
    const exportSignals = visibleSignals.length > 0 ? visibleSignals : waveform.signals;
    if (exportSignals.length === 0) return;

    const vcdId = (idx: number): string => {
      let n = idx;
      let s = "";
      do {
        s = String.fromCharCode(33 + (n % 94)) + s;
        n = Math.floor(n / 94) - 1;
      } while (n >= 0);
      return s;
    };

    const formatVcdValue = (raw: string, width: number, id: string): string => {
      if (width <= 1) {
        const bit = raw === "1" || parseNumericVal(raw) !== 0 ? "1" : "0";
        return `${bit}${id}`;
      }
      const num = parseNumericVal(raw);
      const bin = (num >>> 0).toString(2).padStart(width, "0").slice(-width);
      return `b${bin} ${id}`;
    };

    const ts = analyzerMode === "HLA" ? "5ns" : waveform.timescale || "5ns";
    const lines: string[] = [
      `$date`,
      `   ${new Date().toUTCString()}`,
      `$end`,
      `$version`,
      `   OpenFPGA-ESP ${analyzerMode}`,
      `$end`,
      `$timescale ${ts} $end`,
      `$scope module top $end`,
    ];

    const ids = exportSignals.map((sig, idx) => {
      const id = vcdId(idx);
      const cleanName = sig.name.replace(/\s+/g, "_");
      lines.push(`$var wire ${sig.width} ${id} ${cleanName} $end`);
      return id;
    });

    lines.push(`$upscope $end`);
    lines.push(`$enddefinitions $end`);
    lines.push(`$dumpvars`);

    exportSignals.forEach((sig, idx) => {
      const initVal = valueAtTime(sig, 0);
      lines.push(formatVcdValue(initVal, sig.width, ids[idx]));
    });
    lines.push(`$end`);

    const timeEvents = new Map<number, Array<{ idx: number; val: string }>>();
    exportSignals.forEach((sig, idx) => {
      for (const [t, val] of sig.transitions) {
        if (t <= 0) continue;
        const arr = timeEvents.get(t);
        if (arr) arr.push({ idx, val });
        else timeEvents.set(t, [{ idx, val }]);
      }
    });

    const sortedTimes = Array.from(timeEvents.keys()).sort((a, b) => a - b);
    for (const t of sortedTimes) {
      lines.push(`#${t}`);
      for (const ev of timeEvents.get(t) ?? []) {
        lines.push(formatVcdValue(ev.val, exportSignals[ev.idx].width, ids[ev.idx]));
      }
    }

    const vcdText = lines.join("\n") + "\n";
    const fname = "openfpga_hla_capture.vcd";

    try {
      const blob = new Blob([vcdText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {}

    try {
      const savedPath = await invoke<string>("save_waveform_vcd", {
        projectDir,
        filename: fname,
        vcdText,
      });
      onLog?.(`[WAVE] Exported VCD -> ${savedPath}`);
    } catch (e) {
      onLog?.(`[WAVE][ERR] Failed to save waveform VCD (${fname}): ${String(e)}`);
    }
  };

  const openContextForSignal = (e: React.MouseEvent, signal: string, width: number) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({ kind: "signal", x: e.clientX, y: e.clientY, signal, width });
  };

  const openContextForCanvas = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, e.clientX - rect.left - 8);
    const relY = e.clientY - rect.top - rulerHeight;
    const rowIdx = Math.max(0, Math.min(visibleSignals.length - 1, Math.floor(relY / rowHeight)));
    const sig = visibleSignals[rowIdx];
    if (!sig) return;
    const clickedTime = Math.min(endTime, Math.max(0, Math.round(relX / basePxPerUnit)));
    const clickedVal = parseNumericVal(valueAtTime(sig, clickedTime));
    setCtxMenu({
      kind: "canvas",
      x: e.clientX,
      y: e.clientY,
      signal: sig.name,
      width: sig.width,
      clickedTime,
      clickedVal,
    });
  };

  const radixSubmenuFor = (signalName: string): ContextMenuItem[] => {
    const current = radixMap[signalName] ?? "Hex";
    return (
      [
        { id: "Hex", label: "Hexadecimal (HEX)" },
        { id: "Bin", label: "Binary (BIN)" },
        { id: "Unsigned", label: "Unsigned Decimal (DEC)" },
        { id: "Dec", label: "Signed Decimal (SDEC)" },
        { id: "Ascii", label: "ASCII" },
      ] as const
    ).map((r) => ({
      id: `radix-${r.id}`,
      label: r.label,
      checked: current === r.id,
      onClick: () => setRadixMap((prev) => ({ ...prev, [signalName]: r.id })),
    }));
  };

  const activeSignalForceSpec = ctxMenu ? forceBySignal.get(ctxMenu.signal)?.spec : undefined;

  const ctxItems: ContextMenuItem[] = !ctxMenu
    ? []
    : ctxMenu.kind === "signal"
    ? [
        {
          id: "force-const-sub",
          label: "Force Constant",
          children: [
            ...getQuickConstantOptions(ctxMenu.width).map((opt) => ({
              id: `fc-${opt.value}`,
              label: opt.label,
              checked:
                activeSignalForceSpec?.type === "Constant" &&
                activeSignalForceSpec.value.toUpperCase() === opt.value,
              onClick: () => handleQuickConstantChange(ctxMenu.signal, ctxMenu.width, opt.value),
            })),
            {
              id: "fc-custom",
              label: "Custom Value...",
              onClick: () =>
                setForceModal({ open: true, signal: ctxMenu.signal, width: ctxMenu.width, tab: "constant" }),
            },
          ],
        },
        {
          id: "force-clock",
          label: "Force Clock...",
          shortcut: "K",
          onClick: () =>
            setForceModal({ open: true, signal: ctxMenu.signal, width: ctxMenu.width, tab: "clock" }),
        },
        {
          id: "force-pattern",
          label: "Force Pulse / Pattern...",
          onClick: () =>
            setForceModal({ open: true, signal: ctxMenu.signal, width: ctxMenu.width, tab: "pattern" }),
        },
        {
          id: "release-force",
          label: "Release Force (Unforce)",
          disabled: !forceBySignal.has(ctxMenu.signal),
          danger: true,
          onClick: () => releaseForce(ctxMenu.signal),
        },
        {
          id: "release-all",
          label: "Release All Forces",
          disabled: simConfig.forces.length === 0,
          danger: true,
          onClick: releaseAllForces,
        },
        {
          id: "hil-source-sub",
          label: "Input Source Mode (HIL)",
          dividerBefore: true,
          children: [
            {
              id: "src-virtual",
              label: "Virtual / IDE Driven (Pinless)",
              checked: (hilSourceOverride[ctxMenu.signal] ?? (bindingBySignal.has(ctxMenu.signal) ? "physical" : "virtual")) === "virtual",
              onClick: () =>
                setHilSourceOverride((prev) => ({ ...prev, [ctxMenu.signal]: "virtual" })),
            },
            {
              id: "src-physical",
              label: bindingBySignal.get(ctxMenu.signal)
                ? `Physical GPIO (PIN GPIO${bindingBySignal.get(ctxMenu.signal)!.esp32_gpio})`
                : "Physical GPIO Pin (from .xdc)",
              disabled: !bindingBySignal.has(ctxMenu.signal),
              checked: (hilSourceOverride[ctxMenu.signal] ?? (bindingBySignal.has(ctxMenu.signal) ? "physical" : "virtual")) === "physical",
              onClick: () =>
                setHilSourceOverride((prev) => ({ ...prev, [ctxMenu.signal]: "physical" })),
            },
          ],
        },
        {
          id: "radix-sub",
          label: "Radix & Display",
          children: radixSubmenuFor(ctxMenu.signal),
        },
        {
          id: "set-trig",
          label: "Set as Trigger Probe",
          dividerBefore: true,
          onClick: () => setTriggerProbe(ctxMenu.signal),
        },
        {
          id: "copy-name",
          label: "Copy Signal Name",
          onClick: () => navigator.clipboard?.writeText(ctxMenu.signal).catch(() => {}),
        },
        {
          id: "remove-probe",
          label: "Unselect Probe from View",
          onClick: () =>
            setSelectedProbes((prev) => prev.filter((x) => x !== ctxMenu.signal)),
        },
        {
          id: "export-png-sig",
          label: "Export Waveform as PNG...",
          dividerBefore: true,
          disabled: !waveform || visibleSignals.length === 0,
          onClick: () => {
            void exportWaveformToPng();
          },
        },
        {
          id: "export-vcd-sig",
          label: "Export Waveform as VCD...",
          disabled: !waveform || waveform.signals.length === 0,
          onClick: () => {
            void exportWaveformToVcd();
          },
        },
      ]
    : [
        {
          id: "wf-style-sub",
          label: "Waveform Style",
          children: [
            {
              id: "style-digital",
              label: "Digital Step (Logic)",
              checked: (styleMap[ctxMenu.signal] ?? "digital") === "digital",
              onClick: () => setStyleMap((prev) => ({ ...prev, [ctxMenu.signal]: "digital" })),
            },
            {
              id: "style-analog-step",
              label: "Analog Step (Sample & Hold)",
              checked: styleMap[ctxMenu.signal] === "analog_step",
              onClick: () => setStyleMap((prev) => ({ ...prev, [ctxMenu.signal]: "analog_step" })),
            },
            {
              id: "style-analog-linear",
              label: "Analog Linear (Interpolated)",
              checked: styleMap[ctxMenu.signal] === "analog_linear",
              onClick: () => setStyleMap((prev) => ({ ...prev, [ctxMenu.signal]: "analog_linear" })),
            },
          ],
        },
        {
          id: "wf-radix-sub",
          label: "Radix",
          children: radixSubmenuFor(ctxMenu.signal),
        },
        {
          id: "wf-color-sub",
          label: "Trace Color Accent",
          children: TRACE_COLORS.map((c) => ({
            id: `clr-${c.value}`,
            label: c.label,
            checked: (colorMap[ctxMenu.signal] ?? "#22C55E") === c.value,
            onClick: () => setColorMap((prev) => ({ ...prev, [ctxMenu.signal]: c.value })),
          })),
        },
        {
          id: "place-cursor",
          label: `Place Cursor (C) Here (${ctxMenu.clickedTime}${waveform?.timescale ?? simConfig.timescale})`,
          dividerBefore: true,
          onClick: () => setCursorTime(ctxMenu.clickedTime),
        },
        {
          id: "trig-rise",
          label: "Set Trigger on Rising Edge (0->1)",
          onClick: () => {
            setTriggerProbe(ctxMenu.signal);
            setTriggerOp("RisingEdge");
          },
        },
        {
          id: "trig-fall",
          label: "Set Trigger on Falling Edge (1->0)",
          onClick: () => {
            setTriggerProbe(ctxMenu.signal);
            setTriggerOp("FallingEdge");
          },
        },
        {
          id: "trig-eq",
          label: `Set Trigger on Value == ${ctxMenu.clickedVal}`,
          onClick: () => {
            setTriggerProbe(ctxMenu.signal);
            setTriggerOp("Equals");
            setTriggerValue(String(ctxMenu.clickedVal));
          },
        },
        {
          id: "jump-trig",
          label: "Jump to Trigger (T)",
          onClick: () => jumpToTime(triggerTime),
        },
        {
          id: "zoom-in",
          label: "Zoom In",
          dividerBefore: true,
          onClick: () => setZoom((z) => Math.min(8, z * 1.4)),
        },
        {
          id: "zoom-out",
          label: "Zoom Out",
          onClick: () => setZoom((z) => Math.max(0.25, z / 1.4)),
        },
        {
          id: "zoom-fit",
          label: "Zoom Fit",
          onClick: () => setZoom(1),
        },
        {
          id: "hide-probe",
          label: "Unselect Probe",
          dividerBefore: true,
          onClick: () =>
            setSelectedProbes((prev) => prev.filter((x) => x !== ctxMenu.signal)),
        },
        {
          id: "show-all-probes",
          label: "Select All Probes",
          disabled: selectedProbes.length >= probeCatalog.length,
          onClick: () =>
            setSelectedProbes(Array.from(new Set(probeCatalog.map((p) => p.name)))),
        },
        {
          id: "export-png-canvas",
          label: "Export Waveform as PNG...",
          dividerBefore: true,
          disabled: !waveform || visibleSignals.length === 0,
          onClick: () => {
            void exportWaveformToPng();
          },
        },
        {
          id: "export-vcd-canvas",
          label: "Export Waveform as VCD...",
          disabled: !waveform || waveform.signals.length === 0,
          onClick: () => {
            void exportWaveformToVcd();
          },
        },
      ];

  const fullProbeCatalog = useMemo(() => {
    const map = new Map<string, { width: number; direction: ProbeDirection }>();
    for (const p of probeCatalog) map.set(p.name, { width: p.width, direction: p.direction });
    for (const p of customProbes) {
      if (!map.has(p.name)) map.set(p.name, { width: p.width, direction: p.direction ?? "INTERNAL" });
    }
    return Array.from(map.entries()).map(([name, meta]) => ({
      name,
      width: meta.width,
      direction: meta.direction,
    }));
  }, [probeCatalog, customProbes]);

  const filteredCatalog = useMemo(() => {
    const q = probeSearch.trim().toLowerCase();
    return fullProbeCatalog.filter((p) => {
      if (probeDirFilter !== "ALL" && p.direction !== probeDirFilter) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [fullProbeCatalog, probeSearch, probeDirFilter]);

  return (
    <div
      data-waveform-viewer="true"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={
        isFullScreen
          ? "fixed inset-0 z-50 flex flex-col bg-[var(--inst-bg)] text-[12px] text-[var(--inst-ink)] select-none"
          : "flex h-full flex-col bg-[var(--inst-bg)] text-[12px] text-[var(--inst-ink)] select-none"
      }
    >
      {/* Top Timing & Waveform Toolbar */}
      <div className="inst-toolbar flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#F1F5F9]">
            <Activity className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span className="whitespace-nowrap">ILA / VLA</span>
          </div>

          <div className="h-4 w-px bg-[#28313F]" />

          {/* Timescale / Period / Duration */}
          <label className="flex items-center gap-1 text-[10.5px] font-medium text-[#8B98A8]">
            Scale
            <select
              value={simConfig.timescale}
              onChange={(e) => onChangeSimConfig({ ...simConfig, timescale: e.target.value })}
              className="inst-input px-1.5 py-0.5 font-mono text-[10.5px]"
            >
              {TIMESCALES.map((ts) => (
                <option key={ts} value={ts}>
                  {ts}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1 text-[10.5px] font-medium text-[#8B98A8]">
            Period
            <input
              type="number"
              min={1}
              value={simConfig.default_period}
              onChange={(e) =>
                onChangeSimConfig({
                  ...simConfig,
                  default_period: Math.max(1, Number.parseInt(e.target.value || "10", 10) || 10),
                })
              }
              className="inst-input w-14 px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums"
            />
          </label>

          <label className="flex items-center gap-1 text-[10.5px] font-medium text-[#8B98A8]">
            Duration
            <input
              type="number"
              min={10}
              value={simConfig.duration}
              onChange={(e) =>
                onChangeSimConfig({
                  ...simConfig,
                  duration: Math.max(10, Number.parseInt(e.target.value || "200", 10) || 200),
                })
              }
              className="inst-input w-16 px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums"
            />
          </label>

          {/* Probe Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProbePickerOpen((o) => !o)}
              className="inst-btn px-2 py-0.5 text-[10.5px] font-medium"
            >
              <Plus className="h-3 w-3 text-[#38BDF8]" />
              Probes ({selectedProbes.length})
            </button>
            {probePickerOpen && (
              <div className="inst-chassis absolute left-0 top-full z-40 mt-1 w-80 rounded p-2.5 text-[#E6ECF2]">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#F1F5F9]">
                  <span>Select Probes ({selectedProbes.length}/{fullProbeCatalog.length})</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProbes(
                          Array.from(new Set(fullProbeCatalog.map((p) => p.name)))
                        )
                      }
                      className="text-[10px] text-[#38BDF8] hover:underline"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedProbes([])}
                      className="text-[10px] text-[#F87171] hover:underline"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setProbePickerOpen(false)}
                      className="text-[10px] text-[#8B98A8] hover:text-[#E6ECF2] hover:underline"
                    >
                      Done
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={probeSearch}
                  onChange={(e) => setProbeSearch(e.target.value)}
                  placeholder="Filter probes..."
                  className="inst-input mb-1.5 w-full px-2 py-1 text-[11px]"
                />
                <div className="mb-1.5 flex gap-1">
                  {(["ALL", "IN", "OUT", "INTERNAL"] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setProbeDirFilter(dir)}
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-bold transition ${
                        probeDirFilter === dir
                          ? "border-[#0EA5E9] bg-[#0EA5E9]/20 text-[#7DD3FC]"
                          : "border-[#28313F] bg-[#141A23] text-[#8B98A8] hover:text-[#E6ECF2]"
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
                {(() => {
                  const hlaList = filteredCatalog.filter((p) => bindingBySignal.has(p.name));
                  const vlaList = filteredCatalog.filter((p) => !bindingBySignal.has(p.name));
                  const renderRow = (p: { name: string; width: number; direction: ProbeDirection }) => {
                    const checked = selectedProbes.includes(p.name);
                    return (
                      <label
                        key={p.name}
                        className="flex cursor-pointer items-center justify-between rounded px-1.5 py-0.5 text-[11px] hover:bg-[#19212D]"
                      >
                        <span className="flex items-center gap-1.5 font-mono text-[#E6ECF2]">
                          <input
                            type="checkbox"
                            className="accent-[#0EA5E9]"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedProbes((prev) =>
                                  prev.includes(p.name) ? prev : [...prev, p.name]
                                );
                              } else {
                                setSelectedProbes((prev) => prev.filter((x) => x !== p.name));
                              }
                            }}
                          />
                          {p.name}
                        </span>
                        <span className="font-mono text-[9px] text-[#7D8C9F]">
                          {p.direction} · {p.width}b
                        </span>
                      </label>
                    );
                  };
                  return (
                    <div className="inst-well max-h-52 space-y-1.5 overflow-y-auto rounded p-1">
                      {vlaList.length > 0 && (
                        <div>
                          <div className="px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#38BDF8]">
                            VLA Simulation Signals ({vlaList.length})
                          </div>
                          {vlaList.map(renderRow)}
                        </div>
                      )}
                      {hlaList.length > 0 && (
                        <div>
                          <div className="px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#4ADE80]">
                            HLA Hardware Signals ({hlaList.length})
                          </div>
                          {hlaList.map(renderRow)}
                        </div>
                      )}
                      {filteredCatalog.length === 0 && (
                        <div className="px-1 py-2 text-center text-[11px] text-[#64748B]">
                          No matching probes
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="mt-1.5 flex gap-1">
                  <input
                    type="text"
                    value={customProbeName}
                    onChange={(e) => setCustomProbeName(e.target.value)}
                    placeholder="Custom signal..."
                    className="inst-input flex-1 px-1.5 py-0.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = customProbeName.trim();
                      if (trimmed) {
                        const inferredW = inferBusWidth(trimmed, 1);
                        setCustomProbes((prev) =>
                          prev.some((p) => p.name === trimmed) ||
                          probeCatalog.some((p) => p.name === trimmed)
                            ? prev
                            : [...prev, { name: trimmed, width: inferredW, direction: "INTERNAL" }]
                        );
                        setSelectedProbes((prev) =>
                          prev.includes(trimmed) ? prev : [...prev, trimmed]
                        );
                        setCustomProbeName("");
                      }
                    }}
                    className="inst-btn inst-btn-cyan px-2 py-0.5 text-[11px] font-semibold"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Zoom / Jump / Quick VLA */}
        <div className="flex flex-wrap items-center gap-1.5">
          {telemetry && (
            <div className="inst-readout flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
              <span className="text-[#64748B]">OUT</span>
              <span className="font-semibold text-[#4ADE80]">
                0x{telemetry.outputs_mask.toString(16).toUpperCase().padStart(4, "0")}
              </span>
              <span className="text-[#2D3748]">|</span>
              <span className="text-[#64748B]">IN</span>
              <span
                className="font-semibold text-[#38BDF8]"
                title={`Virtual: 0x${virtualInputsMask.toString(16).toUpperCase().padStart(4, "0")} | Physical: 0x${(telemetry.physical_inputs_mask ?? 0).toString(16).toUpperCase().padStart(4, "0")}`}
              >
                0x{((virtualInputsMask | (telemetry.physical_inputs_mask ?? 0)) & 0xFFFF).toString(16).toUpperCase().padStart(4, "0")}
              </span>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onForceVlaInputs(virtualInputsMask ^ 0x01)}
                className="inst-btn ml-1 px-1 py-0 text-[9px]"
                title="Toggle Virtual D19 (bit 0)"
              >
                D19
              </button>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onForceVlaInputs(virtualInputsMask ^ 0x02)}
                className="inst-btn px-1 py-0 text-[9px]"
                title="Toggle Virtual D20 (bit 1)"
              >
                D20
              </button>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onForceVlaInputs(virtualInputsMask ^ 0x04)}
                className="inst-btn px-1 py-0 text-[9px]"
                title="Toggle Virtual M20 (bit 2)"
              >
                M20
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => jumpToTime(triggerTime)}
            className="inst-btn px-1.5 py-0.5 text-[10.5px] font-medium text-[#FCD34D]"
            title="Jump to Trigger (T)"
          >
            Jump T
          </button>
          <button
            type="button"
            onClick={() => jumpToTime(cursorTime)}
            className="inst-btn px-1.5 py-0.5 text-[10.5px] font-medium text-[#7DD3FC]"
            title="Jump to Cursor (C)"
          >
            Jump C
          </button>
          {analyzerMode === "HLA" && (
            <>
              <button
                type="button"
                disabled={!isHlaRunning}
                onClick={() => onStopIla?.()}
                className="inst-btn inst-btn-red px-1.5 py-0.5 text-[10.5px] font-semibold"
                title="Stop Continuous HLA Capture"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                Stop
              </button>
              <button
                type="button"
                disabled={totalSamplesInWave === 0}
                onClick={() => onClearHla?.()}
                className="inst-btn px-1.5 py-0.5 text-[10.5px] font-medium"
                title="Clear Accumulated HLA Samples"
              >
                Clear
              </button>
            </>
          )}

          <div className="inst-well flex items-center gap-0.5 rounded p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(8, z * 1.4))}
              className="rounded p-0.5 text-[#CBD5E1] hover:bg-[#1E2632] hover:text-white"
              title="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z / 1.4))}
              className="rounded p-0.5 text-[#CBD5E1] hover:bg-[#1E2632] hover:text-white"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="rounded p-0.5 text-[#CBD5E1] hover:bg-[#1E2632] hover:text-white"
              title="Zoom Fit"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!waveform || visibleSignals.length === 0}
            onClick={() => {
              void exportWaveformToPng();
            }}
            className="inst-btn px-2 py-0.5 text-[10.5px] font-medium"
            title="Export high-resolution (2x) Waveform PNG"
          >
            <Download className="h-3 w-3 text-[#38BDF8]" />
            PNG
          </button>
          <button
            type="button"
            disabled={!waveform || waveform.signals.length === 0}
            onClick={() => {
              void exportWaveformToVcd();
            }}
            className="inst-btn px-2 py-0.5 text-[10.5px] font-medium"
            title="Export IEEE-1364 VCD waveform capture (.vcd)"
          >
            <Download className="h-3 w-3 text-[#4ADE80]" />
            VCD
          </button>

          <button
            type="button"
            onClick={() => onSimulateForces(simConfig)}
            disabled={simBusy || simConfig.forces.length === 0}
            className="inst-btn inst-btn-cyan px-2 py-0.5 text-[10.5px] font-semibold"
            title={
              waveform
                ? `Run ahead +${simConfig.duration}${simConfig.timescale} from t=${waveform.end_time}`
                : `Simulate ${simConfig.duration}${simConfig.timescale} using active Forces`
            }
          >
            <Zap className="h-3 w-3" />
            {waveform ? `Run +${simConfig.duration}${simConfig.timescale}` : `Sim (${simConfig.forces.length})`}
          </button>

          {waveform && (
            <button
              type="button"
              onClick={() => {
                setCursorTime(0);
                onResetWaveform();
              }}
              className="inst-btn px-2 py-0.5 text-[10.5px] font-medium text-[#FCA5A5] hover:border-[#EF4444]/60"
              title="Restart simulation back to t = 0"
            >
              <RotateCcw className="h-3 w-3" />
              t=0
            </button>
          )}

          <button
            type="button"
            onClick={() => setTimingMode((t) => !t)}
            className={`inst-btn px-2 py-0.5 text-[10.5px] font-semibold ${
              timingMode ? "inst-btn-amber" : ""
            }`}
            title="Toggle Sub-Cycle Gate-Delay & Glitch Timing Mode (1 tick = 100 ps, ~15 ticks/LUT, ~3 ticks/CARRY4)"
          >
            <Activity className="h-3 w-3" />
            {timingMode ? "Timing: ON" : "Timing Mode"}
          </button>

          <button
            type="button"
            onClick={() => setHeatmapEnabled((h) => !h)}
            className={`inst-btn px-2 py-0.5 text-[10.5px] font-semibold ${
              heatmapEnabled ? "inst-btn-amber" : ""
            }`}
            title="Toggle Dynamic Switching / Power Activity Heatmap Overlay"
          >
            <Flame className="h-3 w-3" />
            {heatmapEnabled ? "Heatmap: ON" : "Heatmap"}
          </button>

          <button
            type="button"
            onClick={() => setIsFullScreen((f) => !f)}
            className={`inst-btn px-2 py-0.5 text-[10.5px] font-semibold ${
              isFullScreen ? "inst-btn-red" : ""
            }`}
            title={isFullScreen ? "Exit Full Screen (Esc)" : "Expand Waveform to Fill Screen"}
          >
            {isFullScreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                Exit
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3 text-[#38BDF8]" />
                Expand
              </>
            )}
          </button>
        </div>
      </div>

      {timingMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F59E0B]/35 bg-[#1C1509] px-3 py-1 font-mono text-[10px] text-[#FCD34D] shadow-[inset_0_2px_4px_rgba(0,0,0,0.55)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-1.5 py-0 font-bold tracking-wider">
              SUB-CYCLE TIMING
            </span>
            <span className="text-[#E7C988]">
              1 tick = 100 ps · LUT = 15t · CARRY4 = 3t · tSU = 5t (500 ps)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {staReport?.net_delays && staReport.net_delays.length > 0 ? (
              staReport.net_delays.slice(0, 4).map((nd) => (
                <span
                  key={nd.net_name}
                  className="inst-readout rounded px-1.5 py-0.5 text-[9.5px] tabular-nums text-[#FDE68A]"
                  title={`${nd.lut_levels} LUTs, ${nd.carry_stages} CARRY4s (${nd.delay_ns.toFixed(2)} ns)`}
                >
                  {nd.net_name}: {nd.delay_ticks}t ({nd.delay_ns.toFixed(2)}ns)
                </span>
              ))
            ) : (
              <span className="text-[#B8924C]">Run Synthesis &amp; STA to populate per-net delay_ticks</span>
            )}
          </div>
        </div>
      )}

      {heatmapEnabled && waveform && toggleActivity.signals.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#25303F] bg-[#0D1219] px-3 py-1 font-mono text-[10px] shadow-[inset_0_1px_3px_rgba(0,0,0,0.55)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 rounded border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-1.5 py-0 font-bold tracking-wider text-[#FCD34D]">
              <Flame className="h-3 w-3" />
              TOGGLE HEATMAP
            </span>
            <span className="text-[#94A3B8]">
              avg &alpha;={(toggleActivity.avgAlpha * 100).toFixed(1)}% · peak {toggleActivity.maxTransitions}t / {toggleActivity.sampleCount} samples
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
            <span className="rounded border border-[#EF4444]/40 bg-[#EF4444]/14 px-1.5 py-0 text-[#F87171]">
              HOT {toggleActivity.hotCount}
            </span>
            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/14 px-1.5 py-0 text-[#FBBF24]">
              WARM {toggleActivity.warmCount}
            </span>
            <span className="rounded border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-1.5 py-0 text-[#38BDF8]">
              COOL {toggleActivity.coolCount}
            </span>
          </div>
        </div>
      )}

      {/* Recessed Cursor & Trigger Digital Readout Bezel */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--inst-hairline)] bg-[var(--inst-chassis)] px-2.5 py-1 text-[10.5px]">
        <div className="inst-readout flex flex-wrap items-center gap-3 rounded px-2.5 py-0.5 font-mono tabular-nums">
          <span className="flex items-center gap-1 text-[var(--inst-accent-text)]">
            <Crosshair className="h-3 w-3" />
            <strong>C:</strong> #{cursorSampleIdx} ({cursorTime}{waveform?.timescale ?? simConfig.timescale})
          </span>
          <span className="text-[var(--inst-hairline)]">|</span>
          <span className="text-[var(--inst-err-text)]">
            <strong>T:</strong> #{triggerSampleIdx} ({triggerTime}{waveform?.timescale ?? simConfig.timescale})
          </span>
          <span className="text-[var(--inst-hairline)]">|</span>
          <span className="text-[var(--inst-ink-body)]">
            <strong className="text-[var(--inst-muted)]">Δt:</strong>{" "}
            {cursorTime - triggerTime >= 0 ? "+" : ""}
            {cursorTime - triggerTime}{waveform?.timescale ?? simConfig.timescale}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10.5px]">
          <div className="inst-well flex items-center overflow-hidden rounded p-0.5">
            <button
              type="button"
              onClick={() => setManualAnalyzerMode("VLA")}
              className={`rounded-xs px-2 py-0.5 text-[9.5px] font-bold transition ${
                analyzerMode === "VLA"
                  ? "bg-[#0B4F75] text-[#BAE6FD] shadow-[inset_0_1px_0_rgba(125,211,252,0.28)]"
                  : "text-[#8B98A8] hover:text-[#E6ECF2]"
              }`}
              title="Virtual Logic Analyzer (software simulation, no hardware required)"
            >
              VLA
            </button>
            <button
              type="button"
              disabled={!hlaAvailable}
              onClick={() => setManualAnalyzerMode("HLA")}
              className={`rounded-xs px-2 py-0.5 text-[9.5px] font-bold transition disabled:opacity-40 ${
                analyzerMode === "HLA"
                  ? "bg-[#14532D] text-[#BBF7D0] shadow-[inset_0_1px_0_rgba(134,239,172,0.28)]"
                  : "text-[#8B98A8] hover:text-[#E6ECF2]"
              }`}
              title={
                hlaAvailable
                  ? "Hardware Logic Analyzer (1..1024 samples from target ring buffer)"
                  : "Connect target hardware to enable HLA"
              }
            >
              HLA
            </button>
          </div>
          <span className="inst-readout rounded px-2 py-0.5 font-mono text-[10px] text-[#94A3B8]">
            {targetLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              ilaStatus === "Armed"
                ? "border-[#F59E0B]/45 bg-[#F59E0B]/15 text-[#FCD34D]"
                : ilaStatus === "Triggered"
                  ? "border-[#22C55E]/45 bg-[#22C55E]/15 text-[#86EFAC]"
                  : "border-[#0EA5E9]/35 bg-[#0EA5E9]/12 text-[#7DD3FC]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                ilaStatus === "Armed"
                  ? "animate-pulse bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.9)]"
                  : ilaStatus === "Triggered"
                    ? "bg-[#22C55E] shadow-[0_0_6px_rgba(34,197,94,0.9)]"
                    : "bg-[#38BDF8]"
              }`}
            />
            {statusBadgeText}
          </span>
        </div>
      </div>

      {/* Primary Waveform Viewer Pane */}
      <div className="flex min-h-0 flex-1 overflow-hidden border-b border-[#28313F]">
        {!waveform || visibleSignals.length === 0 ? (
          <div className="osc-well flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <Activity className="h-9 w-9 text-[#38BDF8]/60 drop-shadow-[0_0_10px_rgba(56,189,248,0.28)]" />
            <div className="text-[13px] font-semibold text-[#E6ECF2]">
              {waveform
                ? "No probes selected — click + Probes to choose signals"
                : "No ILA Capture or Simulation Waveform Loaded"}
            </div>
            <div className="max-w-md text-[11px] text-[#8B98A8]">
              {waveform
                ? `Waveform loaded (${waveform.signals.length} signals available). Select specific probes in + Probes to display them.`
                : "Right-click signals in the Forces tab or click Run Trigger Immediate / Run Simulation to capture or generate a live timing diagram."}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {waveform && (
                <button
                  type="button"
                  onClick={() => setProbePickerOpen(true)}
                  className="inst-btn inst-btn-cyan px-3 py-1.5 text-[11px] font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  + Probes ({fullProbeCatalog.length} available)
                </button>
              )}
              <button
                type="button"
                onClick={() => onRunImmediateIla(buildIlaConfig("Immediate"))}
                className="inst-btn inst-btn-cyan px-3 py-1.5 text-[11px] font-semibold"
              >
                <Zap className="h-3.5 w-3.5" />
                Run Trigger Immediate
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={onRunSim}
                className="inst-btn inst-btn-green px-3 py-1.5 text-[11px] font-semibold"
              >
                <Play className="h-3.5 w-3.5" />
                {simBusy ? "Simulating..." : "Run Simulation"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setBottomTab("forces");
                  setForceModal({ open: true, signal: "sysclk", width: 1, tab: "clock" });
                }}
                className="inst-btn px-3 py-1.5 text-[11px] font-medium"
              >
                <Plus className="h-3.5 w-3.5 text-[#38BDF8]" />
                Add Force / Clock
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Left Signal Table */}
            <div
              className="shrink-0 overflow-y-auto border-r border-[var(--inst-hairline)] bg-[var(--inst-chassis)]"
              style={{ width: `${signalTableWidth}px` }}
            >
              <div
                className="grid grid-cols-[1fr_26px_96px_68px_48px_56px_56px_20px] items-center border-b border-[var(--inst-hairline)] bg-[var(--inst-raised)] px-2 text-[9.5px] font-bold uppercase tracking-wider text-[var(--inst-muted)]"
                style={{ height: `${rulerHeight}px` }}
              >
                <span>Signal</span>
                <span className="text-center">W</span>
                <span>Source</span>
                <span>Force</span>
                <span>Radix</span>
                <span className="text-right text-[var(--inst-accent-text)]">@ C</span>
                <span className="text-right text-[var(--inst-err-text)]">@ T</span>
                <span />
              </div>

              {visibleSignals.map((sig) => {
                const sourceBadge = getSignalSourceBadge(sig.name);
                const activeForce = forceBySignal.get(sig.name);
                const constVal =
                  activeForce?.spec.type === "Constant" ? activeForce.spec.value.toUpperCase() : "";
                const quickOpts = getQuickConstantOptions(sig.width);
                const effRadix = radixMap[sig.name] ?? sig.radix;
                const cVal = formatSignalValue(valueAtTime(sig, cursorTime), sig.width, effRadix);
                const tVal = formatSignalValue(valueAtTime(sig, triggerTime), sig.width, effRadix);
                const act =
                  heatmapEnabled
                    ? (toggleActivity.bySignalId[sig.id] ?? toggleActivity.bySignalName[sig.name])
                    : undefined;
                const heatStyle = act ? getHeatTierStyle(act.tier) : null;

                return (
                  <div
                    key={sig.id || sig.name}
                    onContextMenu={(e) => openContextForSignal(e, sig.name, sig.width)}
                    className="grid grid-cols-[1fr_26px_96px_68px_48px_56px_56px_20px] items-center border-b border-[#18202B] px-2 text-[11px] hover:bg-[#161E29]"
                    style={{ height: `${rowHeight}px` }}
                    title="Right-click for Force Clock / Pulse / Pattern, or use Force dropdown"
                  >
                    <div className="min-w-0 pr-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-mono font-medium text-[#E6ECF2]">{sig.name}</span>
                        {act && heatStyle && (
                          <span
                            title={formatActivityTooltip(act)}
                            className="shrink-0 rounded px-1 py-0 font-mono text-[8.5px] font-semibold tabular-nums leading-tight"
                            style={{
                              color: heatStyle.color,
                              background: heatStyle.bgColor,
                              border: `1px solid ${heatStyle.borderColor}`,
                            }}
                          >
                            {formatActivityBadge(act)}
                          </span>
                        )}
                      </div>
                      {act && (
                        <div
                          className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-[#151C25]"
                          title={formatActivityTooltip(act)}
                        >
                          <div className="h-full rounded-full" style={getToggleActivityBarStyle(act)} />
                        </div>
                      )}
                    </div>
                    <span className="text-center font-mono text-[10px] tabular-nums text-[#7D8C9F]">{sig.width}</span>
                    <span className="truncate">
                      <span
                        className={`inline-block rounded px-1 py-0.5 font-mono text-[8.5px] font-semibold ${sourceBadge.cls}`}
                      >
                        {sourceBadge.label}
                      </span>
                    </span>
                    <select
                      value={constVal}
                      onChange={(e) => handleQuickConstantChange(sig.name, sig.width, e.target.value)}
                      className="inst-input px-0.5 py-0 font-mono text-[10px]"
                      title="Quick Force Constant (None, 0/1, or 0..F)"
                    >
                      <option value="">None</option>
                      {quickOpts.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={effRadix}
                      onChange={(e) =>
                        setRadixMap((prev) => ({ ...prev, [sig.name]: e.target.value as DisplayRadix }))
                      }
                      className="inst-input px-0.5 py-0 text-[10px]"
                    >
                      <option value="Hex">HEX</option>
                      <option value="Dec">SDEC</option>
                      <option value="Bin">BIN</option>
                      <option value="Unsigned">UNS</option>
                      <option value="Ascii">ASC</option>
                    </select>
                    <span className="truncate text-right font-mono text-[10px] font-semibold tabular-nums text-[#38BDF8]">
                      {cVal}
                    </span>
                    <span className="truncate text-right font-mono text-[10px] tabular-nums text-[#F87171]">{tVal}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedProbes((prev) => prev.filter((x) => x !== sig.name));
                      }}
                      title={`Unselect ${sig.name}`}
                      className="flex h-4 w-4 items-center justify-center rounded text-[#64748B] hover:bg-[#EF4444]/18 hover:text-[#FCA5A5]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <ResizeSplitter
              orientation="col"
              onDelta={(d) => setSignalTableWidth((w) => w + d)}
              title="Resize Signal Table / Waveform Canvas"
            />

            {/* Right SVG Waveform Canvas (Recessed Oscilloscope Graticule) */}
            <div ref={scrollContainerRef} className="osc-well min-w-0 flex-1 overflow-auto">
              <svg
                width={svgWidth}
                height={rulerHeight + visibleSignals.length * rowHeight + 8}
                onClick={handleSvgClick}
                onContextMenu={openContextForCanvas}
                className="block cursor-crosshair bg-transparent"
              >
                {/* Ruler Background */}
                <rect x={0} y={0} width={svgWidth} height={rulerHeight} fill="#0B110D" />
                <line x1={0} y1={rulerHeight} x2={svgWidth} y2={rulerHeight} stroke="#1E3A2A" />

                {/* Time Ticks */}
                {(() => {
                  const step = Math.max(5, Math.ceil(endTime / 12 / 5) * 5);
                  const ticks: number[] = [];
                  for (let t = 0; t <= endTime; t += step) ticks.push(t);
                  return ticks.map((t) => {
                    const x = 8 + t * basePxPerUnit;
                    return (
                      <g key={t}>
                        <line x1={x} y1={rulerHeight - 6} x2={x} y2={rulerHeight} stroke="#22C55E" />
                        <line
                          x1={x}
                          y1={rulerHeight}
                          x2={x}
                          y2={rulerHeight + visibleSignals.length * rowHeight}
                          stroke="#16221A"
                        />
                        <text x={x + 2} y={14} fontSize={10} fill="#86EFAC" fontFamily="monospace">
                          {t}
                          {waveform.timescale}
                        </text>
                      </g>
                    );
                  });
                })()}

                {/* Signal Traces */}
                {visibleSignals.map((sig, rowIdx) => {
                  const yTop = rulerHeight + rowIdx * rowHeight;
                  const yHigh = yTop + 15;
                  const yLow = yTop + rowHeight - 5;
                  const yMid = (yHigh + yLow) / 2;
                  const effRadix = radixMap[sig.name] ?? sig.radix;
                  const traceStyle = styleMap[sig.name] ?? "digital";
                  const traceColor = colorMap[sig.name] ?? "#22C55E";
                  const scalarStroke = traceColor === "#22C55E" ? "#00FF66" : traceColor;
                  const transitions = sig.transitions.length > 0 ? sig.transitions : [[0, "0"] as [number, string]];
                  const traceLabel =
                    sig.width > 1 && !sig.name.includes("[")
                      ? `${sig.name} [${sig.width}b]`
                      : sig.name;
                  const badgeW = Math.min(280, traceLabel.length * 6.2 + 12);
                  const rowAct =
                    heatmapEnabled
                      ? (toggleActivity.bySignalId[sig.id] ?? toggleActivity.bySignalName[sig.name])
                      : undefined;
                  const rowHeat = rowAct ? getHeatTierStyle(rowAct.tier) : null;
                  const rowHeatOverlay =
                    rowAct && rowHeat && rowAct.transitions > 0 ? (
                      <g pointerEvents="none">
                        <rect
                          x={0}
                          y={yTop}
                          width={svgWidth}
                          height={rowHeight}
                          fill={rowHeat.bgColor}
                          opacity={0.32}
                        />
                        <rect
                          x={0}
                          y={yTop + 1}
                          width={3}
                          height={rowHeight - 2}
                          fill={rowHeat.color}
                        />
                      </g>
                    ) : null;
                  const traceBadge = (
                    <g pointerEvents="none">
                      <rect
                        x={6}
                        y={yTop + 2}
                        width={badgeW}
                        height={11}
                        rx={2}
                        fill="rgba(11, 17, 13, 0.85)"
                        stroke="rgba(34, 197, 94, 0.28)"
                        strokeWidth={0.6}
                      />
                      <text
                        x={10}
                        y={yTop + 10}
                        fontSize={10}
                        fontFamily="monospace"
                        fill="#86EFAC"
                      >
                        {traceLabel}
                      </text>
                    </g>
                  );

                  if (traceStyle !== "digital") {
                    const maxVal = sig.width >= 16 ? 65535 : Math.max(1, (1 << sig.width) - 1);
                    const points: string[] = [];
                    for (let i = 0; i < transitions.length; i++) {
                      const [t, val] = transitions[i];
                      const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
                      const num = Math.min(maxVal, Math.max(0, parseNumericVal(val)));
                      const y = yLow - (num / maxVal) * (yLow - yHigh);
                      const x1 = 8 + t * basePxPerUnit;
                      const x2 = 8 + nextT * basePxPerUnit;
                      if (traceStyle === "analog_step" && i > 0) {
                        const prevNum = Math.min(maxVal, Math.max(0, parseNumericVal(transitions[i - 1][1])));
                        const prevY = yLow - (prevNum / maxVal) * (yLow - yHigh);
                        points.push(`${x1},${prevY}`);
                      }
                      points.push(`${x1},${y}`);
                      if (traceStyle === "analog_step") points.push(`${x2},${y}`);
                    }
                    return (
                      <g key={sig.id || sig.name}>
                        {rowHeatOverlay}
                        <line x1={0} y1={yTop + rowHeight} x2={svgWidth} y2={yTop + rowHeight} stroke="#16221A" />
                        <polyline fill="none" stroke={scalarStroke} strokeWidth={1.7} points={points.join(" ")} />
                        {traceBadge}
                      </g>
                    );
                  }

                  if (sig.width === 1) {
                    const points: string[] = [];
                    for (let i = 0; i < transitions.length; i++) {
                      const [t, val] = transitions[i];
                      const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
                      const x1 = 8 + t * basePxPerUnit;
                      const x2 = 8 + nextT * basePxPerUnit;
                      const y = val === "1" ? yHigh : yLow;
                      if (i > 0) {
                        const prevY = transitions[i - 1][1] === "1" ? yHigh : yLow;
                        points.push(`${x1},${prevY}`);
                      }
                      points.push(`${x1},${y}`);
                      points.push(`${x2},${y}`);
                    }
                    return (
                      <g key={sig.id || sig.name}>
                        {rowHeatOverlay}
                        <line
                          x1={0}
                          y1={yTop + rowHeight}
                          x2={svgWidth}
                          y2={yTop + rowHeight}
                          stroke="#16221A"
                        />
                        <polyline fill="none" stroke={scalarStroke} strokeWidth={1.8} points={points.join(" ")} />
                        {traceBadge}
                      </g>
                    );
                  }

                  // Multi-bit bus
                  return (
                    <g key={sig.id || sig.name}>
                      {rowHeatOverlay}
                      <line
                        x1={0}
                        y1={yTop + rowHeight}
                        x2={svgWidth}
                        y2={yTop + rowHeight}
                        stroke="#16221A"
                      />
                      {transitions.map(([t, val], i) => {
                        const nextT = i + 1 < transitions.length ? transitions[i + 1][0] : endTime;
                        const x1 = 8 + t * basePxPerUnit;
                        const x2 = Math.max(x1 + 4, 8 + nextT * basePxPerUnit);
                        const skew = Math.min(4, (x2 - x1) / 3);
                        const poly = `${x1},${yMid} ${x1 + skew},${yHigh} ${x2 - skew},${yHigh} ${x2},${yMid} ${x2 - skew},${yLow} ${x1 + skew},${yLow}`;
                        const label = formatSignalValue(val, sig.width, effRadix);
                        return (
                          <g key={`${t}-${i}`}>
                            <polygon points={poly} fill="#052E16" stroke={traceColor} strokeWidth={1.3} />
                            {x2 - x1 > 28 && (
                              <text
                                x={(x1 + x2) / 2}
                                y={yMid + 3.5}
                                textAnchor="middle"
                                fontSize={10}
                                fontFamily="monospace"
                                fill="#DCFCE7"
                              >
                                {label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {traceBadge}
                    </g>
                  );
                })}

                {/* Historical HLA Trigger Markers */}
                {hlaTriggerMarkers.map((m, idx) => {
                  if (m === triggerTime) return null;
                  const mx = 8 + m * basePxPerUnit;
                  return (
                    <line
                      key={`hm-${idx}-${m}`}
                      x1={mx}
                      y1={rulerHeight}
                      x2={mx}
                      y2={rulerHeight + visibleSignals.length * rowHeight}
                      stroke="#F59E0B"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  );
                })}

                {/* Trigger Marker (T) */}
                {(() => {
                  const tx = 8 + triggerTime * basePxPerUnit;
                  return (
                    <g>
                      <line
                        x1={tx}
                        y1={0}
                        x2={tx}
                        y2={rulerHeight + visibleSignals.length * rowHeight}
                        stroke="#EF4444"
                        strokeWidth={1.6}
                        strokeDasharray="4 2"
                      />
                      <rect x={tx - 7} y={1} width={14} height={13} rx={2} fill="#EF4444" />
                      <text x={tx} y={11} textAnchor="middle" fontSize={9} fontWeight="bold" fill="#FFFFFF">
                        T
                      </text>
                    </g>
                  );
                })()}

                {/* Interactive Cursor Marker (C) */}
                {(() => {
                  const cx = 8 + cursorTime * basePxPerUnit;
                  return (
                    <g>
                      <line
                        x1={cx}
                        y1={0}
                        x2={cx}
                        y2={rulerHeight + visibleSignals.length * rowHeight}
                        stroke="#22D3EE"
                        strokeWidth={1.5}
                      />
                      <rect x={cx - 7} y={1} width={14} height={13} rx={2} fill="#22D3EE" />
                      <text x={cx} y={11} textAnchor="middle" fontSize={9} fontWeight="bold" fill="#000000">
                        C
                      </text>
                    </g>
                  );
                })()}
              </svg>
            </div>
          </>
        )}
      </div>

      <ResizeSplitter
        orientation="row"
        onDelta={(d) => setBottomDeckHeight((h) => h - d)}
        title="Resize Waveform / ILA Control Deck"
      />

      {/* Bottom Resizable ILA / Forces Control Deck */}
      <div
        className="flex shrink-0 flex-col bg-[var(--inst-chassis)]"
        style={{ height: `${bottomDeckHeight}px` }}
      >
        <div className="inst-toolbar flex items-end gap-0.5 overflow-x-auto px-2 pt-0.5">
          {(
            [
              { id: "split", label: "hw_ila_0 Dashboard", icon: Activity },
              { id: "trigger", label: "Trigger Setup", icon: Radio },
              { id: "settings", label: "Settings", icon: Settings2 },
              { id: "status", label: "Status", icon: Sliders },
              { id: "forces", label: `Forces (${simConfig.forces.length})`, icon: Zap },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = bottomTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBottomTab(tab.id)}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-t border-x border-t px-2.5 py-1 text-[10.5px] font-medium transition whitespace-nowrap ${
                  active
                    ? "z-10 -mb-px border-[var(--inst-hairline)] bg-[var(--inst-well)] text-[var(--inst-ink-strong)] shadow-[inset_0_2px_0_var(--inst-accent)]"
                    : "border-transparent text-[var(--inst-muted)] hover:bg-[var(--inst-hover)] hover:text-[var(--inst-ink)]"
                }`}
              >
                <Icon className={`h-3 w-3 ${active ? "text-[var(--inst-accent-text)]" : "text-[var(--inst-dim)]"}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[var(--inst-well)] p-2.5 text-[var(--inst-ink)]">
          {bottomTab === "split" && (
            <div className="inst-well flex h-full min-h-0 w-full overflow-hidden rounded">
              {/* Pane 1: Trigger Setup - hw_ila_0 */}
              <div
                className="flex shrink-0 flex-col overflow-hidden bg-[#0F1318]"
                style={{ width: collapsedPanes.trigger ? "34px" : `${trigPaneWidth}px` }}
              >
                <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#25303F] bg-gradient-to-b from-[#1A212B] to-[#141A23] px-2 text-[10.5px] font-semibold text-[#C7D2DE]">
                  {!collapsedPanes.trigger && <span className="truncate">Trigger Setup - hw_ila_0</span>}
                  <button
                    type="button"
                    onClick={() => setCollapsedPanes((p) => ({ ...p, trigger: !p.trigger }))}
                    className="rounded px-1 text-[10px] text-[#8B98A8] hover:bg-[#28313F] hover:text-white"
                    title={collapsedPanes.trigger ? "Expand Trigger Setup" : "Collapse Trigger Setup"}
                  >
                    {collapsedPanes.trigger ? "▸" : "▾"}
                  </button>
                </div>
                {!collapsedPanes.trigger && (
                  <div className="flex-1 space-y-2 overflow-auto p-2 text-[11px]">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                        Probe
                        <select
                          value={triggerProbe}
                          onChange={(e) => setTriggerProbe(e.target.value)}
                          className="inst-input px-1.5 py-0.5 font-mono text-[10.5px]"
                        >
                          {fullProbeCatalog.map((p) => (
                            <option key={p.name} value={p.name}>
                              {p.name} ({p.width}b)
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                        Operator
                        <select
                          value={triggerOp}
                          onChange={(e) => setTriggerOp(e.target.value as TriggerOp)}
                          className="inst-input px-1.5 py-0.5 text-[10.5px]"
                        >
                          <option value="RisingEdge">Rising Edge (0-&gt;1)</option>
                          <option value="FallingEdge">Falling Edge (1-&gt;0)</option>
                          <option value="AnyEdge">Any Edge</option>
                          <option value="Equals">== (Equals)</option>
                          <option value="NotEquals">!= (Not Equals)</option>
                          <option value="GreaterOrEqual">&gt;=</option>
                          <option value="LessOrEqual">&lt;=</option>
                        </select>
                      </label>
                      {triggerOp === "Equals" && (
                        <label className="flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                          Target
                          <select
                            value={triggerValue === "0" ? "0" : "1"}
                            onChange={(e) => setTriggerValue(e.target.value)}
                            className="inst-input px-1.5 py-0.5 font-mono text-[10.5px]"
                          >
                            <option value="1">1 (HIGH)</option>
                            <option value="0">0 (LOW)</option>
                          </select>
                        </label>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!connected}
                        onClick={() => onArmIla(buildIlaConfig("Basic"))}
                        className="inst-btn inst-btn-cyan px-2.5 py-1 text-[10px] font-semibold"
                      >
                        <Play className="h-3 w-3" />
                        Run Trigger
                      </button>
                      <button
                        type="button"
                        onClick={() => onRunImmediateIla(buildIlaConfig("Immediate"))}
                        className="inst-btn px-2.5 py-1 text-[10px] font-semibold text-[#7DD3FC]"
                      >
                        <Zap className="h-3 w-3" />
                        Immediate
                      </button>
                      <button
                        type="button"
                        disabled={!isHlaRunning}
                        onClick={() => onStopIla?.()}
                        className="inst-btn inst-btn-red px-2.5 py-1 text-[10px] font-semibold"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" />
                        Stop
                      </button>
                      <button
                        type="button"
                        disabled={totalSamplesInWave === 0}
                        onClick={() => onClearHla?.()}
                        className="inst-btn px-2 py-1 text-[10px] font-medium"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!collapsedPanes.trigger && (
                <ResizeSplitter
                  orientation="col"
                  onDelta={(d) => setTrigPaneWidth((w) => w + d)}
                  title="Resize Trigger Setup / Settings"
                />
              )}

              {/* Pane 2: Settings - hw_ila_0 */}
              <div
                className="flex shrink-0 flex-col overflow-hidden bg-[#0F1318]"
                style={{ width: collapsedPanes.settings ? "34px" : `${settingsPaneWidth}px` }}
              >
                <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#25303F] bg-gradient-to-b from-[#1A212B] to-[#141A23] px-2 text-[10.5px] font-semibold text-[#C7D2DE]">
                  {!collapsedPanes.settings && <span className="truncate">Settings - hw_ila_0</span>}
                  <button
                    type="button"
                    onClick={() => setCollapsedPanes((p) => ({ ...p, settings: !p.settings }))}
                    className="rounded px-1 text-[10px] text-[#8B98A8] hover:bg-[#28313F] hover:text-white"
                    title={collapsedPanes.settings ? "Expand Settings" : "Collapse Settings"}
                  >
                    {collapsedPanes.settings ? "▸" : "▾"}
                  </button>
                </div>
                {!collapsedPanes.settings && (
                  <div className="grid flex-1 grid-cols-2 gap-2 overflow-auto p-2 text-[11px]">
                    <label className="flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                      Mode
                      <select
                        value={captureMode}
                        onChange={(e) => setCaptureMode(e.target.value as IlaCaptureMode)}
                        className="inst-input px-1.5 py-0.5 text-[10.5px]"
                      >
                        <option value="Basic">BASIC</option>
                        <option value="Immediate">IMMEDIATE</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                      Depth (Max {MAX_ILA_SAMPLES})
                      <select
                        value={clampedDepth}
                        onChange={(e) => setSampleDepth(Number.parseInt(e.target.value, 10))}
                        className="inst-input px-1.5 py-0.5 font-mono text-[10.5px]"
                      >
                        {SAMPLE_DEPTHS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="col-span-2 flex flex-col gap-0.5 text-[10px] font-medium text-[#8B98A8]">
                      <span>
                        Trigger Position:{" "}
                        <span className="font-mono text-[#7DD3FC]">{triggerPosPct}%</span>{" "}
                        <span className="font-mono text-[#64748B]">
                          (Pre {preTriggerSamples} / Post {postTriggerSamples})
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={triggerPosPct}
                        onChange={(e) => setTriggerPosPct(Number.parseInt(e.target.value, 10))}
                        className="cursor-pointer accent-[#0EA5E9]"
                      />
                    </label>
                  </div>
                )}
              </div>

              {!collapsedPanes.settings && (
                <ResizeSplitter
                  orientation="col"
                  onDelta={(d) => setSettingsPaneWidth((w) => w + d)}
                  title="Resize Settings / Status"
                />
              )}

              {/* Pane 3: Status - hw_ila_0 */}
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#0F1318]">
                <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#25303F] bg-gradient-to-b from-[#1A212B] to-[#141A23] px-2 text-[10.5px] font-semibold text-[#C7D2DE]">
                  {!collapsedPanes.status && <span className="truncate">Status - hw_ila_0</span>}
                  <button
                    type="button"
                    onClick={() => setCollapsedPanes((p) => ({ ...p, status: !p.status }))}
                    className="rounded px-1 text-[10px] text-[#8B98A8] hover:bg-[#28313F] hover:text-white"
                    title={collapsedPanes.status ? "Expand Status" : "Collapse Status"}
                  >
                    {collapsedPanes.status ? "▸" : "▾"}
                  </button>
                </div>
                {!collapsedPanes.status && (
                  <div className="flex-1 space-y-1.5 overflow-auto p-2 text-[10.5px]">
                    <div>
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Analyzer: </span>
                      <span className="font-semibold text-[#E6ECF2]">
                        {analyzerMode} · {statusBadgeText}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Target: </span>
                      <span className="font-medium text-[#CBD5E1]">
                        {targetLabel} ({connected ? "Connected" : esp32Detected ? "Detected" : "Offline"})
                      </span>
                    </div>
                    <div className="inst-readout rounded px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#CBD5E1]">
                      Samples: {ilaStatus === "Armed" && ilaProgress != null ? `${totalSamplesInWave} + ${ilaProgress}` : totalSamplesInWave}/{clampedDepth} · Trig #{triggerSampleIdx}
                    </div>
                    <div className="font-mono text-[10px] text-[#38BDF8]">Source: {dataSourceLabel}</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {bottomTab === "trigger" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                  Trigger Probe
                  <select
                    value={triggerProbe}
                    onChange={(e) => setTriggerProbe(e.target.value)}
                    className="inst-input w-44 px-2 py-1 font-mono text-[11px]"
                  >
                    {probeCatalog.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} ({p.width}b)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                  Operator
                  <select
                    value={triggerOp}
                    onChange={(e) => setTriggerOp(e.target.value as TriggerOp)}
                    className="inst-input w-44 px-2 py-1 text-[11px]"
                  >
                    <option value="RisingEdge">Rising Edge (0-&gt;1)</option>
                    <option value="FallingEdge">Falling Edge (1-&gt;0)</option>
                    <option value="AnyEdge">Any Edge (0-&gt;1 / 1-&gt;0)</option>
                    <option value="Equals">== (Equals)</option>
                    <option value="NotEquals">!= (Not Equals)</option>
                    <option value="GreaterOrEqual">&gt;= (Greater or Equal)</option>
                    <option value="LessOrEqual">&lt;= (Less or Equal)</option>
                  </select>
                </label>

                {(triggerOp === "Equals" ||
                  triggerOp === "NotEquals" ||
                  triggerOp === "GreaterOrEqual" ||
                  triggerOp === "LessOrEqual") && (
                  <>
                    <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                      Radix
                      <select
                        value={triggerRadix}
                        onChange={(e) => setTriggerRadix(e.target.value as WaveRadix)}
                        className="inst-input w-24 px-2 py-1 text-[11px]"
                      >
                        <option value="Hex">HEX</option>
                        <option value="Dec">DEC</option>
                        <option value="Bin">BIN</option>
                        <option value="Unsigned">UNSIGNED</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                      Compare Value
                      <input
                        type="text"
                        value={triggerValue}
                        onChange={(e) => setTriggerValue(e.target.value)}
                        className="inst-input w-28 px-2 py-1 font-mono text-[11px]"
                      />
                    </label>
                  </>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => onArmIla(buildIlaConfig("Basic"))}
                    className="inst-btn inst-btn-cyan px-3 py-1.5 text-[11px] font-semibold"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Trigger
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunImmediateIla(buildIlaConfig("Immediate"))}
                    className="inst-btn px-3 py-1.5 text-[11px] font-semibold text-[#7DD3FC]"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Immediate
                  </button>
                  <button
                    type="button"
                    disabled={!isHlaRunning}
                    onClick={() => onStopIla?.()}
                    className="inst-btn inst-btn-red px-3 py-1.5 text-[11px] font-semibold"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Stop
                  </button>
                  <button
                    type="button"
                    disabled={totalSamplesInWave === 0}
                    onClick={() => onClearHla?.()}
                    className="inst-btn px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="inst-well rounded px-3 py-2 text-[11px] text-[#94A3B8]">
                <ChevronRight className="mr-1 inline h-3 w-3 text-[#38BDF8]" />
                {connected
                  ? `Connected to ${targetLabel}. Arming hw_ila_0 will stream ${sampleDepth} samples (${preTriggerSamples} pre-trigger, ${postTriggerSamples} post-trigger).`
                  : `Target ${targetLabel} is currently disconnected. Use "Immediate" to capture simulated/forced probe activity immediately.`}
              </div>
            </div>
          )}

          {bottomTab === "settings" && (
            <div className="grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                Capture Mode
                <select
                  value={captureMode}
                  onChange={(e) => setCaptureMode(e.target.value as IlaCaptureMode)}
                  className="inst-input px-2 py-1 text-[11px]"
                >
                  <option value="Basic">BASIC (Wait for Trigger)</option>
                  <option value="Immediate">IMMEDIATE (Capture Now)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                Sample Depth
                <select
                  value={sampleDepth}
                  onChange={(e) => setSampleDepth(Number.parseInt(e.target.value, 10))}
                  className="inst-input px-2 py-1 font-mono text-[11px]"
                >
                  {SAMPLE_DEPTHS.map((d) => (
                    <option key={d} value={d}>
                      {d} samples
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                <span>
                  Trigger Position: <span className="font-mono text-[#7DD3FC]">{triggerPosPct}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={triggerPosPct}
                  onChange={(e) => setTriggerPosPct(Number.parseInt(e.target.value, 10))}
                  className="cursor-pointer accent-[#0EA5E9]"
                />
                <span className="font-mono text-[10px] tabular-nums text-[#64748B]">
                  Pre: {preTriggerSamples} / Post: {postTriggerSamples}
                </span>
              </label>

              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                Timescale
                <select
                  value={simConfig.timescale}
                  onChange={(e) => onChangeSimConfig({ ...simConfig, timescale: e.target.value })}
                  className="inst-input px-2 py-1 text-[11px]"
                >
                  {TIMESCALES.map((ts) => (
                    <option key={ts} value={ts}>
                      {ts}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                Default Period ({simConfig.timescale})
                <input
                  type="number"
                  min={1}
                  value={simConfig.default_period}
                  onChange={(e) =>
                    onChangeSimConfig({
                      ...simConfig,
                      default_period: Math.max(1, Number.parseInt(e.target.value || "10", 10) || 10),
                    })
                  }
                  className="inst-input px-2 py-1 font-mono text-[11px] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-[10.5px] font-medium text-[#8B98A8]">
                Capture Duration ({simConfig.timescale})
                <input
                  type="number"
                  min={10}
                  value={simConfig.duration}
                  onChange={(e) =>
                    onChangeSimConfig({
                      ...simConfig,
                      duration: Math.max(10, Number.parseInt(e.target.value || "200", 10) || 200),
                    })
                  }
                  className="inst-input px-2 py-1 font-mono text-[11px] tabular-nums"
                />
              </label>
            </div>
          )}

          {bottomTab === "status" && (
            <div className="grid max-w-3xl grid-cols-1 gap-2.5 text-[11px] sm:grid-cols-2">
              <div className="inst-readout rounded p-2.5">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Analyzer Mode &amp; Core State</div>
                <div className="mt-1 font-semibold text-[#E6ECF2]">
                  {analyzerMode === "HLA"
                    ? "HLA (Hardware CXXRTL Ring Buffer)"
                    : "VLA (Virtual / Software Simulation)"}{" "}
                  · {statusBadgeText}
                </div>
              </div>
              <div className="inst-readout rounded p-2.5">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Active Hardware Target</div>
                <div className="mt-1 font-semibold text-[#E6ECF2]">
                  {targetLabel} {connected ? "(Connected)" : esp32Detected ? "(Detected)" : "(Offline)"}
                </div>
              </div>
              <div className="inst-readout rounded p-2.5">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Captured Samples / Trigger Index (Max {MAX_ILA_SAMPLES})</div>
                <div className="mt-1 font-mono tabular-nums text-[#CBD5E1]">
                  {Math.min(MAX_ILA_SAMPLES, totalSamplesInWave)} / {clampedDepth} samples @ Trigger #{Math.min(clampedDepth - 1, triggerSampleIdx)} ({triggerPosPct}%)
                </div>
              </div>
              <div className="inst-readout rounded p-2.5">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">Waveform Data Source</div>
                <div className="mt-1 font-mono font-semibold text-[#38BDF8]">{dataSourceLabel}</div>
              </div>
            </div>
          )}

          {bottomTab === "forces" && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setForceModal({ open: true, signal: "sysclk", width: 1, tab: "clock" })}
                    className="inst-btn inst-btn-cyan px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Force
                  </button>
                  <button
                    type="button"
                    disabled={simConfig.forces.length === 0}
                    onClick={releaseAllForces}
                    className="inst-btn px-2.5 py-1 text-[11px] font-medium text-[#FCA5A5] hover:border-[#EF4444]/60"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Release All
                  </button>
                </div>
                <button
                  type="button"
                  disabled={simBusy || simConfig.forces.length === 0}
                  onClick={() => onSimulateForces(simConfig)}
                  className="inst-btn inst-btn-green px-3 py-1 text-[11px] font-semibold"
                >
                  <Play className="h-3 w-3" />
                  Apply &amp; Simulate Forces
                </button>
              </div>

              {simConfig.forces.length === 0 ? (
                <div className="inst-well rounded border-dashed border-[#2F3B4C] py-5 text-center text-[11px] text-[#64748B]">
                  No active forces. Right-click any signal in the Waveform Viewer or click{" "}
                  <strong className="text-[#CBD5E1]">+ Add Force</strong> to attach a Constant, Clock, Pulse, or Pattern stimulus.
                </div>
              ) : (
                <div className="inst-well overflow-hidden rounded">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-[#25303F] bg-[#141A23] text-[9.5px] font-bold uppercase tracking-wider text-[#7D8C9F]">
                        <th className="px-2.5 py-1">Signal</th>
                        <th className="px-2.5 py-1">Width</th>
                        <th className="px-2.5 py-1">Type</th>
                        <th className="px-2.5 py-1">Stimulus Details</th>
                        <th className="px-2.5 py-1 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#171E28]">
                      {simConfig.forces.map((f) => (
                        <tr key={f.signal} className="hover:bg-[#131A24]">
                          <td className="px-2.5 py-1 font-mono font-semibold text-[#E6ECF2]">{f.signal}</td>
                          <td className="px-2.5 py-1 font-mono tabular-nums text-[#8B98A8]">{f.width}b</td>
                          <td className="px-2.5 py-1">
                            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#FCD34D]">
                              {f.spec.type}
                            </span>
                          </td>
                          <td className="px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
                            {f.spec.type === "Constant" ? (
                              <div className="flex items-center gap-2">
                                <select
                                  value={f.spec.value.toUpperCase()}
                                  onChange={(e) => handleQuickConstantChange(f.signal, f.width, e.target.value)}
                                  className="inst-input px-1.5 py-0.5 font-mono text-[10px]"
                                >
                                  <option value="">None (Release)</option>
                                  {getQuickConstantOptions(f.width).map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                <span className="text-[#7D8C9F]">
                                  {formatForceSummary(f.spec, simConfig.timescale)}
                                </span>
                              </div>
                            ) : (
                              formatForceSummary(f.spec, simConfig.timescale)
                            )}
                          </td>
                          <td className="px-2.5 py-1 text-right">
                            <button
                              type="button"
                              onClick={() => releaseForce(f.signal)}
                              className="inst-btn px-1.5 py-0.5 text-[10px] font-medium text-[#FCA5A5] hover:border-[#EF4444]/60"
                            >
                              <Trash2 className="h-3 w-3" />
                              Release
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right-click Vivado Context Menu (Signal Row or Waveform Canvas) */}
      {ctxMenu && (
        <VivadoContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          title={
            ctxMenu.kind === "canvas"
              ? `${ctxMenu.signal} @ ${ctxMenu.clickedTime}${waveform?.timescale ?? simConfig.timescale} (= ${ctxMenu.clickedVal})`
              : `${ctxMenu.signal} (${ctxMenu.width}b)`
          }
          items={ctxItems}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {/* Force Constant / Clock / Pattern Modal */}
      <ForceModal
        open={forceModal.open}
        initialSignal={forceModal.signal}
        initialWidth={forceModal.width}
        initialTab={forceModal.tab}
        timescale={simConfig.timescale}
        defaultPeriod={simConfig.default_period}
        onClose={() => setForceModal((m) => ({ ...m, open: false }))}
        onApplyForce={(force) => {
          upsertForce(force);
          setSelectedProbes((prev) =>
            prev.includes(force.signal) ? prev : [...prev, force.signal]
          );
        }}
      />
    </div>
  );
}
