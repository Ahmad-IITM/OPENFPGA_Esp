import { AlertTriangle, CheckCircle2, Gauge, ShieldAlert } from "lucide-react";
import type { DrcReport, StaReport } from "../types";

export type BottomTab = "drc" | "sta" | "console";

interface EngineeringDrawerProps {
  activeTab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  drc: DrcReport | null;
  sta: StaReport | null;
  logs: string[];
}

export function EngineeringDrawer({
  activeTab,
  onTabChange,
  drc,
  sta,
  logs,
}: EngineeringDrawerProps) {
  const errCount = drc?.errors.length ?? 0;
  const warnCount = drc?.warnings.length ?? 0;

  return (
    <section className="flex h-60 shrink-0 flex-col border-t border-[#C8CDD2] bg-white">
      <div className="flex h-7 items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 select-none">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTabChange("drc")}
            className={`rounded-t px-2.5 py-1 text-[11px] font-medium ${
              activeTab === "drc"
                ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                : "text-[#5A626A] hover:text-[#1E1E1E]"
            }`}
          >
            Messages / DRC
            {drc && (
              <span className="ml-1.5 font-mono text-[10px] text-[#5A626A]">
                ({drc.bindings.length} pins
                {errCount > 0 ? `, ${errCount} err` : ""}
                {warnCount > 0 ? `, ${warnCount} warn` : ""})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange("sta")}
            className={`rounded-t px-2.5 py-1 text-[11px] font-medium ${
              activeTab === "sta"
                ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                : "text-[#5A626A] hover:text-[#1E1E1E]"
            }`}
          >
            Timing &amp; Utilization
          </button>

          <button
            type="button"
            onClick={() => onTabChange("console")}
            className={`rounded-t px-2.5 py-1 text-[11px] font-medium ${
              activeTab === "console"
                ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                : "text-[#5A626A] hover:text-[#1E1E1E]"
            }`}
          >
            Tcl / Log Console
            {logs.length > 0 && (
              <span className="ml-1.5 font-mono text-[10px] text-[#5A626A]">
                ({logs.length})
              </span>
            )}
          </button>
        </div>

        {activeTab === "sta" && sta?.is_estimated_model && (
          <span className="rounded border border-[#B25E00]/40 bg-[#FFF4E5] px-2 py-0.5 font-mono text-[10px] text-[#B25E00]">
            Estimated Educational Timing Model (Not Vivado Sign-off)
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {activeTab === "drc" &&
          (!drc ? (
            <div className="flex h-full items-center justify-center text-xs text-[#5A626A]">
              Click Validate XDC / DRC to inspect ESP32-S3 N16R8 pin bindings and DRC diagnostics.
            </div>
          ) : (
            <div className="space-y-2.5">
              {drc.errors.length > 0 && (
                <div className="space-y-1 rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2 text-xs text-[#C42B1C]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Hard DRC Errors ({drc.errors.length})
                  </div>
                  {drc.errors.map((err, i) => (
                    <div key={i} className="font-mono text-[11px]">
                      L{err.line} [{err.port_name}]: {JSON.stringify(err.kind)}
                    </div>
                  ))}
                </div>
              )}

              {drc.warnings.length > 0 && (
                <div className="space-y-1 rounded border border-[#B25E00]/40 bg-[#FFF4E5] p-2 text-xs text-[#B25E00]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Strapping Warnings ({drc.warnings.length})
                  </div>
                  {drc.warnings.map((warn, i) => (
                    <div key={i} className="font-mono text-[11px]">
                      L{warn.line} [{warn.port_name}]: {JSON.stringify(warn.kind)}
                    </div>
                  ))}
                </div>
              )}

              {drc.errors.length === 0 && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#1A7F37]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ESP32-S3 N16R8 DRC Clean
                </div>
              )}

              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="border-b border-[#C8CDD2] bg-[#F8F9FA] text-[#5A626A]">
                  <tr>
                    <th className="px-2 py-1">Port</th>
                    <th className="px-2 py-1">Z7-20 Pin</th>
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
                      <td className="px-2 py-1">GPIO{b.esp32_gpio}</td>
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
            </div>
          ))}

        {activeTab === "sta" &&
          (!sta ? (
            <div className="flex h-full items-center justify-center text-xs text-[#5A626A]">
              Run Synthesis &amp; STA from the Flow Navigator to compute XC7 utilization and estimated timing.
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
          ))}

        {activeTab === "console" && (
          <div className="space-y-0.5 font-mono text-[11px] text-[#1E1E1E]">
            {logs.length === 0 ? (
              <div className="text-[#5A626A]">No log messages yet.</div>
            ) : (
              logs.map((line, i) => (
                <div key={i} className="border-b border-[#F0F0F0] py-0.5">
                  {line}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
