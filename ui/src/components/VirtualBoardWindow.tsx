import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Lock,
  Move,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Unlock,
} from "lucide-react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { VirtualZ720Board } from "./VirtualZ720Board";
import type { DeviceTelemetryFrame, DrcReport, TargetMode } from "../types";

export function VirtualBoardWindow() {
  const [drc, setDrc] = useState<DrcReport | null>(null);
  const [telemetry, setTelemetry] = useState<DeviceTelemetryFrame | null>(null);
  const [fps, setFps] = useState(0);
  const frameCountRef = useRef(0);

  const [virtualInputsMask, setVirtualInputsMask] = useState(0);
  const [clockControl, setClockControl] = useState(1);
  const [calibrateMode, setCalibrateMode] = useState(false);
  const [pinDrawerOpen, setPinDrawerOpen] = useState(true);
  const [mockMode, setMockMode] = useState(false);
  const [targetMode, setTargetMode] = useState<TargetMode>("esp32_hil");
  const [espModel, setEspModel] = useState<string>(() => {
    try {
      return localStorage.getItem("openfpga_esp_model") ?? "esp32-s3-devkitc-1";
    } catch {
      return "esp32-s3-devkitc-1";
    }
  });
  const [overrideMask, setOverrideMask] = useState(0);
  const [virtualOverrideEnabled, setVirtualOverrideEnabled] = useState(false);

  // Default to Locked on physical FRDM-MCXA156 / ESP32 HIL, Unlocked in Mock HIL / Virtual Only
  useEffect(() => {
    const shouldUnlock = mockMode || targetMode === "virtual_board";
    setVirtualOverrideEnabled(shouldUnlock);
    if (!shouldUnlock) {
      setVirtualInputsMask(0);
      invoke("update_virtual_inputs", {
        virtualInputsMask: 0,
        clockControl,
        targetHz: 1_000_000,
      }).catch(() => {});
    }
  }, [mockMode, targetMode, espModel]);

  // Auto-release virtual overrides (IN:0000) when Virtual Board closes or unmounts
  useEffect(() => {
    const releaseOverrides = () => {
      setVirtualOverrideEnabled(false);
      setVirtualInputsMask(0);
      invoke("update_virtual_inputs", {
        virtualInputsMask: 0,
        clockControl: 1,
        targetHz: 1_000_000,
      }).catch(() => {});
    };

    window.addEventListener("beforeunload", releaseOverrides);
    let unlistenClose: (() => void) | undefined;
    getCurrentWebviewWindow()
      .onCloseRequested(() => {
        releaseOverrides();
      })
      .then((unlisten) => {
        unlistenClose = unlisten;
      })
      .catch(() => {});

    return () => {
      window.removeEventListener("beforeunload", releaseOverrides);
      unlistenClose?.();
      releaseOverrides();
    };
  }, []);

  useEffect(() => {
    invoke<DrcReport | null>("get_active_drc")
      .then((res) => {
        if (res) setDrc(res);
      })
      .catch(() => {});

    invoke<boolean>("get_mock_mode")
      .then((m) => setMockMode(Boolean(m)))
      .catch(() => {});

    invoke<TargetMode>("get_target_mode")
      .then((t) => setTargetMode(t))
      .catch(() => {});

    const unlistenHilMode = listen<boolean>("hil-mode-changed", (e) => {
      setMockMode(Boolean(e.payload));
    });

    const unlistenTargetMode = listen<TargetMode>("target-mode-changed", (e) => {
      setTargetMode(e.payload);
    });

    const unlistenEspModel = listen<string>("esp-model-changed", (e) => {
      setEspModel(e.payload);
    });

    const unlistenOverride = listen<number>("virtual-override-changed", (e) => {
      setOverrideMask(e.payload);
    });

    const unlistenVirtIn = listen<number>("virtual-inputs-changed", (e) => {
      setVirtualInputsMask(e.payload);
    });

    const unlistenTelem = listen<DeviceTelemetryFrame>("hil-telemetry", (e) => {
      setTelemetry(e.payload);
      frameCountRef.current += 1;
    });

    const unlistenDrc = listen<DrcReport>("drc-updated", (e) => {
      setDrc(e.payload);
    });

    const unlistenProject = listen("project-changed", () => {
      setDrc(null);
      setTelemetry(null);
      setFps(0);
      setVirtualInputsMask(0);
    });

    const timer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    return () => {
      window.clearInterval(timer);
      unlistenTelem.then((fn) => fn()).catch(() => {});
      unlistenDrc.then((fn) => fn()).catch(() => {});
      unlistenProject.then((fn) => fn()).catch(() => {});
      unlistenHilMode.then((fn) => fn()).catch(() => {});
      unlistenTargetMode.then((fn) => fn()).catch(() => {});
      unlistenEspModel.then((fn) => fn()).catch(() => {});
      unlistenOverride.then((fn) => fn()).catch(() => {});
      unlistenVirtIn.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const sendInputs = async (nextMask: number, nextClock: number) => {
    setVirtualInputsMask(nextMask);
    setClockControl(nextClock);
    try {
      await invoke("update_virtual_inputs", {
        virtualInputsMask: nextMask,
        clockControl: nextClock,
        targetHz: 1_000_000,
      });
    } catch {
      // Ignore if HIL session is not connected yet
    }
  };

  const handleToggleOverrideBit = async (bit: number, nextEnabled: boolean) => {
    try {
      const next = await invoke<number>("set_virtual_override", {
        bitMask: 1 << bit,
        enabled: nextEnabled,
      });
      setOverrideMask(next);
    } catch {
      // Ignore if backend unavailable
    }
  };

  const toggleGlobalOverride = async () => {
    const next = !virtualOverrideEnabled;
    setVirtualOverrideEnabled(next);
    if (!next) {
      await sendInputs(0, clockControl);
    }
  };

  const outputsMask = telemetry?.outputs_mask ?? 0;
  const physicalInputsMask = telemetry?.physical_inputs_mask ?? 0;

  const inputBindings =
    drc?.bindings.filter((b) => b.direction === "Input") ?? [];
  const outputBindings =
    drc?.bindings.filter((b) => b.direction === "Output") ?? [];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F8F9FA]">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-[#F0F0F0] px-3 select-none">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">
            Virtual Z7-20 Hardware Target
          </span>
          <span className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5A626A]">
            {espModel === "frdm_mcxa156"
              ? mockMode
                ? "FRDM-MCXA156 (Mock HIL)"
                : "FRDM-MCXA156 HIL Mirror"
              : "ESP32-S3 HIL Mirror"}
          </span>
          <button
            type="button"
            disabled={mockMode || targetMode === "virtual_board"}
            onClick={toggleGlobalOverride}
            title={
              virtualOverrideEnabled
                ? "Click to lock to physical board buttons (sends IN:0000)"
                : "Click to unlock Virtual Board switch/button overrides"
            }
            className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
              virtualOverrideEnabled
                ? "border-[#0066B8] bg-[#E8F1FB] text-[#005299] hover:bg-[#D5E6FA]"
                : "border-[#B25E00] bg-[#FFF4E5] text-[#B25E00] hover:bg-[#FFE8CC]"
            } disabled:opacity-75`}
          >
            {virtualOverrideEnabled ? (
              <Unlock className="h-3 w-3" />
            ) : (
              <Lock className="h-3 w-3" />
            )}
            {virtualOverrideEnabled ? "Unlocked · Virtual Override" : "Locked · Board Controls"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            {[
              { id: 1, label: "Run", icon: Play },
              { id: 0, label: "Pause", icon: Pause },
              { id: 2, label: "Step", icon: StepForward },
              { id: 3, label: "Reset", icon: RotateCcw },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => sendInputs(virtualInputsMask, id)}
                className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                  clockControl === id
                    ? "border-[#0066B8] bg-[#DCEBF7] text-[#0066B8]"
                    : "border-[#C8CDD2] bg-white text-[#1E1E1E] hover:bg-[#E6E8EB]"
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCalibrateMode((v) => !v)}
            title="Drag switches, buttons, and LEDs to align with board photo"
            className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
              calibrateMode
                ? "border-[#B25E00] bg-[#FFF4E5] text-[#B25E00]"
                : "border-[#C8CDD2] bg-white text-[#1E1E1E] hover:bg-[#E6E8EB]"
            }`}
          >
            <Move className="h-3 w-3" />
            {calibrateMode ? "Done Calibrating" : "Calibrate"}
          </button>

          <div className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#1E1E1E]">
            <Activity
              className={`h-3 w-3 ${
                telemetry ? "text-[#1A7F37]" : "text-[#5A626A]"
              }`}
            />
            <span>{fps} FPS</span>
            <span className="text-[#C8CDD2]">|</span>
            <span className="text-[#5A626A]">
              cyc {telemetry ? telemetry.sim_cycles.toLocaleString() : "0"}
            </span>
          </div>
        </div>
      </header>

      <VirtualZ720Board
        drc={drc}
        telemetry={telemetry}
        virtualInputsMask={virtualInputsMask}
        overrideMask={overrideMask}
        calibrateMode={calibrateMode}
        mockMode={mockMode}
        targetMode={targetMode}
        espModel={espModel}
        virtualOverrideEnabled={virtualOverrideEnabled}
        onUpdateInputs={(mask) => sendInputs(mask, clockControl)}
        onToggleOverrideBit={handleToggleOverrideBit}
      />

      {/* Live Pin I/O (ESP32-S3 <-> Z7-20) Mirror Drawer */}
      <section className="shrink-0 border-t border-[#C8CDD2] bg-white">
        <button
          type="button"
          onClick={() => setPinDrawerOpen((v) => !v)}
          className="flex h-7 w-full items-center justify-between bg-[#E6E8EB] px-3 text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#DCE0E4]"
        >
          <span>
            Live Pin I/O (ESP32-S3 &harr; Z7-20)
            {drc ? ` — ${drc.bindings.length} mapped pins` : " — No XDC bound"}
          </span>
          {pinDrawerOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#5A626A]" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-[#5A626A]" />
          )}
        </button>

        {pinDrawerOpen && (
          <div className="grid max-h-48 grid-cols-1 gap-3 overflow-y-auto p-2.5 md:grid-cols-2">
            {/* Inputs Table */}
            <div className="rounded border border-[#C8CDD2]">
              <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#F5F6F7] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5A626A]">
                <span>
                  Used Inputs ({virtualOverrideEnabled ? "Virtual Override" : "Board Controls"})
                </span>
                {!(mockMode || targetMode === "virtual_board") && (
                  <button
                    type="button"
                    onClick={toggleGlobalOverride}
                    className={`flex items-center gap-1 rounded border px-1.5 py-0 text-[9px] font-bold normal-case ${
                      virtualOverrideEnabled
                        ? "border-[#0066B8] bg-[#E8F1FB] text-[#005299]"
                        : "border-[#B25E00] bg-[#FFF4E5] text-[#B25E00]"
                    }`}
                  >
                    {virtualOverrideEnabled ? (
                      <Unlock className="h-2.5 w-2.5" />
                    ) : (
                      <Lock className="h-2.5 w-2.5" />
                    )}
                    {virtualOverrideEnabled ? "Lock to Board" : "Unlock Override"}
                  </button>
                )}
              </div>
              {inputBindings.length === 0 ? (
                <div className="p-2 text-[11px] text-[#5A626A]">
                  No input pins constrained in active XDC.
                </div>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-[11px]">
                  <thead className="border-b border-[#E6E8EB] bg-[#F8F9FA] text-[10px] text-[#5A626A]">
                    <tr>
                      <th className="px-2 py-1">Port</th>
                      <th className="px-2 py-1">Z7-20</th>
                      <th className="px-2 py-1">ESP32</th>
                      <th className="px-2 py-1">Source</th>
                      <th className="px-2 py-1 text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EB]">
                    {inputBindings.map((b) => {
                      const bit = b.bit_index ?? 0;
                      const isVirtualOnly = targetMode === "virtual_board";
                      const isEsp32Only = targetMode === "esp32_hil" && !mockMode;
                      const isMixedMode = targetMode === "esp32_hil" && mockMode;
                      const isBoundPhys = !isVirtualOnly && b.control_mode === "PhysicalLocked";
                      const isOverridden = ((overrideMask >> bit) & 1) === 1;
                      const isPhys = isBoundPhys && !virtualOverrideEnabled && (isEsp32Only || !isOverridden);
                      const val = isPhys
                        ? (physicalInputsMask >> bit) & 1
                        : (virtualInputsMask >> bit) & 1;
                      return (
                        <tr key={b.port_name}>
                          <td className="px-2 py-0.5 font-medium">{b.port_name}</td>
                          <td className="px-2 py-0.5 text-[#5A626A]">
                            {b.package_pin}
                          </td>
                          <td className="px-2 py-0.5">GPIO{b.esp32_gpio}</td>
                          <td className="px-2 py-0.5">
                            <span
                              className={`rounded px-1 text-[9px] font-semibold ${
                                isPhys
                                  ? "bg-[#FFF4E5] text-[#B25E00]"
                                  : isMixedMode && isOverridden
                                    ? "bg-[#E8F1FB] text-[#005299]"
                                    : "bg-[#F0F0F0] text-[#5A626A]"
                              }`}
                            >
                              {isPhys
                                ? `HW GPIO${b.esp32_gpio}`
                                : isMixedMode && isOverridden
                                  ? "VIRT (Override)"
                                  : "VIRT"}
                            </span>
                            {isMixedMode && isBoundPhys && (
                              <button
                                type="button"
                                onClick={() => handleToggleOverrideBit(bit, !isOverridden)}
                                className="ml-1.5 rounded border border-[#C8CDD2] bg-white px-1 py-0 text-[9px] text-[#0066B8] hover:bg-[#E8F1FB]"
                                title={
                                  isOverridden
                                    ? "Lock back to physical ESP32 GPIO (VIRT_REL)"
                                    : "Unlock to override ESP32 input from Virtual Board"
                                }
                              >
                                {isOverridden ? "Lock HW" : "Unlock"}
                              </button>
                            )}
                          </td>
                          <td className="px-2 py-0.5 text-right">
                            <span
                              className={`inline-block min-w-5 rounded px-1.5 text-center text-[10px] font-bold ${
                                val === 1
                                  ? "bg-[#E6F4EA] text-[#1A7F37]"
                                  : "bg-[#F0F0F0] text-[#5A626A]"
                              }`}
                            >
                              {val}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Outputs Table */}
            <div className="rounded border border-[#C8CDD2]">
              <div className="border-b border-[#C8CDD2] bg-[#F5F6F7] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5A626A]">
                Outputs (Design &rarr; Z7-20 &amp; ESP32-S3 GPIO)
              </div>
              {outputBindings.length === 0 ? (
                <div className="p-2 text-[11px] text-[#5A626A]">
                  No output pins constrained in active XDC.
                </div>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-[11px]">
                  <thead className="border-b border-[#E6E8EB] bg-[#F8F9FA] text-[10px] text-[#5A626A]">
                    <tr>
                      <th className="px-2 py-1">Port</th>
                      <th className="px-2 py-1">Z7-20</th>
                      <th className="px-2 py-1">ESP32</th>
                      <th className="px-2 py-1 text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EB]">
                    {outputBindings.map((b) => {
                      const bit = b.bit_index ?? 0;
                      const val = (outputsMask >> bit) & 1;
                      return (
                        <tr key={b.port_name}>
                          <td className="px-2 py-0.5 font-medium">{b.port_name}</td>
                          <td className="px-2 py-0.5 text-[#5A626A]">
                            {b.package_pin}
                          </td>
                          <td className="px-2 py-0.5">GPIO{b.esp32_gpio}</td>
                          <td className="px-2 py-0.5 text-right">
                            <span
                              className={`inline-block min-w-5 rounded px-1.5 text-center text-[10px] font-bold ${
                                val === 1
                                  ? "bg-[#E6F4EA] text-[#1A7F37]"
                                  : "bg-[#F0F0F0] text-[#5A626A]"
                              }`}
                            >
                              {val}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
