import { useState } from "react";
import { AlertTriangle, CheckCircle2, Gauge, ShieldAlert } from "lucide-react";
import type { DiagnosticItem, DrcReport, StaReport, TargetMode } from "../types";

export type BottomTab =
  | "tcl"
  | "messages"
  | "log"
  | "reports"
  | "runs";

interface EngineeringDrawerProps {
  activeTab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  drc: DrcReport | null;
  diagnostics?: DiagnosticItem[];
  onJumpToDiagnostic?: (diag: DiagnosticItem) => void;
  sta: StaReport | null;
  logs: string[];
  targetMode: TargetMode;
  height?: number;
  onTclCommand: (cmd: string) => void;
}

export function EngineeringDrawer({
  activeTab,
  onTabChange,
  drc,
  diagnostics = [],
  onJumpToDiagnostic,
  sta,
  logs,
  targetMode,
  height = 224,
  onTclCommand,
}: EngineeringDrawerProps) {
  const [tclInput, setTclInput] = useState("");
  const [showErrors, setShowErrors] = useState(true);
  const [showWarnings, setShowWarnings] = useState(true);
  const [showInfo, setShowInfo] = useState(true);

  const errDiags = diagnostics.filter((d) => d.severity === "error");
  const warnDiags = diagnostics.filter((d) => d.severity === "warning");
  const errCount = diagnostics.length > 0 ? errDiags.length : (drc?.errors.length ?? 0);
  const warnCount = diagnostics.length > 0 ? warnDiags.length : (drc?.warnings.length ?? 0);

  const submitTcl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tclInput.trim();
    if (!trimmed) return;
    setTclInput("");
    onTclCommand(trimmed);
  };

  return (
    <section
      className="flex shrink-0 flex-col border-t border-[#C8CDD2] bg-white"
      style={{ height: `${height}px` }}
    >
      {/* Vivado-ordered Bottom Tabs */}
      <div className="flex h-7 items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 select-none">
        <div className="flex items-center gap-1">
          {[
            { id: "tcl" as const, label: "Tcl Console" },
            {
              id: "messages" as const,
              label: `Messages${drc || diagnostics.length > 0 ? ` (${errCount} err, ${warnCount} warn)` : ""}`,
            },
            { id: "log" as const, label: `Log (${logs.length})` },
            { id: "reports" as const, label: "Reports" },
            { id: "runs" as const, label: "Design Runs" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`rounded-t px-2.5 py-1 text-[11px] font-medium ${
                activeTab === t.id
                  ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                  : "text-[#5A626A] hover:text-[#1E1E1E]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === "reports" && sta?.is_estimated_model && (
          <span className="rounded border border-[#B25E00]/40 bg-[#FFF4E5] px-2 py-0.5 font-mono text-[10px] text-[#B25E00]">
            Estimated Educational Timing Model (Not Vivado Sign-off)
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === "tcl" && (
          <>
            <div className="min-h-0 flex-1 overflow-auto p-2.5 font-mono text-[11px] text-[#1E1E1E]">
              {logs.length === 0 ? (
                <div className="text-[#5A626A]">
                  Type `help` below for available Tcl commands.
                </div>
              ) : (
                logs.map((line, i) => (
                  <div key={i} className="border-b border-[#F5F6F7] py-0.5">
                    {line}
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={submitTcl}
              className="flex shrink-0 items-center border-t border-[#C8CDD2] bg-[#F8F9FA] px-2.5 py-1"
            >
              <span className="mr-1.5 font-mono text-[11px] font-bold text-[#0066B8]">
                &gt;
              </span>
              <input
                type="text"
                value={tclInput}
                onChange={(e) => setTclInput(e.target.value)}
                placeholder="Type Tcl command (help, run_sim, elaborate, synth, validate_xdc, open_board, clear)..."
                className="w-full bg-transparent font-mono text-[11px] text-[#1E1E1E] placeholder-[#5A626A] focus:outline-none"
              />
            </form>
          </>
        )}

        {activeTab === "messages" && (
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {/* Severity Filter Chips */}
            <div className="mb-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowErrors((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  showErrors
                    ? "border-[#C42B1C]/50 bg-[#FDECEA] text-[#C42B1C]"
                    : "border-[#C8CDD2] bg-white text-[#5A626A]"
                }`}
              >
                Errors ({errCount})
              </button>
              <button
                type="button"
                onClick={() => setShowWarnings((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  showWarnings
                    ? "border-[#B25E00]/50 bg-[#FFF4E5] text-[#B25E00]"
                    : "border-[#C8CDD2] bg-white text-[#5A626A]"
                }`}
              >
                Warnings ({warnCount})
              </button>
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  showInfo
                    ? "border-[#0066B8]/50 bg-[#DCEBF7] text-[#0066B8]"
                    : "border-[#C8CDD2] bg-white text-[#5A626A]"
                }`}
              >
                Info ({drc?.bindings.length ?? 0})
              </button>
            </div>

            {!drc && diagnostics.length === 0 ? (
              <div className="text-xs text-[#5A626A]">
                Click Validate XDC / DRC, Elaborate, or Synth &amp; STA to inspect pin bindings and diagnostics.
              </div>
            ) : (
              <div className="space-y-2.5">
                {showErrors && errDiags.length > 0 && (
                  <div className="space-y-1 rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2 text-xs text-[#C42B1C]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Errors ({errDiags.length})
                    </div>
                    {errDiags.map((diag, i) => {
                      const clickable = Boolean(diag.file_path && diag.line);
                      const base = diag.file_path?.split(/[\\/]/).pop();
                      return (
                        <button
                          key={i}
                          type="button"
                          disabled={!clickable}
                          onClick={() => clickable && onJumpToDiagnostic?.(diag)}
                          className={`flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left font-mono text-[11px] ${
                            clickable
                              ? "cursor-pointer hover:bg-[#FADBD8]"
                              : "cursor-default"
                          }`}
                        >
                          <span className="whitespace-normal break-words">{diag.message}</span>
                          {clickable && (
                            <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#C42B1C] underline">
                              {base}:{diag.line}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {showWarnings && warnDiags.length > 0 && (
                  <div className="space-y-1 rounded border border-[#B25E00]/40 bg-[#FFF4E5] p-2 text-xs text-[#B25E00]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Warnings ({warnDiags.length})
                    </div>
                    {warnDiags.map((diag, i) => {
                      const clickable = Boolean(diag.file_path && diag.line);
                      const base = diag.file_path?.split(/[\\/]/).pop();
                      return (
                        <button
                          key={i}
                          type="button"
                          disabled={!clickable}
                          onClick={() => clickable && onJumpToDiagnostic?.(diag)}
                          className={`flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left font-mono text-[11px] ${
                            clickable
                              ? "cursor-pointer hover:bg-[#FDE8C8]"
                              : "cursor-default"
                          }`}
                        >
                          <span className="whitespace-normal break-words">{diag.message}</span>
                          {clickable && (
                            <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#B25E00] underline">
                              {base}:{diag.line}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {showInfo && drc && (
                  <>
                    {drc.errors.length === 0 && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#1A7F37]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        DRC Clean ({targetMode === "real_fpga" ? "Real FPGA" : "ESP32-S3 N16R8"})
                      </div>
                    )}
                    <table className="w-full border-collapse text-left font-mono text-[11px]">
                      <thead className="border-b border-[#C8CDD2] bg-[#F8F9FA] text-[#5A626A]">
                        <tr>
                          <th className="px-2 py-1">Port</th>
                          <th className="px-2 py-1">Package Pin</th>
                          <th className="px-2 py-1">ESP32 GPIO</th>
                          <th className="px-2 py-1">Direction</th>
                          <th className="px-2 py-1">Mode</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E8EB] text-[#1E1E1E]">
                        {drc.bindings.map((b) => (
                          <tr key={b.port_name} className="hover:bg-[#F8F9FA]">
                            <td className="px-2 py-1 font-medium">{b.port_name}</td>
                            <td className="px-2 py-1 text-[#5A626A]">{b.package_pin}</td>
                            <td className="px-2 py-1">
                              {targetMode === "real_fpga"
                                ? "N/A (Real FPGA)"
                                : `GPIO${b.esp32_gpio}`}
                            </td>
                            <td className="px-2 py-1 text-[#5A626A]">{b.direction}</td>
                            <td className="px-2 py-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] ${
                                  b.control_mode === "PhysicalLocked"
                                    ? "border-[#B25E00]/40 bg-[#FFF4E5] text-[#B25E00]"
                                    : "border-[#C8CDD2] bg-[#F0F0F0] text-[#5A626A]"
                                }`}
                              >
                                {b.control_mode}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "log" && (
          <div className="min-h-0 flex-1 overflow-auto p-2.5 font-mono text-[11px] text-[#1E1E1E]">
            {logs.length === 0 ? (
              <div className="text-[#5A626A]">No log entries yet.</div>
            ) : (
              logs.map((line, i) => (
                <div key={i} className="border-b border-[#F0F0F0] py-0.5">
                  {line}
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === "reports" && (
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {!sta ? (
              <div className="flex h-full items-center justify-center text-xs text-[#5A626A]">
                Run Synthesis from the Flow Navigator to compute XC7 utilization and estimated timing.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2">
                      <div className="text-[10px] font-semibold uppercase text-[#5A626A]">
                        WNS
                      </div>
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          sta.wns_ns >= 0 ? "text-[#1A7F37]" : "text-[#C42B1C]"
                        }`}
                      >
                        {sta.wns_ns.toFixed(3)} ns
                      </div>
                    </div>
                    <div className="rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2">
                      <div className="text-[10px] font-semibold uppercase text-[#5A626A]">
                        TNS
                      </div>
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          sta.tns_ns >= 0 ? "text-[#1A7F37]" : "text-[#C42B1C]"
                        }`}
                      >
                        {sta.tns_ns.toFixed(3)} ns
                      </div>
                    </div>
                    <div className="rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#5A626A]">
                        <Gauge className="h-3 w-3" />
                        Est. Fmax
                      </div>
                      <div className="font-mono text-sm font-semibold tabular-nums text-[#1E1E1E]">
                        {sta.achieved_fmax_mhz.toFixed(1)} MHz
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {[
                      {
                        label: "Slice LUTs",
                        count: sta.utilization.total_luts,
                        pct: sta.utilization.lut_pct,
                      },
                      {
                        label: "Slice Registers (FF)",
                        count: sta.utilization.ffs,
                        pct: sta.utilization.ff_pct,
                      },
                      {
                        label: "Block RAM (BRAM36)",
                        count: sta.utilization.bram36_equiv,
                        pct: sta.utilization.bram_pct,
                      },
                      {
                        label: "DSP48E1",
                        count: sta.utilization.dsp48e1,
                        pct: sta.utilization.dsp_pct,
                      },
                    ].map((u) => (
                      <div key={u.label} className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[11px] text-[#1E1E1E]">
                          <span>{u.label}</span>
                          <span>
                            {u.count} ({u.pct.toFixed(2)}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded bg-[#E6E8EB]">
                          <div
                            className="h-full bg-[#0066B8]"
                            style={{
                              width: `${Math.min(100, Math.max(1, u.pct))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7">
                  {sta.critical_path.length > 0 && (
                    <div>
                      <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#5A626A]">
                        Critical Path (Logic {sta.logic_delay_ns.toFixed(3)} ns / Route{" "}
                        {sta.routing_delay_ns.toFixed(3)} ns)
                      </div>
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead className="border-b border-[#C8CDD2] bg-[#F8F9FA] text-[#5A626A]">
                          <tr>
                            <th className="px-2 py-1">Cell / Port</th>
                            <th className="px-2 py-1">Type</th>
                            <th className="px-2 py-1 text-right">Incr (ns)</th>
                            <th className="px-2 py-1 text-right">Total (ns)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E8EB] text-[#1E1E1E]">
                          {sta.critical_path.map((step, idx) => (
                            <tr key={idx} className="hover:bg-[#F8F9FA]">
                              <td className="px-2 py-1">{step.cell_name}</td>
                              <td className="px-2 py-1 text-[#5A626A]">
                                {step.cell_type}
                              </td>
                              <td className="px-2 py-1 text-right tabular-nums">
                                +{step.incremental_delay_ns.toFixed(3)}
                              </td>
                              <td className="px-2 py-1 text-right font-medium tabular-nums">
                                {step.cumulative_delay_ns.toFixed(3)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "runs" && (
          <div className="min-h-0 flex-1 overflow-auto p-3">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead className="border-b border-[#C8CDD2] bg-[#F8F9FA] text-[#5A626A]">
                <tr>
                  <th className="px-2 py-1">Run Name</th>
                  <th className="px-2 py-1">Part</th>
                  <th className="px-2 py-1">Status</th>
                  <th className="px-2 py-1">LUTs</th>
                  <th className="px-2 py-1">FFs</th>
                  <th className="px-2 py-1">WNS (ns)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EB]">
                <tr>
                  <td className="px-2 py-1 font-semibold">synth_1</td>
                  <td className="px-2 py-1 text-[#5A626A]">xc7z020clg400-1</td>
                  <td className="px-2 py-1">
                    {sta ? (
                      <span className="font-semibold text-[#1A7F37]">
                        synth_1 Complete
                      </span>
                    ) : (
                      <span className="text-[#5A626A]">Not Run</span>
                    )}
                  </td>
                  <td className="px-2 py-1">{sta ? sta.utilization.total_luts : "-"}</td>
                  <td className="px-2 py-1">{sta ? sta.utilization.ffs : "-"}</td>
                  <td className="px-2 py-1">{sta ? sta.wns_ns.toFixed(3) : "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
