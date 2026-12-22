import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AlertTriangle, Bug, CheckCircle2, Cpu, Eye, FlaskConical, Gauge, Play, ShieldAlert, Upload } from "lucide-react";
import type { DiagnosticItem, DrcReport, StaReport, TargetMode } from "../types";

export type BottomTab =
  | "tcl"
  | "messages"
  | "log"
  | "asm"
  | "reports"
  | "runs";

interface AsmListingLine {
  word_addr: number;
  byte_addr: number;
  word: number;
  hex: string;
  source: string;
}

interface AsmProgram {
  arch: string;
  words: number[];
  hex_lines: string[];
  listing: AsmListingLine[];
}

interface LockstepMismatch {
  cycle: number;
  pc: number;
  insn_hex: string;
  mnemonic: string;
  field: string;
  expected_hex: string;
  actual_hex: string;
  message: string;
}

interface LockstepFuzzReport {
  passed: boolean;
  cycles_run: number;
  halted: boolean;
  final_pc: number;
  summary: string;
  mismatch: LockstepMismatch | null;
}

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
  showAsmTerminal?: boolean;
  asmArchDefault?: "rv32i" | "rv16i_lite";
  connected?: boolean;
  onLog?: (msg: string) => void;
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
  showAsmTerminal = false,
  asmArchDefault = "rv32i",
  connected = false,
  onLog,
}: EngineeringDrawerProps) {
  const [tclInput, setTclInput] = useState("");
  const [showErrors, setShowErrors] = useState(true);
  const [showWarnings, setShowWarnings] = useState(true);
  const [showInfo, setShowInfo] = useState(true);

  const [asmArch, setAsmArch] = useState<"rv32i" | "rv16i_lite">(asmArchDefault);
  const [asmSource, setAsmSource] = useState<string>(
    "start:\n    ADDI x1, x0, 5\n    ADDI x2, x0, 10\n    ADD  x3, x1, x2\n    SW   x3, 0(x0)\n    EBREAK\n",
  );
  const [asmListing, setAsmListing] = useState<AsmListingLine[]>([]);
  const [asmError, setAsmError] = useState<string | null>(null);
  const [asmStatus, setAsmStatus] = useState<string | null>(null);
  const [asmBusy, setAsmBusy] = useState(false);
  const [fuzzBusy, setFuzzBusy] = useState(false);
  const [fuzzInjectBug, setFuzzInjectBug] = useState(false);
  const [fuzzReport, setFuzzReport] = useState<LockstepFuzzReport | null>(null);
  const [regIndex, setRegIndex] = useState(1);
  const [regReadout, setRegReadout] = useState<string | null>(null);

  useEffect(() => {
    setAsmArch(asmArchDefault);
  }, [asmArchDefault]);

  useEffect(() => {
    const unlistenLoadb = listen<{ ok: boolean; detail: string }>("hil-loadb-ack", (e) => {
      if (e.payload.ok) {
        setAsmStatus(`UART ACK: ${e.payload.detail}`);
        onLog?.(`[ASM][UART] ${e.payload.detail}`);
      } else {
        setAsmError(`UART NACK: ${e.payload.detail}`);
        onLog?.(`[ASM][ERR] ${e.payload.detail}`);
      }
    });
    const unlistenReg = listen<string>("hil-reg-response", (e) => {
      setRegReadout(e.payload);
      onLog?.(`[REG] ${e.payload}`);
    });
    return () => {
      unlistenLoadb.then((fn) => fn()).catch(() => {});
      unlistenReg.then((fn) => fn()).catch(() => {});
    };
  }, [onLog]);

  const handleRunLockstepFuzz = async () => {
    setFuzzBusy(true);
    setAsmError(null);
    try {
      const report = await invoke<LockstepFuzzReport>("run_rv32_lockstep_fuzz", {
        source: asmArch === "rv32i" ? asmSource : null,
        injectBug: fuzzInjectBug,
        maxCycles: 128,
      });
      setFuzzReport(report);
      if (report.passed) {
        setAsmStatus(`Lockstep Fuzz PASS (${report.cycles_run} cycles)`);
        onLog?.(`[FUZZ] PASS: ${report.summary}`);
      } else {
        setAsmError(report.summary);
        onLog?.(`[FUZZ][FAIL] ${report.summary}`);
      }
    } catch (e) {
      const errMsg = String(e);
      setAsmError(errMsg);
      onLog?.(`[FUZZ][ERR] ${errMsg}`);
    } finally {
      setFuzzBusy(false);
    }
  };

  const handleReadRegisterUart = async () => {
    setAsmError(null);
    try {
      await invoke("read_register_uart", { regIndex });
      onLog?.(`[REG] Requested x${regIndex} over UART`);
    } catch (e) {
      const errMsg = String(e);
      setAsmError(errMsg);
      onLog?.(`[REG][ERR] ${errMsg}`);
    }
  };

  const handleAssembleOnly = async (): Promise<AsmProgram | null> => {
    setAsmError(null);
    setAsmStatus(null);
    try {
      const prog = await invoke<AsmProgram>("assemble_source", {
        source: asmSource,
        arch: asmArch,
      });
      setAsmListing(prog.listing);
      setAsmStatus(`Assembled ${prog.words.length} instruction(s) (${asmArch.toUpperCase()})`);
      return prog;
    } catch (e) {
      setAsmError(String(e));
      return null;
    }
  };

  const handleAssembleAndLoadUart = async () => {
    setAsmBusy(true);
    try {
      const prog = await handleAssembleOnly();
      if (!prog) return;
      const count = await invoke<number>("load_program_uart", { words: prog.words });
      const msg = `[ASM] Loaded ${count} word(s) via UART LOADB (${asmArch.toUpperCase()})`;
      setAsmStatus(msg);
      onLog?.(msg);
    } catch (e) {
      const errMsg = String(e);
      setAsmError(errMsg);
      onLog?.(`[ASM][ERR] ${errMsg}`);
    } finally {
      setAsmBusy(false);
    }
  };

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

  const tabs: Array<{ id: BottomTab; label: string; badge?: string; badgeCls?: string }> = [
    { id: "tcl", label: "Tcl Console" },
    {
      id: "messages",
      label: "Messages",
      badge: drc || diagnostics.length > 0 ? `${errCount}E / ${warnCount}W` : undefined,
      badgeCls:
        errCount > 0
          ? "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]"
          : warnCount > 0
            ? "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]"
            : "border-[#22C55E]/35 bg-[#22C55E]/12 text-[#86EFAC]",
    },
    {
      id: "log",
      label: "Log",
      badge: logs.length > 0 ? String(logs.length) : undefined,
      badgeCls: "border-[#334155] bg-[#1E2530] text-[#94A3B8]",
    },
    ...(showAsmTerminal
      ? [{ id: "asm" as const, label: "Assembly Terminal" }]
      : []),
    { id: "reports", label: "Reports" },
    { id: "runs", label: "Design Runs" },
  ];

  return (
    <section
      className="flex shrink-0 flex-col border-t border-[var(--inst-hairline)] bg-[var(--inst-chassis)] text-[var(--inst-ink)]"
      style={{ height: `${height}px` }}
    >
      {/* Instrument Tab Strip */}
      <div className="inst-toolbar flex h-7.5 shrink-0 items-end justify-between gap-2 px-2 pt-0.5 select-none">
        <div className="flex min-w-0 items-end gap-0.5 overflow-x-auto">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-t border-x border-t px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "z-10 -mb-px border-[var(--inst-hairline)] bg-[var(--inst-well)] text-[var(--inst-ink-strong)] shadow-[inset_0_2px_0_var(--inst-accent)]"
                    : "border-transparent bg-transparent text-[var(--inst-muted)] hover:bg-[var(--inst-hover)] hover:text-[var(--inst-ink)]"
                }`}
              >
                <span className="whitespace-nowrap">{t.label}</span>
                {t.badge && (
                  <span
                    className={`rounded border px-1 py-0 font-mono text-[9.5px] leading-tight tabular-nums ${t.badgeCls}`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mb-1 flex shrink-0 items-center gap-2">
          {activeTab === "reports" && sta?.is_estimated_model && (
            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-2 py-0.5 font-mono text-[9.5px] whitespace-nowrap text-[#FCD34D]">
              Estimated Timing Model (Not Vivado Sign-off)
            </span>
          )}
          {activeTab === "asm" && (
            <span
              className={`flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[9.5px] whitespace-nowrap ${
                connected
                  ? "border-[#22C55E]/40 bg-[#22C55E]/12 text-[#86EFAC]"
                  : "border-[#334155] bg-[#161C24] text-[#94A3B8]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected
                    ? "bg-[#22C55E] shadow-[0_0_5px_rgba(34,197,94,0.85)]"
                    : "bg-[#64748B]"
                }`}
              />
              {connected ? "UART Ready" : "UART Offline"}
            </span>
          )}
        </div>
      </div>

      {/* Recessed Panel Body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--inst-well)]">
        {activeTab === "tcl" && (
          <div className="flex min-h-0 flex-1 flex-col p-1.5 gap-1.5">
            <div className="inst-well min-h-0 flex-1 overflow-auto rounded p-2 font-mono text-[11px] leading-relaxed text-[var(--inst-ink-body)]">
              {logs.length === 0 ? (
                <div className="text-[var(--inst-dim)]">
                  Type <span className="text-[var(--inst-accent-text)]">help</span> below for available Tcl commands.
                </div>
              ) : (
                logs.map((line, i) => (
                  <div
                    key={i}
                    className="border-b border-[var(--inst-row-div)] py-0.5 break-all hover:bg-[var(--inst-row-hover)]"
                  >
                    {line}
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={submitTcl}
              className="inst-readout flex shrink-0 items-center rounded px-2.5 py-1 focus-within:border-[var(--inst-accent)]"
            >
              <span className="mr-2 font-mono text-[11px] font-bold text-[var(--inst-accent-text)] select-none">
                tcl&gt;
              </span>
              <input
                type="text"
                value={tclInput}
                onChange={(e) => setTclInput(e.target.value)}
                placeholder="help | run_sim | elaborate | synth | validate_xdc | open_board | clear"
                className="w-full bg-transparent font-mono text-[11px] text-[var(--inst-ink)] placeholder-[var(--inst-dim)] focus:outline-none"
              />
            </form>
          </div>
        )}

        {activeTab === "messages" && (
          <div className="min-h-0 flex-1 overflow-auto p-2.5">
            {/* Severity Filter Chips */}
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowErrors((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                  showErrors
                    ? "border-[#EF4444]/50 bg-[#EF4444]/15 text-[#FCA5A5]"
                    : "border-[#28313F] bg-[#141A23] text-[#64748B] hover:text-[#94A3B8]"
                }`}
              >
                Errors ({errCount})
              </button>
              <button
                type="button"
                onClick={() => setShowWarnings((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                  showWarnings
                    ? "border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FCD34D]"
                    : "border-[#28313F] bg-[#141A23] text-[#64748B] hover:text-[#94A3B8]"
                }`}
              >
                Warnings ({warnCount})
              </button>
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                  showInfo
                    ? "border-[#0EA5E9]/50 bg-[#0EA5E9]/15 text-[#7DD3FC]"
                    : "border-[#28313F] bg-[#141A23] text-[#64748B] hover:text-[#94A3B8]"
                }`}
              >
                Info ({drc?.bindings.length ?? 0})
              </button>
            </div>

            {!drc && diagnostics.length === 0 ? (
              <div className="inst-well rounded p-4 text-center text-[11px] text-[#64748B]">
                Click Validate XDC / DRC, Elaborate, or Synth &amp; STA to inspect pin bindings and diagnostics.
              </div>
            ) : (
              <div className="space-y-2">
                {showErrors && errDiags.length > 0 && (
                  <div className="space-y-1 rounded border border-[#EF4444]/40 bg-[#1F0F12] p-2 text-xs text-[#FCA5A5]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F87171]">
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
                              ? "cursor-pointer hover:bg-[#3A161B]"
                              : "cursor-default"
                          }`}
                        >
                          <span className="whitespace-normal break-words">{diag.message}</span>
                          {clickable && (
                            <span className="shrink-0 rounded border border-[#EF4444]/40 bg-[#0B0F14] px-1.5 py-0.5 text-[10px] font-semibold text-[#FCA5A5] underline">
                              {base}:{diag.line}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {showWarnings && warnDiags.length > 0 && (
                  <div className="space-y-1 rounded border border-[#F59E0B]/40 bg-[#1F180D] p-2 text-xs text-[#FCD34D]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#FBBF24]">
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
                              ? "cursor-pointer hover:bg-[#33250F]"
                              : "cursor-default"
                          }`}
                        >
                          <span className="whitespace-normal break-words">{diag.message}</span>
                          {clickable && (
                            <span className="shrink-0 rounded border border-[#F59E0B]/40 bg-[#0B0F14] px-1.5 py-0.5 text-[10px] font-semibold text-[#FCD34D] underline">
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
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4ADE80]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        DRC Clean ({targetMode === "real_fpga" ? "Real FPGA" : targetMode === "virtual_board" ? "Virtual Board" : "HIL Target"})
                      </div>
                    )}
                    <div className="inst-well overflow-hidden rounded">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead className="border-b border-[#25303F] bg-[#141A23] text-[10px] uppercase tracking-wider text-[#7D8C9F]">
                          <tr>
                            <th className="px-2.5 py-1">Port</th>
                            <th className="px-2.5 py-1">Package Pin</th>
                            <th className="px-2.5 py-1">Host GPIO</th>
                            <th className="px-2.5 py-1">Direction</th>
                            <th className="px-2.5 py-1">Mode</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#171E28] text-[#D7E0EA]">
                          {drc.bindings.map((b) => (
                            <tr key={b.port_name} className="hover:bg-[#131A24]">
                              <td className="px-2.5 py-1 font-medium text-[#F1F5F9]">{b.port_name}</td>
                              <td className="px-2.5 py-1 text-[#94A3B8]">{b.package_pin}</td>
                              <td className="px-2.5 py-1 text-[#7DD3FC]">
                                {targetMode === "real_fpga"
                                  ? "N/A (JTAG)"
                                  : `GPIO${b.esp32_gpio}`}
                              </td>
                              <td className="px-2.5 py-1 text-[#94A3B8]">{b.direction}</td>
                              <td className="px-2.5 py-1">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                    b.control_mode === "PhysicalLocked"
                                      ? "border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#FCD34D]"
                                      : "border-[#334155] bg-[#18202A] text-[#94A3B8]"
                                  }`}
                                >
                                  {b.control_mode}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "log" && (
          <div className="min-h-0 flex-1 p-1.5">
            <div className="inst-well h-full overflow-auto rounded p-2 font-mono text-[11px] leading-relaxed text-[var(--inst-ink-body)]">
              {logs.length === 0 ? (
                <div className="text-[var(--inst-dim)]">No log entries yet.</div>
              ) : (
                logs.map((line, i) => (
                  <div key={i} className="border-b border-[var(--inst-row-div)] py-0.5 break-all hover:bg-[var(--inst-row-hover)]">
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "reports" && (
          <div className="min-h-0 flex-1 overflow-auto p-2.5">
            {!sta ? (
              <div className="inst-well flex h-full items-center justify-center rounded p-4 text-[11px] text-[#64748B]">
                Run Synthesis from the Flow Navigator to compute XC7 utilization and estimated timing.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <div className="space-y-2.5 lg:col-span-5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="inst-readout rounded p-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                        WNS
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[13px] font-semibold tabular-nums ${
                          sta.wns_ns >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                        }`}
                      >
                        {sta.wns_ns.toFixed(3)} ns
                      </div>
                    </div>
                    <div className="inst-readout rounded p-2">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                        TNS
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[13px] font-semibold tabular-nums ${
                          sta.tns_ns >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                        }`}
                      >
                        {sta.tns_ns.toFixed(3)} ns
                      </div>
                    </div>
                    <div className="inst-readout rounded p-2">
                      <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                        <Gauge className="h-3 w-3 text-[#38BDF8]" />
                        Fmax
                      </div>
                      <div className="mt-0.5 font-mono text-[13px] font-semibold tabular-nums text-[#E6ECF2]">
                        {sta.achieved_fmax_mhz.toFixed(1)} MHz
                      </div>
                    </div>
                  </div>

                  <div className="inst-well space-y-2 rounded p-2.5">
                    {[
                      { label: "Slice LUTs", count: sta.utilization.total_luts, pct: sta.utilization.lut_pct },
                      { label: "Slice Registers (FF)", count: sta.utilization.ffs, pct: sta.utilization.ff_pct },
                      { label: "Block RAM (BRAM36)", count: sta.utilization.bram36_equiv, pct: sta.utilization.bram_pct },
                      { label: "DSP48E1", count: sta.utilization.dsp48e1, pct: sta.utilization.dsp_pct },
                    ].map((u) => {
                      const barColor =
                        u.pct >= 85
                          ? "bg-[#EF4444]"
                          : u.pct >= 60
                            ? "bg-[#F59E0B]"
                            : "bg-[#0EA5E9]";
                      return (
                        <div key={u.label} className="space-y-0.5">
                          <div className="flex justify-between font-mono text-[10.5px] text-[#CBD5E1]">
                            <span className="text-[#94A3B8]">{u.label}</span>
                            <span className="tabular-nums">
                              {u.count} <span className="text-[#64748B]">({u.pct.toFixed(2)}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-sm border border-[#1E2632] bg-[#070A0E]">
                            <div
                              className={`h-full ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(1, u.pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-7">
                  {sta.critical_path.length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#7D8C9F]">
                        <span className="font-bold">Critical Path</span>
                        <span className="tabular-nums text-[#94A3B8]">
                          Logic {sta.logic_delay_ns.toFixed(3)} ns / Route {sta.routing_delay_ns.toFixed(3)} ns
                        </span>
                      </div>
                      <div className="inst-well overflow-hidden rounded">
                        <table className="w-full border-collapse text-left font-mono text-[11px]">
                          <thead className="border-b border-[#25303F] bg-[#141A23] text-[10px] uppercase tracking-wider text-[#7D8C9F]">
                            <tr>
                              <th className="px-2.5 py-1">Cell / Port</th>
                              <th className="px-2.5 py-1">Type</th>
                              <th className="px-2.5 py-1 text-right">Incr (ns)</th>
                              <th className="px-2.5 py-1 text-right">Total (ns)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#171E28] text-[#D7E0EA]">
                            {sta.critical_path.map((step, idx) => (
                              <tr key={idx} className="hover:bg-[#131A24]">
                                <td className="px-2.5 py-1 text-[#E6ECF2]">{step.cell_name}</td>
                                <td className="px-2.5 py-1 text-[#7D8C9F]">{step.cell_type}</td>
                                <td className="px-2.5 py-1 text-right tabular-nums text-[#FCD34D]">
                                  +{step.incremental_delay_ns.toFixed(3)}
                                </td>
                                <td className="px-2.5 py-1 text-right font-semibold tabular-nums text-[#7DD3FC]">
                                  {step.cumulative_delay_ns.toFixed(3)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "asm" && (
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  ISA
                </span>
                <select
                  value={asmArch}
                  onChange={(e) => setAsmArch(e.target.value as "rv32i" | "rv16i_lite")}
                  className="inst-input px-2 py-0.5 font-mono text-[11px] font-medium"
                >
                  <option value="rv32i">RV32I (32-bit)</option>
                  <option value="rv16i_lite">RV16I-Lite (16-bit)</option>
                </select>
                {asmStatus && (
                  <span className="rounded border border-[#22C55E]/35 bg-[#22C55E]/10 px-2 py-0.5 font-mono text-[10px] text-[#86EFAC]">
                    {asmStatus}
                  </span>
                )}
                {asmError && (
                  <span className="rounded border border-[#EF4444]/40 bg-[#EF4444]/12 px-2 py-0.5 font-mono text-[10px] text-[#FCA5A5]">
                    {asmError}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleAssembleOnly()}
                  disabled={asmBusy}
                  className="inst-btn px-2.5 py-1 text-[11px] font-medium"
                >
                  <Play className="h-3 w-3 text-[#38BDF8]" />
                  Assemble
                </button>
                <button
                  type="button"
                  onClick={() => void handleAssembleAndLoadUart()}
                  disabled={asmBusy}
                  title={
                    connected
                      ? "Assemble and stream LOADB:<addr>:<hex> words over active UART COM port"
                      : "Connect to COM port first to stream LOADB words (will report clear offline error)"
                  }
                  className="inst-btn inst-btn-cyan px-2.5 py-1 text-[11px] font-semibold"
                >
                  <Upload className="h-3 w-3" />
                  Assemble &amp; Load (UART)
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunLockstepFuzz()}
                  disabled={fuzzBusy}
                  title="Differential lockstep verification against golden RV32I reference interpreter"
                  className="inst-btn inst-btn-green px-2.5 py-1 text-[11px] font-semibold"
                >
                  <FlaskConical className="h-3 w-3" />
                  {fuzzBusy ? "Fuzzing..." : "Run Lockstep Fuzz"}
                </button>
                <button
                  type="button"
                  onClick={() => setFuzzInjectBug((b) => !b)}
                  title="Inject synthetic DUT ALU LSB bug to verify mismatch detection"
                  className={`inst-btn px-2 py-1 text-[10.5px] font-medium ${
                    fuzzInjectBug ? "inst-btn-amber" : ""
                  }`}
                >
                  <Bug className="h-3 w-3" />
                  {fuzzInjectBug ? "Bug: ON" : "Inject Bug"}
                </button>
                <div className="flex items-center gap-1">
                  <select
                    value={regIndex}
                    onChange={(e) => setRegIndex(Number(e.target.value))}
                    className="inst-input px-1.5 py-0.5 font-mono text-[10.5px]"
                    title="Select RV32I register index (x0..x31) for UART REG: peek"
                  >
                    {Array.from({ length: 32 }, (_, idx) => (
                      <option key={idx} value={idx}>
                        x{idx}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleReadRegisterUart()}
                    disabled={!connected}
                    title="Read live CPU register via UART REG:<idx> command"
                    className="inst-btn px-2 py-1 text-[10.5px] font-medium"
                  >
                    <Eye className="h-3 w-3 text-[#38BDF8]" />
                    Read REG
                  </button>
                </div>
              </div>
            </div>
            {(fuzzReport || regReadout) && (
              <div className="inst-readout flex flex-wrap items-center justify-between gap-2 rounded px-2.5 py-1 font-mono text-[10.5px]">
                {fuzzReport && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0 text-[9.5px] font-bold ${
                        fuzzReport.passed
                          ? "border-[#22C55E]/45 bg-[#22C55E]/15 text-[#4ADE80]"
                          : "border-[#EF4444]/45 bg-[#EF4444]/15 text-[#F87171]"
                      }`}
                    >
                      {fuzzReport.passed ? "LOCKSTEP PASS" : "LOCKSTEP MISMATCH"}
                    </span>
                    <span className="text-[#CBD5E1]">{fuzzReport.summary}</span>
                    {fuzzReport.mismatch && (
                      <span className="text-[#FCA5A5]">
                        cyc {fuzzReport.mismatch.cycle} · PC 0x{fuzzReport.mismatch.pc.toString(16).padStart(4, "0")} · {fuzzReport.mismatch.mnemonic} ({fuzzReport.mismatch.insn_hex}) · {fuzzReport.mismatch.field}: exp {fuzzReport.mismatch.expected_hex} vs act {fuzzReport.mismatch.actual_hex}
                      </span>
                    )}
                  </div>
                )}
                {regReadout && (
                  <span className="text-[#7DD3FC]">UART {regReadout}</span>
                )}
              </div>
            )}
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 md:grid-cols-2">
              <textarea
                value={asmSource}
                onChange={(e) => setAsmSource(e.target.value)}
                spellCheck={false}
                className="inst-well h-full w-full resize-none rounded p-2.5 font-mono text-[11px] leading-relaxed text-[var(--inst-ink)] placeholder-[var(--inst-dim)] focus:border-[var(--inst-accent)] focus:outline-none"
                placeholder="Enter RV32I or RV16I-Lite assembly..."
              />
              <div className="inst-well h-full overflow-auto rounded p-2 font-mono text-[11px]">
                <div className="mb-1 flex items-center gap-3 border-b border-[var(--inst-hairline-soft)] pb-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--inst-muted)]">
                  <span className="w-10">ADDR</span>
                  <span className="w-24">HEX WORD</span>
                  <span>DISASSEMBLY / SOURCE</span>
                </div>
                {asmListing.length === 0 ? (
                  <div className="py-3 text-[var(--inst-dim)]">
                    Click <span className="text-[var(--inst-ink-body)]">Assemble</span> or{" "}
                    <span className="text-[var(--inst-accent-text)]">Assemble &amp; Load (UART)</span> to emit machine code.
                  </div>
                ) : (
                  asmListing.map((row) => (
                    <div
                      key={row.word_addr}
                      className="flex items-center gap-3 border-b border-[var(--inst-row-div)] py-0.5 tabular-nums hover:bg-[var(--inst-row-hover)]"
                    >
                      <span className="w-10 shrink-0 text-[var(--inst-accent-text)]">
                        0x{row.word_addr.toString(16).padStart(2, "0").toUpperCase()}
                      </span>
                      <span className="w-24 shrink-0 font-semibold text-[var(--inst-ok-text)]">
                        {row.hex}
                      </span>
                      <span className="truncate text-[var(--inst-ink-body)]">{row.source}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "runs" && (
          <div className="min-h-0 flex-1 overflow-auto p-2.5">
            <div className="inst-well overflow-hidden rounded">
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="border-b border-[#25303F] bg-[#141A23] text-[10px] uppercase tracking-wider text-[#7D8C9F]">
                  <tr>
                    <th className="px-3 py-1.5">Run Name</th>
                    <th className="px-3 py-1.5">Part</th>
                    <th className="px-3 py-1.5">Status</th>
                    <th className="px-3 py-1.5 text-right">LUTs</th>
                    <th className="px-3 py-1.5 text-right">FFs</th>
                    <th className="px-3 py-1.5 text-right">WNS (ns)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#171E28]">
                  <tr className="hover:bg-[#131A24]">
                    <td className="px-3 py-1.5 font-semibold text-[#E6ECF2]">synth_1</td>
                    <td className="px-3 py-1.5 text-[#94A3B8]">xc7z020clg400-1</td>
                    <td className="px-3 py-1.5">
                      {sta ? (
                        <span className="inline-flex items-center gap-1.5 rounded border border-[#22C55E]/40 bg-[#22C55E]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#86EFAC]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E] shadow-[0_0_5px_rgba(34,197,94,0.9)]" />
                          Complete
                        </span>
                      ) : (
                        <span className="text-[#64748B]">Not Run</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#CBD5E1]">
                      {sta ? sta.utilization.total_luts : "-"}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#CBD5E1]">
                      {sta ? sta.utilization.ffs : "-"}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-semibold tabular-nums ${
                        sta ? (sta.wns_ns >= 0 ? "text-[#4ADE80]" : "text-[#F87171]") : "text-[#64748B]"
                      }`}
                    >
                      {sta ? sta.wns_ns.toFixed(3) : "-"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
