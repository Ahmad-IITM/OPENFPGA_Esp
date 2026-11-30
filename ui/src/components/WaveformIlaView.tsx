import { useMemo, useState } from "react";
import {
  Activity,
  Maximize2,
  Play,
  Radio,
  StepForward,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  DeviceTelemetryFrame,
  IlaConfig,
  IlaStatus,
  IlaTriggerCondition,
  WaveRadix,
  WaveSignal,
  WaveformData,
} from "../types";

interface WaveformIlaViewProps {
  waveform: WaveformData | null;
  waveformSource: "sim" | "ila" | null;
  ilaStatus: IlaStatus;
  connected: boolean;
  telemetry: DeviceTelemetryFrame | null;
  virtualInputsMask: number;
  onArmIla: (config: IlaConfig) => void;
  onForceVlaInputs: (nextMask: number, clockControl: number) => void;
  onRunSim: () => void;
  simBusy: boolean;
}

const ILA_PROBE_SIGNALS = [
  "ld[0]",
  "ld[1]",
  "ld[2]",
  "ld[3]",
  "ld[3:0]",
  "ld4_r",
  "ld4_g",
  "ld4_b",
  "sw[0]",
  "sw[1]",
  "btn[0]",
  "outputs_mask",
];

function formatValue(raw: string, radix: WaveRadix): string {
  if (!raw) return "-";
  if (raw.includes("x") || raw.includes("z") || raw.includes("X") || raw.includes("Z")) {
    return raw;
  }
  if (radix === "Bin") return raw;
  const parsed = Number.parseInt(raw, 2);
  if (Number.isNaN(parsed)) return raw;
  if (radix === "Hex") return `0x${parsed.toString(16).toUpperCase()}`;
  return parsed.toString(10);
}

function valueAtTime(sig: WaveSignal, time: number): string {
  let val = sig.transitions[0]?.[1] ?? "0";
  for (const [t, v] of sig.transitions) {
    if (t <= time) val = v;
    else break;
  }
  return val;
}

export function WaveformIlaView({
  waveform,
  waveformSource,
  ilaStatus,
  connected,
  telemetry,
  virtualInputsMask,
  onArmIla,
  onForceVlaInputs,
  onRunSim,
  simBusy,
}: WaveformIlaViewProps) {
  const [triggerSignal, setTriggerSignal] = useState("ld[0]");
  const [triggerKind, setTriggerKind] = useState<"RisingEdge" | "FallingEdge" | "Equals">(
    "RisingEdge"
  );
  const [triggerValue, setTriggerValue] = useState("1");
  const [sampleDepth, setSampleDepth] = useState(256);

  const [cursorTime, setCursorTime] = useState(0);
  const [pxPerUnit, setPxPerUnit] = useState<number | null>(null);
  const [radixOverrides, setRadixOverrides] = useState<Record<string, WaveRadix>>({});

  const endTime = Math.max(1, waveform?.end_time ?? 1);
  const basePxPerUnit = useMemo(() => {
    if (pxPerUnit !== null) return pxPerUnit;
    return Math.max(2, Math.min(40, 720 / endTime));
  }, [pxPerUnit, endTime]);

  const svgWidth = Math.max(760, Math.ceil(endTime * basePxPerUnit) + 40);
  const rowHeight = 32;
  const headerHeight = 24;

  const getRadix = (sig: WaveSignal): WaveRadix =>
    radixOverrides[sig.id] ?? sig.radix;

  const cycleRadix = (sig: WaveSignal) => {
    const cur = getRadix(sig);
    const next: WaveRadix = cur === "Hex" ? "Bin" : cur === "Bin" ? "Dec" : "Hex";
    setRadixOverrides((prev) => ({ ...prev, [sig.id]: next }));
  };

  const handleArm = () => {
    let condition: IlaTriggerCondition = "RisingEdge";
    if (triggerKind === "FallingEdge") condition = "FallingEdge";
    else if (triggerKind === "Equals") {
      const parsed = Number.parseInt(triggerValue, 0);
      condition = { Equals: Number.isNaN(parsed) ? 0 : parsed };
    }
    onArmIla({
      probe_signals: ILA_PROBE_SIGNALS,
      trigger_signal: triggerSignal,
      condition,
      sample_depth: sampleDepth,
      pre_trigger_samples: Math.floor(sampleDepth / 4),
    });
  };

  const toggleVirtualBit = (bit: number) => {
    onForceVlaInputs(virtualInputsMask ^ (1 << bit), 1);
  };

  const statusBadge =
    ilaStatus === "Armed"
      ? "border-[#B25E00]/40 bg-[#FFF4E5] text-[#B25E00]"
      : ilaStatus === "Triggered"
        ? "border-[#1A7F37]/40 bg-[#E6F4EA] text-[#1A7F37]"
        : "border-[#C8CDD2] bg-white text-[#5A626A]";

  return (
    <div className="flex h-full flex-col bg-white select-none">
      {/* Top Bar 1: ILA Trigger & VLA / VIO Live Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C8CDD2] bg-[#F5F6F7] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-[11px] font-semibold text-[#1E1E1E]">
            <Radio className="h-3.5 w-3.5 text-[#0066B8]" />
            ILA Trigger:
          </span>

          <select
            value={triggerSignal}
            onChange={(e) => setTriggerSignal(e.target.value)}
            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E]"
          >
            {ILA_PROBE_SIGNALS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={triggerKind}
            onChange={(e) =>
              setTriggerKind(e.target.value as "RisingEdge" | "FallingEdge" | "Equals")
            }
            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[11px] text-[#1E1E1E]"
          >
            <option value="RisingEdge">Rising Edge</option>
            <option value="FallingEdge">Falling Edge</option>
            <option value="Equals">Equals</option>
          </select>

          {triggerKind === "Equals" && (
            <input
              type="text"
              value={triggerValue}
              onChange={(e) => setTriggerValue(e.target.value)}
              placeholder="0x1"
              className="w-16 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E]"
            />
          )}

          <select
            value={sampleDepth}
            onChange={(e) => setSampleDepth(Number(e.target.value))}
            title="ILA Sample Depth"
            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E]"
          >
            <option value={256}>256 smp</option>
            <option value={512}>512 smp</option>
            <option value={1024}>1024 smp</option>
          </select>

          <button
            type="button"
            disabled={!connected}
            onClick={handleArm}
            className="flex items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-40"
          >
            <Activity className="h-3 w-3" />
            Arm ILA Trigger
          </button>

          <span
            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusBadge}`}
          >
            {ilaStatus}
          </span>
        </div>

        {/* VLA / VIO Quick Probe & Force Strip */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#5A626A]">VLA/VIO:</span>
          <span className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#1E1E1E]">
            OUT 0x{(telemetry?.outputs_mask ?? 0).toString(16).padStart(4, "0").toUpperCase()}
          </span>
          <span className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#1E1E1E]">
            IN 0x{(telemetry?.physical_inputs_mask ?? 0).toString(16).padStart(4, "0").toUpperCase()}
          </span>
          {[
            { label: "SW0", bit: 0 },
            { label: "SW1", bit: 1 },
            { label: "BTN0", bit: 2 },
          ].map(({ label, bit }) => {
            const active = ((virtualInputsMask >> bit) & 1) === 1;
            return (
              <button
                key={label}
                type="button"
                disabled={!connected}
                onClick={() => toggleVirtualBit(bit)}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium disabled:opacity-40 ${
                  active
                    ? "border-[#1A7F37] bg-[#E6F4EA] text-[#1A7F37]"
                    : "border-[#C8CDD2] bg-white text-[#1E1E1E] hover:bg-[#E6E8EB]"
                }`}
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!connected}
            onClick={() => onForceVlaInputs(virtualInputsMask, 2)}
            title="Step Simulation Clock"
            className="flex items-center gap-0.5 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[10px] text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-40"
          >
            <StepForward className="h-3 w-3" />
            Step
          </button>
        </div>
      </div>

      {/* Top Bar 2: Waveform Zoom & Source Toolbar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-[#F8F9FA] px-3 text-[11px]">
        <div className="flex items-center gap-2.5 text-[#5A626A]">
          <span className="font-semibold text-[#1E1E1E]">
            {waveformSource === "ila"
              ? "Live ILA Hardware Capture"
              : waveformSource === "sim"
                ? "Behavioral Simulation VCD"
                : "Waveform Viewer"}
          </span>
          {waveform && (
            <span className="font-mono">
              timescale {waveform.timescale} · end {waveform.end_time} · cursor{" "}
              {cursorTime}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={simBusy}
            onClick={onRunSim}
            className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
          >
            <Play className="h-3 w-3 text-[#1A7F37]" />
            {simBusy ? "Simulating..." : "Run Sim"}
          </button>
          <button
            type="button"
            onClick={() => setPxPerUnit(basePxPerUnit * 1.4)}
            title="Zoom In"
            className="rounded border border-[#C8CDD2] bg-white p-0.5 text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPxPerUnit(Math.max(0.5, basePxPerUnit * 0.7))}
            title="Zoom Out"
            className="rounded border border-[#C8CDD2] bg-white p-0.5 text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPxPerUnit(null)}
            title="Fit Waveform"
            className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[10px] text-[#1E1E1E] hover:bg-[#E6E8EB]"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      {/* Main Split Waveform View */}
      {!waveform ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-white text-xs text-[#5A626A]">
          <p>
            Run <strong>Behavioral Simulation</strong> or connect ESP32-S3 HIL and{" "}
            <strong>Arm ILA Trigger</strong> to inspect waveforms.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left: Signal Names & Values at Cursor */}
          <div className="w-72 shrink-0 overflow-y-auto border-r border-[#C8CDD2] bg-[#F8F9FA]">
            <div
              style={{ height: headerHeight }}
              className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 text-[10px] font-semibold text-[#5A626A]"
            >
              <span>Signal</span>
              <span>Value @ {cursorTime}</span>
            </div>

            {waveform.signals.map((sig) => {
              const radix = getRadix(sig);
              const val = formatValue(valueAtTime(sig, cursorTime), radix);
              return (
                <div
                  key={sig.id}
                  style={{ height: rowHeight }}
                  className="flex items-center justify-between border-b border-[#E6E8EB] px-2 font-mono text-[11px] hover:bg-[#EFF2F5]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium text-[#1E1E1E]" title={sig.name}>
                      {sig.name}
                    </span>
                    {sig.width > 1 && (
                      <span className="shrink-0 text-[10px] text-[#5A626A]">
                        [{sig.width - 1}:0]
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-semibold text-[#0066B8]">{val}</span>
                    <button
                      type="button"
                      onClick={() => cycleRadix(sig)}
                      title="Click to cycle Hex / Bin / Dec"
                      className="rounded border border-[#C8CDD2] bg-white px-1 py-0 text-[9px] text-[#5A626A] hover:bg-[#E6E8EB]"
                    >
                      {radix.toUpperCase()}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: SVG Digital Timing Diagram */}
          <div className="min-w-0 flex-1 overflow-auto bg-white">
            <svg
              width={svgWidth}
              height={headerHeight + waveform.signals.length * rowHeight}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left - 12;
                const t = Math.max(0, Math.min(endTime, Math.round(x / basePxPerUnit)));
                setCursorTime(t);
              }}
              className="block cursor-crosshair"
            >
              {/* Ruler Header */}
              <rect width={svgWidth} height={headerHeight} fill="#E6E8EB" />
              <line
                x1={0}
                y1={headerHeight}
                x2={svgWidth}
                y2={headerHeight}
                stroke="#C8CDD2"
              />
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const t = Math.round(endTime * frac);
                const x = 12 + t * basePxPerUnit;
                return (
                  <g key={frac}>
                    <line x1={x} y1={14} x2={x} y2={headerHeight} stroke="#5A626A" />
                    <text
                      x={x + 3}
                      y={12}
                      fontSize={9}
                      fontFamily="Consolas, monospace"
                      fill="#1E1E1E"
                    >
                      {t}
                    </text>
                  </g>
                );
              })}

              {/* Signal Rows */}
              {waveform.signals.map((sig, rowIdx) => {
                const top = headerHeight + rowIdx * rowHeight;
                const midY = top + rowHeight / 2;
                const hiY = top + 6;
                const loY = top + rowHeight - 6;
                const radix = getRadix(sig);

                const segments: Array<{ start: number; end: number; val: string }> = [];
                for (let i = 0; i < sig.transitions.length; i++) {
                  const [t, v] = sig.transitions[i];
                  const nextT =
                    i + 1 < sig.transitions.length ? sig.transitions[i + 1][0] : endTime;
                  segments.push({ start: t, end: Math.max(t, nextT), val: v });
                }

                return (
                  <g key={sig.id}>
                    <line
                      x1={0}
                      y1={top + rowHeight}
                      x2={svgWidth}
                      y2={top + rowHeight}
                      stroke="#E6E8EB"
                    />

                    {sig.width === 1
                      ? segments.map((seg, sIdx) => {
                          const x1 = 12 + seg.start * basePxPerUnit;
                          const x2 = 12 + seg.end * basePxPerUnit;
                          const y = seg.val === "1" ? hiY : seg.val === "0" ? loY : midY;
                          const prevY =
                            sIdx > 0
                              ? segments[sIdx - 1].val === "1"
                                ? hiY
                                : segments[sIdx - 1].val === "0"
                                  ? loY
                                  : midY
                              : y;
                          return (
                            <g key={sIdx}>
                              {sIdx > 0 && prevY !== y && (
                                <line
                                  x1={x1}
                                  y1={prevY}
                                  x2={x1}
                                  y2={y}
                                  stroke="#1A7F37"
                                  strokeWidth={1.5}
                                />
                              )}
                              <line
                                x1={x1}
                                y1={y}
                                x2={Math.max(x1 + 1, x2)}
                                y2={y}
                                stroke={seg.val === "x" || seg.val === "z" ? "#B25E00" : "#1A7F37"}
                                strokeWidth={1.6}
                              />
                            </g>
                          );
                        })
                      : segments.map((seg, sIdx) => {
                          const x1 = 12 + seg.start * basePxPerUnit;
                          const x2 = Math.max(x1 + 6, 12 + seg.end * basePxPerUnit);
                          const slant = Math.min(4, (x2 - x1) / 3);
                          const pts = `${x1},${midY} ${x1 + slant},${hiY} ${x2 - slant},${hiY} ${x2},${midY} ${x2 - slant},${loY} ${x1 + slant},${loY}`;
                          const label = formatValue(seg.val, radix);
                          const showLabel = x2 - x1 > 28;
                          return (
                            <g key={sIdx}>
                              <polygon
                                points={pts}
                                fill="#DCEBF7"
                                stroke="#0066B8"
                                strokeWidth={1.2}
                              />
                              {showLabel && (
                                <text
                                  x={(x1 + x2) / 2}
                                  y={midY + 3}
                                  textAnchor="middle"
                                  fontSize={9}
                                  fontFamily="Consolas, monospace"
                                  fill="#1E1E1E"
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

              {/* Vertical Time Cursor */}
              <line
                x1={12 + cursorTime * basePxPerUnit}
                y1={0}
                x2={12 + cursorTime * basePxPerUnit}
                y2={headerHeight + waveform.signals.length * rowHeight}
                stroke="#C42B1C"
                strokeWidth={1.3}
                strokeDasharray="3 2"
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
