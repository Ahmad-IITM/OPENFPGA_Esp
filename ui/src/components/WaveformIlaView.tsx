import { useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronRight,
  Crosshair,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings2,
  Sliders,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from "lucide-react";
import type {
  EspModelId,
  ForceSpec,
  IlaCaptureMode,
  IlaConfig,
  IlaStatus,
  IlaTriggerCondition,
  SignalForce,
  SimulationConfig,
  TargetMode,
  DeviceTelemetryFrame,
  WaveRadix,
  WaveSignal,
  WaveformData,
} from "../types";
import { VivadoContextMenu, type ContextMenuItem } from "./VivadoContextMenu";
import { ForceModal, type ForceTab } from "./ForceModal";

export interface ProbeOption {
  name: string;
  width: number;
}

interface WaveformIlaViewProps {
  waveform: WaveformData | null;
  waveformSource: "sim" | "ila" | "stimulus" | null;
  ilaStatus: IlaStatus;
  connected: boolean;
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
  onForceVlaInputs: (mask: number) => void;
  onRunSim: () => void;
  simBusy: boolean;
}

type BottomTab = "trigger" | "settings" | "status" | "forces";
type TriggerOp = "RisingEdge" | "FallingEdge" | "AnyEdge" | "Equals" | "NotEquals" | "GreaterOrEqual" | "LessOrEqual";

const TIMESCALES = ["1fs", "10fs", "100fs", "1ps", "10ps", "100ps", "1ns", "10ns", "100ns", "1us", "1ms"];
const SAMPLE_DEPTHS = [128, 256, 512, 1024, 2048, 4096, 8192];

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

function formatSignalValue(raw: string, width: number, radix: WaveRadix): string {
  if (!raw) return width > 1 ? `${width}'b0` : "0";
  if (raw.includes("x") || raw.includes("X") || raw.includes("z") || raw.includes("Z")) {
    return raw;
  }
  const num = parseNumericVal(raw);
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

export function WaveformIlaView({
  waveform,
  waveformSource,
  ilaStatus,
  connected,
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
  onForceVlaInputs,
  onRunSim,
  simBusy,
}: WaveformIlaViewProps) {
  const probeCatalog = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of DEFAULT_PROBES) map.set(p.name, p.width);
    for (const p of availableProbes ?? []) map.set(p.name, p.width);
    for (const s of waveform?.signals ?? []) map.set(s.name, s.width);
    for (const f of simConfig.forces) map.set(f.signal, f.width);
    return Array.from(map.entries()).map(([name, width]) => ({ name, width }));
  }, [availableProbes, waveform, simConfig.forces]);

  const [selectedProbes, setSelectedProbes] = useState<string[]>([
    "sysclk",
    "sw[0]",
    "btn[0]",
    "ld[0]",
    "ld[1]",
    "cnt[7:0]",
  ]);
  const [probePickerOpen, setProbePickerOpen] = useState(false);
  const [customProbeName, setCustomProbeName] = useState("");

  // Per-signal radix overrides
  const [radixMap, setRadixMap] = useState<Record<string, WaveRadix>>({});

  // Trigger setup state
  const [triggerProbe, setTriggerProbe] = useState("ld[0]");
  const [triggerOp, setTriggerOp] = useState<TriggerOp>("RisingEdge");
  const [triggerRadix, setTriggerRadix] = useState<WaveRadix>("Hex");
  const [triggerValue, setTriggerValue] = useState("1");

  // ILA settings state
  const [captureMode, setCaptureMode] = useState<IlaCaptureMode>("Basic");
  const [sampleDepth, setSampleDepth] = useState(256);
  const [triggerPosPct, setTriggerPosPct] = useState(25);

  // Bottom tab
  const [bottomTab, setBottomTab] = useState<BottomTab>("trigger");

  // Zoom & cursor
  const [zoom, setZoom] = useState(1);
  const [cursorTime, setCursorTime] = useState<number>(0);

  // Context menu & Force modal
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; signal: string; width: number } | null>(null);
  const [forceModal, setForceModal] = useState<{ open: boolean; signal: string; width: number; tab: ForceTab }>({
    open: false,
    signal: "sysclk",
    width: 1,
    tab: "constant",
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const preTriggerSamples = Math.max(0, Math.min(sampleDepth - 1, Math.round((sampleDepth * triggerPosPct) / 100)));
  const postTriggerSamples = Math.max(1, sampleDepth - preTriggerSamples);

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
      sample_depth: sampleDepth,
      pre_trigger_samples: preTriggerSamples,
      capture_mode: overrideMode ?? captureMode,
    };
  };

  const endTime = Math.max(10, waveform?.end_time ?? simConfig.duration);
  const triggerTime = Math.round((endTime * triggerPosPct) / 100);
  const basePxPerUnit = 3.2 * zoom;
  const svgWidth = Math.max(540, Math.round(endTime * basePxPerUnit) + 40);
  const rowHeight = 28;
  const rulerHeight = 24;

  const visibleSignals: WaveSignal[] = useMemo(() => {
    if (!waveform) return [];
    if (selectedProbes.length === 0) return waveform.signals;
    const filtered = waveform.signals.filter((s) => selectedProbes.includes(s.name));
    return filtered.length > 0 ? filtered : waveform.signals;
  }, [waveform, selectedProbes]);

  const forceBySignal = useMemo(() => {
    const map = new Map<string, SignalForce>();
    for (const f of simConfig.forces) map.set(f.signal, f);
    return map;
  }, [simConfig.forces]);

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
    return Math.max(1, Math.round(endTime / Math.max(1, simConfig.default_period)) + 1);
  }, [waveform, endTime, simConfig.default_period]);

  const cursorSampleIdx = Math.round(cursorTime / Math.max(1, simConfig.default_period));
  const triggerSampleIdx = Math.round(triggerTime / Math.max(1, simConfig.default_period));

  const targetLabel =
    targetMode === "real_fpga"
      ? "Real FPGA (JTAG)"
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
    ilaStatus === "Armed"
      ? "Armed — Waiting for Trigger"
      : ilaStatus === "Triggered"
      ? "Triggered — Capture Complete"
      : waveform
      ? "Idle — Capture Ready"
      : "No Capture";

  const openContextForSignal = (e: React.MouseEvent, signal: string, width: number) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, signal, width });
  };

  const ctxItems: ContextMenuItem[] = ctxMenu
    ? [
        {
          id: "force-const",
          label: "Force Constant...",
          shortcut: "C",
          onClick: () =>
            setForceModal({ open: true, signal: ctxMenu.signal, width: ctxMenu.width, tab: "constant" }),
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
          label: "Release Force",
          disabled: !forceBySignal.has(ctxMenu.signal),
          danger: true,
          onClick: () => releaseForce(ctxMenu.signal),
        },
        {
          id: "set-trig",
          label: "Set as Trigger Probe",
          dividerBefore: true,
          onClick: () => {
            setTriggerProbe(ctxMenu.signal);
            setBottomTab("trigger");
          },
        },
        {
          id: "remove-probe",
          label: "Hide Probe from View",
          onClick: () =>
            setSelectedProbes((prev) => prev.filter((p) => p !== ctxMenu.signal)),
        },
      ]
    : [];

  return (
    <div className="flex h-full flex-col bg-[#FFFFFF] text-[12px] text-[#1E1E1E] select-none">
      {/* Top Timing & Waveform Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C8CDD2] bg-[#F0F0F0] px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 font-semibold text-[#1E1E1E]">
            <Activity className="h-3.5 w-3.5 text-[#0066B8]" />
            <span>ILA / VLA Waveform</span>
          </div>

          <div className="h-4 w-px bg-[#C8CDD2]" />

          {/* Timescale / Period / Duration */}
          <label className="flex items-center gap-1 text-[11px] text-[#555]">
            Timescale
            <select
              value={simConfig.timescale}
              onChange={(e) => onChangeSimConfig({ ...simConfig, timescale: e.target.value })}
              className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[11px] text-[#1E1E1E]"
            >
              {TIMESCALES.map((ts) => (
                <option key={ts} value={ts}>
                  {ts}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1 text-[11px] text-[#555]">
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
              className="w-14 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E]"
            />
          </label>

          <label className="flex items-center gap-1 text-[11px] text-[#555]">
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
              className="w-16 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E]"
            />
          </label>

          {/* Probe Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProbePickerOpen((o) => !o)}
              className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E8F1FB]"
            >
              <Plus className="h-3 w-3 text-[#0066B8]" />
              Probes ({selectedProbes.length})
            </button>
            {probePickerOpen && (
              <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded border border-[#B6BCC2] bg-white p-2 shadow-lg">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#1E1E1E]">
                  <span>Select Waveform Probes</span>
                  <button
                    type="button"
                    onClick={() => setProbePickerOpen(false)}
                    className="text-[10px] text-[#0066B8] hover:underline"
                  >
                    Done
                  </button>
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto border-y border-[#E6E8EB] py-1">
                  {probeCatalog.map((p) => {
                    const checked = selectedProbes.includes(p.name);
                    return (
                      <label
                        key={p.name}
                        className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 text-[11px] hover:bg-[#F5F7FA]"
                      >
                        <span className="flex items-center gap-1.5 font-mono">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedProbes((prev) => [...prev, p.name]);
                              else setSelectedProbes((prev) => prev.filter((x) => x !== p.name));
                            }}
                          />
                          {p.name}
                        </span>
                        <span className="text-[10px] text-[#777]">{p.width}b</span>
                      </label>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex gap-1">
                  <input
                    type="text"
                    value={customProbeName}
                    onChange={(e) => setCustomProbeName(e.target.value)}
                    placeholder="Custom signal..."
                    className="flex-1 rounded border border-[#C8CDD2] px-1.5 py-0.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = customProbeName.trim();
                      if (trimmed && !selectedProbes.includes(trimmed)) {
                        setSelectedProbes((prev) => [...prev, trimmed]);
                        setCustomProbeName("");
                      }
                    }}
                    className="rounded bg-[#0066B8] px-2 py-0.5 text-[11px] text-white hover:bg-[#005299]"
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
            <div className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[10px] font-mono">
              <span className="text-[#555]">OUT</span>
              <span className="font-semibold text-[#0B6A0B]">
                0x{telemetry.outputs_mask.toString(16).toUpperCase().padStart(4, "0")}
              </span>
              <span className="text-[#C8CDD2]">|</span>
              <span className="text-[#555]">IN</span>
              <span className="font-semibold text-[#0066B8]">
                0x{virtualInputsMask.toString(16).toUpperCase().padStart(4, "0")}
              </span>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onForceVlaInputs(virtualInputsMask ^ 0x01)}
                className="ml-1 rounded border border-[#C8CDD2] bg-[#F5F7FA] px-1 hover:bg-[#E8F1FB] disabled:opacity-40"
                title="Toggle Virtual SW0"
              >
                SW0
              </button>
              <button
                type="button"
                disabled={!connected}
                onClick={() => onForceVlaInputs(virtualInputsMask ^ 0x04)}
                className="rounded border border-[#C8CDD2] bg-[#F5F7FA] px-1 hover:bg-[#E8F1FB] disabled:opacity-40"
                title="Toggle Virtual BTN0"
              >
                BTN0
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => jumpToTime(triggerTime)}
            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#B45309] hover:bg-[#FEF3C7]"
            title="Jump to Trigger (T)"
          >
            Jump T
          </button>
          <button
            type="button"
            onClick={() => jumpToTime(cursorTime)}
            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#0066B8] hover:bg-[#E8F1FB]"
            title="Jump to Cursor (C)"
          >
            Jump C
          </button>

          <div className="flex items-center rounded border border-[#C8CDD2] bg-white">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(8, z * 1.4))}
              className="p-1 hover:bg-[#F0F0F0]"
              title="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z / 1.4))}
              className="border-x border-[#C8CDD2] p-1 hover:bg-[#F0F0F0]"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="p-1 hover:bg-[#F0F0F0]"
              title="Zoom Fit"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSimulateForces(simConfig)}
            disabled={simBusy || simConfig.forces.length === 0}
            className="flex items-center gap-1 rounded border border-[#0066B8] bg-[#E8F1FB] px-2 py-0.5 text-[11px] font-semibold text-[#005299] hover:bg-[#D5E6FA] disabled:opacity-45"
            title="Simulate using active Forces / Stimulus"
          >
            <Zap className="h-3 w-3" />
            Simulate Forces ({simConfig.forces.length})
          </button>
        </div>
      </div>

      {/* Cursor & Trigger Live Readout Strip */}
      <div className="flex items-center justify-between border-b border-[#D8DCE0] bg-[#F8F9FA] px-3 py-1 text-[11px]">
        <div className="flex items-center gap-4 font-mono">
          <span className="flex items-center gap-1 text-[#0066B8]">
            <Crosshair className="h-3 w-3" />
            <strong>C:</strong> Sample #{cursorSampleIdx} ({cursorTime} {waveform?.timescale ?? simConfig.timescale})
          </span>
          <span className="text-[#B45309]">
            <strong>T:</strong> Sample #{triggerSampleIdx} ({triggerTime} {waveform?.timescale ?? simConfig.timescale})
          </span>
          <span className="text-[#555]">
            <strong>Δt:</strong> {cursorTime - triggerTime >= 0 ? "+" : ""}
            {cursorTime - triggerTime} {waveform?.timescale ?? simConfig.timescale}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="rounded bg-[#E6E8EB] px-1.5 py-0.5 font-medium text-[#333]">{targetLabel}</span>
          <span
            className={`rounded px-1.5 py-0.5 font-medium ${
              ilaStatus === "Armed"
                ? "bg-[#FEF3C7] text-[#B45309]"
                : ilaStatus === "Triggered"
                ? "bg-[#DCFCE7] text-[#15803D]"
                : "bg-[#E8F1FB] text-[#0066B8]"
            }`}
          >
            {statusBadgeText}
          </span>
        </div>
      </div>

      {/* Primary Waveform Viewer Pane */}
      <div className="flex min-h-0 flex-1 overflow-hidden border-b border-[#C8CDD2]">
        {!waveform || visibleSignals.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-[#FFFFFF] p-6 text-center">
            <Activity className="h-8 w-8 text-[#9BA3AC]" />
            <div className="text-[13px] font-semibold text-[#1E1E1E]">No ILA Capture or Simulation Waveform Loaded</div>
            <div className="max-w-md text-[11px] text-[#555]">
              Right-click signals in the Forces tab or click <strong>Run Trigger Immediate</strong> /{" "}
              <strong>Run Simulation</strong> to capture or generate a live timing diagram.
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onRunImmediateIla(buildIlaConfig("Immediate"))}
                className="flex items-center gap-1.5 rounded bg-[#0066B8] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#005299]"
              >
                <Zap className="h-3.5 w-3.5" />
                Run Trigger Immediate
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={onRunSim}
                className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-[#F5F7FA] px-3 py-1.5 text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 text-[#0B6A0B]" />
                {simBusy ? "Simulating..." : "Run Simulation"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setBottomTab("forces");
                  setForceModal({ open: true, signal: "sysclk", width: 1, tab: "clock" });
                }}
                className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-white px-3 py-1.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#F5F7FA]"
              >
                <Plus className="h-3.5 w-3.5 text-[#0066B8]" />
                Add Force / Clock
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Left Signal Table */}
            <div className="w-[410px] shrink-0 overflow-y-auto border-r border-[#C8CDD2] bg-[#FAFAFA]">
              <div
                className="grid grid-cols-[1fr_32px_78px_56px_64px_64px] items-center border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 text-[10px] font-semibold uppercase tracking-wide text-[#444]"
                style={{ height: `${rulerHeight}px` }}
              >
                <span>Signal</span>
                <span className="text-center">W</span>
                <span>Force</span>
                <span>Radix</span>
                <span className="text-right text-[#0066B8]">@ C</span>
                <span className="text-right text-[#B45309]">@ T</span>
              </div>

              {visibleSignals.map((sig) => {
                const activeForce = forceBySignal.get(sig.name);
                const effRadix = radixMap[sig.name] ?? sig.radix;
                const cVal = formatSignalValue(valueAtTime(sig, cursorTime), sig.width, effRadix);
                const tVal = formatSignalValue(valueAtTime(sig, triggerTime), sig.width, effRadix);

                return (
                  <div
                    key={sig.id || sig.name}
                    onContextMenu={(e) => openContextForSignal(e, sig.name, sig.width)}
                    className="grid grid-cols-[1fr_32px_78px_56px_64px_64px] items-center border-b border-[#EAEDF0] px-2 text-[11px] hover:bg-[#E8F1FB]"
                    style={{ height: `${rowHeight}px` }}
                    title="Right-click to Force Constant, Force Clock, or Release Force"
                  >
                    <span className="truncate font-mono font-medium text-[#1E1E1E]">{sig.name}</span>
                    <span className="text-center font-mono text-[10px] text-[#666]">{sig.width}</span>
                    <span className="truncate">
                      {activeForce ? (
                        <span className="inline-block rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[9px] font-semibold text-[#B45309]">
                          {formatForceBadge(activeForce.spec)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#999]">—</span>
                      )}
                    </span>
                    <select
                      value={effRadix}
                      onChange={(e) =>
                        setRadixMap((prev) => ({ ...prev, [sig.name]: e.target.value as WaveRadix }))
                      }
                      className="rounded border border-[#D0D5DA] bg-white px-0.5 py-0 text-[10px] text-[#333]"
                    >
                      <option value="Hex">HEX</option>
                      <option value="Dec">DEC</option>
                      <option value="Bin">BIN</option>
                      <option value="Unsigned">UNS</option>
                    </select>
                    <span className="truncate text-right font-mono text-[10px] font-semibold text-[#0066B8]">
                      {cVal}
                    </span>
                    <span className="truncate text-right font-mono text-[10px] text-[#B45309]">{tVal}</span>
                  </div>
                );
              })}
            </div>

            {/* Right SVG Waveform Canvas */}
            <div ref={scrollContainerRef} className="min-w-0 flex-1 overflow-auto bg-[#FFFFFF]">
              <svg
                width={svgWidth}
                height={rulerHeight + visibleSignals.length * rowHeight + 8}
                onClick={handleSvgClick}
                className="block cursor-crosshair"
              >
                {/* Ruler Background */}
                <rect x={0} y={0} width={svgWidth} height={rulerHeight} fill="#F4F6F8" />
                <line x1={0} y1={rulerHeight} x2={svgWidth} y2={rulerHeight} stroke="#C8CDD2" />

                {/* Time Ticks */}
                {(() => {
                  const step = Math.max(5, Math.ceil(endTime / 12 / 5) * 5);
                  const ticks: number[] = [];
                  for (let t = 0; t <= endTime; t += step) ticks.push(t);
                  return ticks.map((t) => {
                    const x = 8 + t * basePxPerUnit;
                    return (
                      <g key={t}>
                        <line x1={x} y1={rulerHeight - 6} x2={x} y2={rulerHeight} stroke="#888" />
                        <line
                          x1={x}
                          y1={rulerHeight}
                          x2={x}
                          y2={rulerHeight + visibleSignals.length * rowHeight}
                          stroke="#F1F3F5"
                        />
                        <text x={x + 2} y={14} fontSize={10} fill="#555" fontFamily="monospace">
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
                  const yHigh = yTop + 6;
                  const yLow = yTop + rowHeight - 6;
                  const yMid = (yHigh + yLow) / 2;
                  const effRadix = radixMap[sig.name] ?? sig.radix;
                  const transitions = sig.transitions.length > 0 ? sig.transitions : [[0, "0"] as [number, string]];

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
                        <line
                          x1={0}
                          y1={yTop + rowHeight}
                          x2={svgWidth}
                          y2={yTop + rowHeight}
                          stroke="#F0F2F4"
                        />
                        <polyline fill="none" stroke="#0B6A0B" strokeWidth={1.6} points={points.join(" ")} />
                      </g>
                    );
                  }

                  // Multi-bit bus
                  return (
                    <g key={sig.id || sig.name}>
                      <line
                        x1={0}
                        y1={yTop + rowHeight}
                        x2={svgWidth}
                        y2={yTop + rowHeight}
                        stroke="#F0F2F4"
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
                            <polygon points={poly} fill="#EDF5FC" stroke="#0066B8" strokeWidth={1.2} />
                            {x2 - x1 > 28 && (
                              <text
                                x={(x1 + x2) / 2}
                                y={yMid + 3.5}
                                textAnchor="middle"
                                fontSize={10}
                                fontFamily="monospace"
                                fill="#004480"
                              >
                                {label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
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
                        stroke="#D97706"
                        strokeWidth={1.5}
                        strokeDasharray="4 2"
                      />
                      <rect x={tx - 7} y={1} width={14} height={13} rx={2} fill="#D97706" />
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
                        stroke="#0066B8"
                        strokeWidth={1.5}
                      />
                      <rect x={cx - 7} y={1} width={14} height={13} rx={2} fill="#0066B8" />
                      <text x={cx} y={11} textAnchor="middle" fontSize={9} fontWeight="bold" fill="#FFFFFF">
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

      {/* Bottom 4-Tab ILA / Forces Dashboard */}
      <div className="flex h-[210px] shrink-0 flex-col bg-[#F5F6F7]">
        <div className="flex items-center border-b border-[#C8CDD2] bg-[#E6E8EB] px-2">
          {(
            [
              { id: "trigger", label: "Trigger Setup - hw_ila_0", icon: Radio },
              { id: "settings", label: "Settings - hw_ila_0", icon: Settings2 },
              { id: "status", label: "Status - hw_ila_0", icon: Sliders },
              { id: "forces", label: `Forces / Stimulus (${simConfig.forces.length})`, icon: Zap },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = bottomTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBottomTab(tab.id)}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "border-[#0066B8] bg-white text-[#0066B8]"
                    : "border-transparent text-[#444] hover:bg-[#ECEEF0]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-white p-3">
          {bottomTab === "trigger" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                  Trigger Probe
                  <select
                    value={triggerProbe}
                    onChange={(e) => setTriggerProbe(e.target.value)}
                    className="w-44 rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                  >
                    {probeCatalog.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} ({p.width}b)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                  Operator
                  <select
                    value={triggerOp}
                    onChange={(e) => setTriggerOp(e.target.value as TriggerOp)}
                    className="w-44 rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px]"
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
                    <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                      Radix
                      <select
                        value={triggerRadix}
                        onChange={(e) => setTriggerRadix(e.target.value as WaveRadix)}
                        className="w-24 rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="Hex">HEX</option>
                        <option value="Dec">DEC</option>
                        <option value="Bin">BIN</option>
                        <option value="Unsigned">UNSIGNED</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                      Compare Value
                      <input
                        type="text"
                        value={triggerValue}
                        onChange={(e) => setTriggerValue(e.target.value)}
                        className="w-28 rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                      />
                    </label>
                  </>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => onArmIla(buildIlaConfig("Basic"))}
                    className="flex items-center gap-1.5 rounded bg-[#0066B8] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#005299] disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Trigger
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunImmediateIla(buildIlaConfig("Immediate"))}
                    className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#E8F1FB] px-3 py-1.5 text-[11px] font-semibold text-[#005299] hover:bg-[#D5E6FA]"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Run Trigger Immediate
                  </button>
                </div>
              </div>

              <div className="rounded border border-[#E6E8EB] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#555]">
                <ChevronRight className="mr-1 inline h-3 w-3 text-[#0066B8]" />
                {connected
                  ? `Connected to ${targetLabel}. Arming hw_ila_0 will stream ${sampleDepth} samples (${preTriggerSamples} pre-trigger, ${postTriggerSamples} post-trigger).`
                  : `Target ${targetLabel} is currently disconnected. Use "Run Trigger Immediate" to capture simulated/forced probe activity immediately.`}
              </div>
            </div>
          )}

          {bottomTab === "settings" && (
            <div className="grid max-w-3xl grid-cols-3 gap-4">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                Capture Mode
                <select
                  value={captureMode}
                  onChange={(e) => setCaptureMode(e.target.value as IlaCaptureMode)}
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px]"
                >
                  <option value="Basic">BASIC (Wait for Trigger)</option>
                  <option value="Immediate">IMMEDIATE (Capture Now)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                Sample Depth
                <select
                  value={sampleDepth}
                  onChange={(e) => setSampleDepth(Number.parseInt(e.target.value, 10))}
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                >
                  {SAMPLE_DEPTHS.map((d) => (
                    <option key={d} value={d}>
                      {d} samples
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                Trigger Position: {triggerPosPct}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={triggerPosPct}
                  onChange={(e) => setTriggerPosPct(Number.parseInt(e.target.value, 10))}
                  className="accent-[#0066B8]"
                />
                <span className="font-mono text-[10px] text-[#666]">
                  Pre: {preTriggerSamples} / Post: {postTriggerSamples}
                </span>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
                Timescale
                <select
                  value={simConfig.timescale}
                  onChange={(e) => onChangeSimConfig({ ...simConfig, timescale: e.target.value })}
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px]"
                >
                  {TIMESCALES.map((ts) => (
                    <option key={ts} value={ts}>
                      {ts}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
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
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[#444]">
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
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                />
              </label>
            </div>
          )}

          {bottomTab === "status" && (
            <div className="grid max-w-3xl grid-cols-2 gap-3 text-[11px]">
              <div className="rounded border border-[#E6E8EB] bg-[#FAFAFA] p-2.5">
                <div className="text-[10px] font-semibold uppercase text-[#666]">Core State (hw_ila_0)</div>
                <div className="mt-1 font-semibold text-[#1E1E1E]">{statusBadgeText}</div>
              </div>
              <div className="rounded border border-[#E6E8EB] bg-[#FAFAFA] p-2.5">
                <div className="text-[10px] font-semibold uppercase text-[#666]">Active Hardware Target</div>
                <div className="mt-1 font-semibold text-[#1E1E1E]">
                  {targetLabel} {connected ? "(Connected)" : "(Offline)"}
                </div>
              </div>
              <div className="rounded border border-[#E6E8EB] bg-[#FAFAFA] p-2.5">
                <div className="text-[10px] font-semibold uppercase text-[#666]">Captured Samples / Trigger Index</div>
                <div className="mt-1 font-mono text-[#1E1E1E]">
                  {totalSamplesInWave} samples @ Trigger #{triggerSampleIdx} ({triggerPosPct}%)
                </div>
              </div>
              <div className="rounded border border-[#E6E8EB] bg-[#FAFAFA] p-2.5">
                <div className="text-[10px] font-semibold uppercase text-[#666]">Waveform Data Source</div>
                <div className="mt-1 font-semibold text-[#0066B8]">{dataSourceLabel}</div>
              </div>
            </div>
          )}

          {bottomTab === "forces" && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setForceModal({ open: true, signal: "sysclk", width: 1, tab: "clock" })}
                    className="flex items-center gap-1 rounded bg-[#0066B8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#005299]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Force
                  </button>
                  <button
                    type="button"
                    disabled={simConfig.forces.length === 0}
                    onClick={releaseAllForces}
                    className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-45"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Release All Forces
                  </button>
                </div>
                <button
                  type="button"
                  disabled={simBusy || simConfig.forces.length === 0}
                  onClick={() => onSimulateForces(simConfig)}
                  className="flex items-center gap-1.5 rounded border border-[#0B6A0B] bg-[#DCFCE7] px-3 py-1 text-[11px] font-semibold text-[#15803D] hover:bg-[#BBF7D0] disabled:opacity-45"
                >
                  <Play className="h-3 w-3" />
                  Apply &amp; Simulate Forces
                </button>
              </div>

              {simConfig.forces.length === 0 ? (
                <div className="rounded border border-dashed border-[#C8CDD2] py-5 text-center text-[11px] text-[#666]">
                  No active forces. Right-click any signal in the Waveform Viewer or click <strong>+ Add Force</strong> to
                  attach a Constant, Clock, Pulse, or Pattern stimulus.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-[#C8CDD2] bg-[#F4F6F8] text-[10px] uppercase text-[#555]">
                      <th className="px-2 py-1">Signal</th>
                      <th className="px-2 py-1">Width</th>
                      <th className="px-2 py-1">Type</th>
                      <th className="px-2 py-1">Stimulus Details</th>
                      <th className="px-2 py-1 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simConfig.forces.map((f) => (
                      <tr key={f.signal} className="border-b border-[#EAEDF0] hover:bg-[#F9FAFB]">
                        <td className="px-2 py-1 font-mono font-semibold text-[#1E1E1E]">{f.signal}</td>
                        <td className="px-2 py-1 font-mono text-[#555]">{f.width}b</td>
                        <td className="px-2 py-1">
                          <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B45309]">
                            {f.spec.type}
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono text-[10px] text-[#444]">
                          {formatForceSummary(f.spec, simConfig.timescale)}
                        </td>
                        <td className="px-2 py-1 text-right">
                          <button
                            type="button"
                            onClick={() => releaseForce(f.signal)}
                            className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Release
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right-click Vivado Context Menu */}
      {ctxMenu && (
        <VivadoContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          title={`${ctxMenu.signal} (${ctxMenu.width}b)`}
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
          if (!selectedProbes.includes(force.signal)) {
            setSelectedProbes((prev) => [...prev, force.signal]);
          }
        }}
      />
    </div>
  );
}
