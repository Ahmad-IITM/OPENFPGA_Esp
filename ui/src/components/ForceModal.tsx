import { useEffect, useMemo, useState } from "react";
import { Clock, Hash, Activity, X } from "lucide-react";
import type { ForceRadix, ForceSpec, SignalForce } from "../types";

export type ForceTab = "constant" | "clock" | "pattern";

interface ForceModalProps {
  open: boolean;
  initialSignal: string;
  initialWidth: number;
  initialTab: ForceTab;
  timescale: string;
  defaultPeriod: number;
  onClose: () => void;
  onApplyForce: (force: SignalForce) => void;
}

function timescaleUnitNs(ts: string): number {
  const lower = ts.toLowerCase();
  if (lower.endsWith("fs")) return parseFloat(lower) * 1e-6 || 1e-6;
  if (lower.endsWith("ps")) return parseFloat(lower) * 1e-3 || 1e-3;
  if (lower.endsWith("ns")) return parseFloat(lower) || 1;
  if (lower.endsWith("us")) return (parseFloat(lower) || 1) * 1e3;
  if (lower.endsWith("ms")) return (parseFloat(lower) || 1) * 1e6;
  return 1;
}

function formatTruncatedBits(raw: string, radix: ForceRadix, width: number): string {
  const w = Math.max(1, width);
  const clean = raw.trim().replace(/_/g, "");
  let num = 0;
  if (radix === "Bin") num = Number.parseInt(clean || "0", 2);
  else if (radix === "Hex") num = Number.parseInt(clean.replace(/^0x/i, "") || "0", 16);
  else num = Number.parseInt(clean || "0", 10);
  if (Number.isNaN(num)) num = 0;
  const mask = w >= 31 ? 0x7fffffff : (1 << w) - 1;
  const masked = (num >>> 0) & mask;
  return `${w}'b${masked.toString(2).padStart(w, "0")}`;
}

export function ForceModal({
  open,
  initialSignal,
  initialWidth,
  initialTab,
  timescale,
  defaultPeriod,
  onClose,
  onApplyForce,
}: ForceModalProps) {
  const [tab, setTab] = useState<ForceTab>(initialTab);
  const [signalName, setSignalName] = useState(initialSignal);
  const [width, setWidth] = useState(initialWidth);

  // Constant state
  const [constRadix, setConstRadix] = useState<ForceRadix>("Bin");
  const [constValue, setConstValue] = useState("1");
  const [constUseWindow, setConstUseWindow] = useState(false);
  const [constStart, setConstStart] = useState(0);
  const [constDur, setConstDur] = useState(50);

  // Clock state
  const [clkPeriod, setClkPeriod] = useState(defaultPeriod || 10);
  const [clkDuty, setClkDuty] = useState(50);
  const [clkInit, setClkInit] = useState<0 | 1>(0);
  const [clkPhase, setClkPhase] = useState(0);
  const [clkStopEnabled, setClkStopEnabled] = useState(false);
  const [clkStopTime, setClkStopTime] = useState(200);

  // Pulse / Pattern state
  const [patternKind, setPatternKind] = useState<"pulse" | "pattern">("pulse");
  const [pulseInit, setPulseInit] = useState<0 | 1>(0);
  const [pulseLevel, setPulseLevel] = useState<0 | 1>(1);
  const [pulseStart, setPulseStart] = useState(10);
  const [pulseWidth, setPulseWidth] = useState(20);
  const [patternSeq, setPatternSeq] = useState("0, 1, 0, 1, 1, 0");
  const [patternStep, setPatternStep] = useState(10);
  const [patternRepeat, setPatternRepeat] = useState(true);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setSignalName(initialSignal || "sysclk");
      setWidth(Math.max(1, initialWidth || 1));
      setClkPeriod(Math.max(2, defaultPeriod || 10));
    }
  }, [open, initialSignal, initialWidth, initialTab, defaultPeriod]);

  const clkMetrics = useMemo(() => {
    const p = Math.max(2, clkPeriod);
    const unitNs = timescaleUnitNs(timescale);
    const periodNs = p * unitNs;
    const freqMhz = periodNs > 0 ? 1000 / periodNs : 0;
    const duty = Math.min(95, Math.max(5, clkDuty));
    const highTime = (p * duty) / 100;
    const lowTime = p - highTime;
    return {
      freqLabel:
        freqMhz >= 1
          ? `${freqMhz.toFixed(2)} MHz`
          : `${(freqMhz * 1000).toFixed(2)} kHz`,
      highLabel: `${highTime.toFixed(2)} (${timescale})`,
      lowLabel: `${lowTime.toFixed(2)} (${timescale})`,
    };
  }, [clkPeriod, clkDuty, timescale]);

  if (!open) return null;

  const handleApply = () => {
    let spec: ForceSpec;
    if (tab === "constant") {
      spec = {
        type: "Constant",
        value: constValue.trim() || "0",
        radix: constRadix,
        start_time: constUseWindow ? constStart : null,
        duration: constUseWindow ? constDur : null,
      };
    } else if (tab === "clock") {
      spec = {
        type: "Clock",
        period: Math.max(2, Math.round(clkPeriod)),
        duty_pct: Math.min(95, Math.max(5, Math.round(clkDuty))),
        initial_level: clkInit,
        phase_delay: Math.max(0, Math.round(clkPhase)),
        stop_time: clkStopEnabled ? Math.max(1, Math.round(clkStopTime)) : null,
      };
    } else if (patternKind === "pulse") {
      spec = {
        type: "Pulse",
        initial_level: pulseInit,
        pulse_level: pulseLevel,
        start_time: Math.max(0, Math.round(pulseStart)),
        width: Math.max(1, Math.round(pulseWidth)),
      };
    } else {
      const values = patternSeq
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      spec = {
        type: "Pattern",
        values: values.length > 0 ? values : ["0", "1"],
        step_period: Math.max(1, Math.round(patternStep)),
        repeat: patternRepeat,
      };
    }

    onApplyForce({
      signal: signalName.trim() || "sig",
      width: Math.max(1, width),
      spec,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-lg rounded border border-[#C8CDD2] bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2">
          <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
            Force Stimulus — {signalName || "Signal"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5A626A] hover:bg-[#D0D7DE]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Signal Name & Width */}
        <div className="grid grid-cols-3 gap-2 border-b border-[#E6E8EB] bg-[#F8F9FA] px-4 py-2">
          <div className="col-span-2">
            <label className="block text-[10px] font-semibold uppercase text-[#5A626A]">
              Signal / Port Name
            </label>
            <input
              type="text"
              value={signalName}
              onChange={(e) => setSignalName(e.target.value)}
              className="mt-0.5 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[#5A626A]">
              Width (bits)
            </label>
            <input
              type="number"
              min={1}
              max={64}
              value={width}
              onChange={(e) => setWidth(Math.max(1, Number(e.target.value)))}
              className="mt-0.5 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
            />
          </div>
        </div>

        {/* Force Type Tabs */}
        <div className="flex border-b border-[#C8CDD2] bg-[#F5F6F7] px-4 pt-2">
          {[
            { id: "constant" as const, label: "Force Constant", icon: Hash },
            { id: "clock" as const, label: "Force Clock", icon: Clock },
            { id: "pattern" as const, label: "Pulse / Pattern", icon: Activity },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-t px-3 py-1.5 text-[11px] font-medium ${
                tab === id
                  ? "border border-b-0 border-[#C8CDD2] bg-white text-[#0066B8]"
                  : "text-[#5A626A] hover:text-[#1E1E1E]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-3 p-4 text-[12px]">
          {tab === "constant" && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#1E1E1E]">
                    Value Radix
                  </label>
                  <select
                    value={constRadix}
                    onChange={(e) => setConstRadix(e.target.value as ForceRadix)}
                    className="mt-1 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="Bin">BIN</option>
                    <option value="Hex">HEX</option>
                    <option value="Dec">DEC</option>
                    <option value="Unsigned">UNSIGNED</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-[#1E1E1E]">
                    Force Value (Quick Select / Custom)
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    {width === 1 ? (
                      <select
                        value={["0", "1", "X", "Z"].includes(constValue.toUpperCase()) ? constValue.toUpperCase() : "custom"}
                        onChange={(e) => {
                          if (e.target.value !== "custom") {
                            setConstRadix("Bin");
                            setConstValue(e.target.value);
                          }
                        }}
                        className="w-28 rounded border border-[#C8CDD2] bg-white px-1.5 py-1 font-mono text-[11px]"
                      >
                        <option value="0">0 (Low)</option>
                        <option value="1">1 (High)</option>
                        <option value="X">X (Unknown)</option>
                        <option value="Z">Z (High-Z)</option>
                        <option value="custom">Custom</option>
                      </select>
                    ) : width <= 4 ? (
                      <select
                        value={
                          constRadix === "Hex" && /^[0-9a-fA-F]$/.test(constValue.trim())
                            ? constValue.trim().toUpperCase()
                            : "custom"
                        }
                        onChange={(e) => {
                          if (e.target.value !== "custom") {
                            setConstRadix("Hex");
                            setConstValue(e.target.value);
                          }
                        }}
                        className="w-36 rounded border border-[#C8CDD2] bg-white px-1.5 py-1 font-mono text-[11px]"
                      >
                        {Array.from({ length: Math.min(16, 1 << width) }, (_, n) => {
                          const hex = n.toString(16).toUpperCase();
                          const bin = n.toString(2).padStart(width, "0");
                          return (
                            <option key={hex} value={hex}>
                              0x{hex} ({bin})
                            </option>
                          );
                        })}
                        <option value="custom">Custom</option>
                      </select>
                    ) : (
                      <select
                        value="custom"
                        onChange={(e) => {
                          if (e.target.value !== "custom") {
                            setConstRadix("Hex");
                            setConstValue(e.target.value);
                          }
                        }}
                        className="w-28 rounded border border-[#C8CDD2] bg-white px-1.5 py-1 font-mono text-[11px]"
                      >
                        <option value="custom">Presets...</option>
                        <option value="00">0x00</option>
                        <option value="0F">0x0F</option>
                        <option value="55">0x55</option>
                        <option value="AA">0xAA</option>
                        <option value="FF">0xFF</option>
                      </select>
                    )}
                    <input
                      type="text"
                      value={constValue}
                      onChange={(e) => setConstValue(e.target.value)}
                      className="flex-1 rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded border border-[#E6E8EB] bg-[#F8F9FA] px-2.5 py-1.5 font-mono text-[11px] text-[#0066B8]">
                Normalized: {formatTruncatedBits(constValue, constRadix, width)}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={constUseWindow}
                  onChange={(e) => setConstUseWindow(e.target.checked)}
                  className="accent-[#0066B8]"
                />
                <span>Limit to active time window (otherwise hold persistently)</span>
              </label>

              {constUseWindow && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px]">
                      Start Time ({timescale})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={constStart}
                      onChange={(e) => setConstStart(Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px]">
                      Duration ({timescale})
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={constDur}
                      onChange={(e) => setConstDur(Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "clock" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium">
                    Period ({timescale} units)
                  </label>
                  <input
                    type="number"
                    min={2}
                    value={clkPeriod}
                    onChange={(e) => setClkPeriod(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">
                    Duty Cycle (%)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    value={clkDuty}
                    onChange={(e) => setClkDuty(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium">
                    Initial Level
                  </label>
                  <select
                    value={clkInit}
                    onChange={(e) => setClkInit(Number(e.target.value) as 0 | 1)}
                    className="mt-0.5 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                  >
                    <option value={0}>0 (Low)</option>
                    <option value={1}>1 (High)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium">
                    Phase / Start Delay ({timescale})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={clkPhase}
                    onChange={(e) => setClkPhase(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded border border-[#C8CDD2] bg-[#DCEBF7]/40 px-3 py-2 font-mono text-[11px] text-[#0B3D91]">
                <span>Freq: {clkMetrics.freqLabel}</span>
                <span>High: {clkMetrics.highLabel}</span>
                <span>Low: {clkMetrics.lowLabel}</span>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={clkStopEnabled}
                  onChange={(e) => setClkStopEnabled(e.target.checked)}
                  className="accent-[#0066B8]"
                />
                <span>Stop clock at time ({timescale}):</span>
                {clkStopEnabled && (
                  <input
                    type="number"
                    min={1}
                    value={clkStopTime}
                    onChange={(e) => setClkStopTime(Number(e.target.value))}
                    className="w-24 rounded border border-[#C8CDD2] px-2 py-0.5 font-mono text-[11px]"
                  />
                )}
              </label>
            </>
          )}

          {tab === "pattern" && (
            <>
              <div className="flex gap-4 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    checked={patternKind === "pulse"}
                    onChange={() => setPatternKind("pulse")}
                    className="accent-[#0066B8]"
                  />
                  <span>One-Shot Pulse (0 &rarr; 1 &rarr; 0)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    checked={patternKind === "pattern"}
                    onChange={() => setPatternKind("pattern")}
                    className="accent-[#0066B8]"
                  />
                  <span>Repeating Pattern</span>
                </label>
              </div>

              {patternKind === "pulse" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px]">Initial Level</label>
                    <select
                      value={pulseInit}
                      onChange={(e) => setPulseInit(Number(e.target.value) as 0 | 1)}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                    >
                      <option value={0}>0</option>
                      <option value={1}>1</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px]">Pulse Level</label>
                    <select
                      value={pulseLevel}
                      onChange={(e) => setPulseLevel(Number(e.target.value) as 0 | 1)}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px]"
                    >
                      <option value={1}>1</option>
                      <option value={0}>0</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px]">
                      Start Time ({timescale})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pulseStart}
                      onChange={(e) => setPulseStart(Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px]">
                      Pulse Width ({timescale})
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={pulseWidth}
                      onChange={(e) => setPulseWidth(Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px]">
                      Hex/Bit Sequence (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={patternSeq}
                      onChange={(e) => setPatternSeq(e.target.value)}
                      className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-[11px]">
                        Step Period ({timescale})
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={patternStep}
                        onChange={(e) => setPatternStep(Number(e.target.value))}
                        className="mt-0.5 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                      />
                    </div>
                    <label className="mt-4 flex cursor-pointer items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={patternRepeat}
                        onChange={(e) => setPatternRepeat(e.target.checked)}
                        className="accent-[#0066B8]"
                      />
                      <span>Repeat</span>
                    </label>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E6E8EB] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#C8CDD2] bg-[#F0F0F0] px-3 py-1 text-[11px] font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1 text-[11px] font-medium text-white hover:bg-[#005599]"
            >
              Apply Force
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
