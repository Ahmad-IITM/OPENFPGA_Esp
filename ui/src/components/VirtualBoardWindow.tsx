import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  Lock,
  Move,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  StepBack,
  StepForward,
  Unlock,
  Zap,
} from "lucide-react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { VirtualZ720Board } from "./VirtualZ720Board";
import type { DeviceTelemetryFrame, DrcReport, TargetMode } from "../types";

interface TurboHostStatus {
  enabled: boolean;
  worker_threads: number;
  batch_cycles: number;
  total_host_cycles: number;
  simulated_mhz: number;
  split_brain_active: boolean;
}

interface CycleSnapshot {
  cycle: number;
  inputs_mask: number;
  outputs_mask: number;
  state_hash: number;
}

type FaultKind = "stuck_at0" | "stuck_at1" | "bit_flip_seu";

interface FaultSweepEntry {
  net_name: string;
  kind: FaultKind;
  golden_outputs: number;
  faulted_outputs: number;
  classification: "fault_tolerant" | "critical_failure";
}

interface FaultSweepReport {
  threads_used: number;
  total_cases: number;
  critical_count: number;
  tolerant_count: number;
  entries: FaultSweepEntry[];
}

const FRDM_MCXA156_PIN_LABELS: Record<string, string> = {
  H16: "P3_1 (CLK)",
  M20: "P1_8 (D0)",
  M19: "P1_9 (D1)",
  D19: "P1_7 (SW2)",
  D20: "P0_6 / P3_29 (SW3)",
  L20: "P1_4",
  L19: "P1_5",
  R14: "P2_0",
  P14: "P2_1",
  N16: "P2_2",
  M14: "P2_3",
  N15: "P3_12 (D12-R)",
  G17: "P3_13 (D12-G)",
  L15: "P3_0 (D12-B)",
  M15: "P2_4",
  L14: "P2_5",
  G14: "P2_6",
  Y18: "P2_12 (JA0)",
  Y19: "P2_13 (JA1)",
  Y16: "P2_16 (JA2)",
  Y17: "P2_17 (JA3)",
  W14: "P3_14 (JB0)",
  Y14: "P3_15 (JB1)",
};

function getTargetMeta(
  targetMode: TargetMode,
  espModel: string,
  mockMode: boolean,
): {
  windowTitle: string;
  headerBadge: string;
  boardLabel: string;
  hostColLabel: string;
  isFrdm: boolean;
  isVirtualOnly: boolean;
  isRealFpga: boolean;
} {
  if (targetMode === "virtual_board") {
    return {
      windowTitle: "Virtual Z7-20 Only — OpenFPGA-ESP",
      headerBadge: "Virtual Z7-20 Only",
      boardLabel: "Virtual Z7-20",
      hostColLabel: "Virtual",
      isFrdm: false,
      isVirtualOnly: true,
      isRealFpga: false,
    };
  }
  if (targetMode === "real_fpga") {
    return {
      windowTitle: "Virtual Z7-20 · Real FPGA (JTAG) — OpenFPGA-ESP",
      headerBadge: "Real FPGA (JTAG)",
      boardLabel: "Real FPGA",
      hostColLabel: "JTAG Pin",
      isFrdm: false,
      isVirtualOnly: false,
      isRealFpga: true,
    };
  }
  if (espModel === "frdm_mcxa156") {
    return {
      windowTitle: mockMode
        ? "Virtual Z7-20 · NXP FRDM-MCXA156 (Mock HIL)"
        : "Virtual Z7-20 · NXP FRDM-MCXA156 HIL",
      headerBadge: mockMode ? "NXP FRDM-MCXA156 (Mock)" : "NXP FRDM-MCXA156 HIL",
      boardLabel: "NXP FRDM-MCXA156",
      hostColLabel: "MCU Pin",
      isFrdm: true,
      isVirtualOnly: false,
      isRealFpga: false,
    };
  }
  if (espModel === "esp32-s2-devkitm-1") {
    return {
      windowTitle: mockMode
        ? "Virtual Z7-20 · ESP32-S2 (Mock HIL)"
        : "Virtual Z7-20 · ESP32-S2 HIL",
      headerBadge: mockMode ? "ESP32-S2 (Mock)" : "ESP32-S2 HIL",
      boardLabel: "ESP32-S2",
      hostColLabel: "ESP32-S2",
      isFrdm: false,
      isVirtualOnly: false,
      isRealFpga: false,
    };
  }
  return {
    windowTitle: mockMode
      ? "Virtual Z7-20 · ESP32-S3 (Mock HIL)"
      : "Virtual Z7-20 · ESP32-S3 HIL",
    headerBadge: mockMode ? "ESP32-S3 (Mock)" : "ESP32-S3 HIL",
    boardLabel: "ESP32-S3",
    hostColLabel: "ESP32-S3",
    isFrdm: false,
    isVirtualOnly: false,
    isRealFpga: false,
  };
}

function formatHostPin(
  packagePin: string,
  esp32Gpio: number,
  meta: ReturnType<typeof getTargetMeta>,
): string {
  if (meta.isVirtualOnly) return "VIRT";
  if (meta.isRealFpga) return packagePin || "JTAG";
  if (meta.isFrdm) {
    return FRDM_MCXA156_PIN_LABELS[packagePin.trim().toUpperCase()] ?? "Unmapped";
  }
  return esp32Gpio > 0 ? `GPIO${esp32Gpio}` : "Unmapped";
}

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

  const [hostAccel, setHostAccel] = useState<TurboHostStatus>({
    enabled: false,
    worker_threads: 4,
    batch_cycles: 1000,
    total_host_cycles: 0,
    simulated_mhz: 0.05,
    split_brain_active: false,
  });
  const [snapshots, setSnapshots] = useState<CycleSnapshot[]>([]);
  const [selectedSnapIdx, setSelectedSnapIdx] = useState<number | null>(null);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [faultOpen, setFaultOpen] = useState(false);
  const [faultNet, setFaultNet] = useState("ld4_g");
  const [faultReport, setFaultReport] = useState<FaultSweepReport | null>(null);
  const [faultStatus, setFaultStatus] = useState<string | null>(null);
  const clockControlRef = useRef(clockControl);
  const stepInFlightRef = useRef(false);

  const targetMeta = useMemo(
    () => getTargetMeta(targetMode, espModel, mockMode),
    [targetMode, espModel, mockMode],
  );

  // Dynamically update both document.title and the native Tauri window title
  useEffect(() => {
    document.title = targetMeta.windowTitle;
    getCurrentWebviewWindow()
      .setTitle(targetMeta.windowTitle)
      .catch(() => {});
  }, [targetMeta.windowTitle]);

  useEffect(() => {
    clockControlRef.current = clockControl;
  }, [clockControl]);

  // Default to Locked on physical FRDM-MCXA156 / ESP32 HIL, Unlocked in Mock HIL / Virtual Only
  useEffect(() => {
    const shouldUnlock = mockMode || targetMode === "virtual_board";
    setVirtualOverrideEnabled(shouldUnlock);
    if (!shouldUnlock) {
      setVirtualInputsMask(0);
      invoke("update_virtual_inputs", {
        virtualInputsMask: 0,
        clockControl: clockControlRef.current,
        targetHz: 1_000_000,
      }).catch(() => {});
    }
  }, [mockMode, targetMode, espModel]);

  // Auto-release virtual overrides (IN:0000) when Virtual Board closes or unmounts without resuming a paused clock
  useEffect(() => {
    const releaseOverrides = () => {
      setVirtualOverrideEnabled(false);
      setVirtualInputsMask(0);
      invoke("update_virtual_inputs", {
        virtualInputsMask: 0,
        clockControl: clockControlRef.current,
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

    invoke<TurboHostStatus>("get_host_accel_status")
      .then((s) => setHostAccel(s))
      .catch(() => {});

    invoke<CycleSnapshot[]>("get_timeline_snapshots")
      .then((snaps) => {
        setSnapshots(snaps);
        setSelectedSnapIdx(snaps.length > 0 ? snaps.length - 1 : null);
      })
      .catch(() => {});

    const onStorage = (e: StorageEvent) => {
      if (e.key === "openfpga_esp_model" && e.newValue) {
        setEspModel(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);

    const unlistenHostAccel = listen<TurboHostStatus>("host-accel-changed", (e) => {
      setHostAccel(e.payload);
    });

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
      setSnapshots([]);
      setSelectedSnapIdx(null);
      setTimelineError(null);
      setFaultReport(null);
      setFaultStatus(null);
      invoke<TurboHostStatus>("get_host_accel_status")
        .then((s) => setHostAccel(s))
        .catch(() => {});
    });

    const timer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
      unlistenTelem.then((fn) => fn()).catch(() => {});
      unlistenDrc.then((fn) => fn()).catch(() => {});
      unlistenProject.then((fn) => fn()).catch(() => {});
      unlistenHilMode.then((fn) => fn()).catch(() => {});
      unlistenTargetMode.then((fn) => fn()).catch(() => {});
      unlistenEspModel.then((fn) => fn()).catch(() => {});
      unlistenOverride.then((fn) => fn()).catch(() => {});
      unlistenVirtIn.then((fn) => fn()).catch(() => {});
      unlistenHostAccel.then((fn) => fn()).catch(() => {});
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
      try {
        const mask = await invoke<number>("release_virtual_override", {
          releaseMask: null,
        });
        setOverrideMask(mask);
      } catch {
        // Ignore if backend unavailable
      }
      await sendInputs(0, clockControl);
    }
  };

  // Run parallel host batch evaluation when Turbo Host Mode is enabled and clock is running
  useEffect(() => {
    if (!hostAccel.enabled || clockControl !== 1) return;
    const id = window.setInterval(() => {
      if (stepInFlightRef.current) return;
      stepInFlightRef.current = true;
      invoke<TurboHostStatus>("step_host_batch", {
        inputsMask: virtualInputsMask,
        batchCycles: 1000,
      })
        .then((s) => {
          setHostAccel(s);
          setTimelineError(null);
          return invoke<CycleSnapshot[]>("get_timeline_snapshots");
        })
        .then((snaps) => {
          setSnapshots(snaps);
          setSelectedSnapIdx(snaps.length > 0 ? snaps.length - 1 : null);
        })
        .catch((e) => {
          setTimelineError(String(e));
        })
        .finally(() => {
          stepInFlightRef.current = false;
        });
    }, 100);
    return () => window.clearInterval(id);
  }, [hostAccel.enabled, clockControl, virtualInputsMask]);

  const toggleTurboHost = async () => {
    try {
      const next = await invoke<TurboHostStatus>("set_turbo_host_mode", {
        enabled: !hostAccel.enabled,
      });
      setHostAccel(next);
    } catch {
      // ignore
    }
  };

  const toggleSplitBrain = async () => {
    try {
      const next = await invoke<TurboHostStatus>("set_split_brain_mode", {
        enabled: !hostAccel.split_brain_active,
      });
      setHostAccel(next);
    } catch {
      // ignore
    }
  };

  const handleRewind = async (targetCycle: number) => {
    setTimelineError(null);
    setClockControl(0);
    clockControlRef.current = 0;
    try {
      const rewound = await invoke<CycleSnapshot>("rewind_to_cycle", { targetCycle });
      setVirtualInputsMask(rewound.inputs_mask);
      const [snaps, status] = await Promise.all([
        invoke<CycleSnapshot[]>("get_timeline_snapshots"),
        invoke<TurboHostStatus>("get_host_accel_status"),
      ]);
      setSnapshots(snaps);
      setHostAccel(status);
      const idx = snaps.findIndex((s) => s.cycle === rewound.cycle);
      setSelectedSnapIdx(idx >= 0 ? idx : snaps.length > 0 ? snaps.length - 1 : null);
    } catch (e) {
      const msg = `Rewind failed: ${String(e)}`;
      setTimelineError(msg);
      setFaultStatus(msg);
    }
  };

  const handleClearFault = async () => {
    try {
      await invoke("clear_injected_fault");
      setFaultStatus("Injected fault cleared");
    } catch (e) {
      setFaultStatus(`Clear failed: ${String(e)}`);
    }
  };

  const handleInjectFault = async (kind: FaultKind) => {
    try {
      await invoke("inject_fault", {
        netName: faultNet,
        kind,
        targetCycle: hostAccel.total_host_cycles,
      });
      setFaultStatus(`Injected ${kind} on ${faultNet}`);
    } catch (e) {
      setFaultStatus(String(e));
    }
  };

  const handleRunFaultSweep = async () => {
    const nets = Array.from(
      new Set([
        faultNet,
        ...(drc?.bindings.map((b) => b.port_name) ?? ["ld4_r", "ld4_g", "ld4_b"]),
      ]),
    );
    try {
      const rep = await invoke<FaultSweepReport>("run_fault_sweep", {
        inputsMask: virtualInputsMask,
        nets,
      });
      setFaultReport(rep);
      setFaultStatus(
        `Sweep (${rep.threads_used}T): ${rep.critical_count} critical, ${rep.tolerant_count} tolerant`,
      );
    } catch (e) {
      setFaultStatus(String(e));
    }
  };

  const outputsMask = telemetry?.outputs_mask ?? 0;
  const physicalInputsMask = telemetry?.physical_inputs_mask ?? 0;

  const inputBindings =
    drc?.bindings.filter((b) => b.direction === "Input") ?? [];
  const outputBindings =
    drc?.bindings.filter((b) => b.direction === "Output") ?? [];

  const sliderValue =
    snapshots.length === 0
      ? 0
      : Math.min(snapshots.length - 1, Math.max(0, selectedSnapIdx ?? snapshots.length - 1));

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0B0E12] text-[#E6ECF2]">
      {/* Machined Outer Instrument Header — clean 2-row responsive layout, zero clipping at 1280×720–1920×1080 */}
      <header className="inst-toolbar shrink-0 select-none">
        {/* Band 1: Title, Active Target Board, Override Lock, Live Telemetry */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[#232C39]/70 px-3 py-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  telemetry
                    ? "bg-[#22C55E] shadow-[0_0_8px_rgba(34,197,94,0.9)]"
                    : "bg-[#64748B]"
                }`}
              />
              <span className="text-[12.5px] font-semibold tracking-wide text-[#F1F5F9]">
                Virtual Z7-20
              </span>
            </div>

            <span className="inst-readout shrink-0 rounded px-2 py-0.5 font-mono text-[10px] whitespace-nowrap text-[#94A3B8]">
              {targetMeta.headerBadge}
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
              className={`inst-btn shrink-0 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${
                virtualOverrideEnabled ? "inst-btn-cyan" : "inst-btn-amber"
              }`}
            >
              {virtualOverrideEnabled ? (
                <Unlock className="h-3 w-3 shrink-0" />
              ) : (
                <Lock className="h-3 w-3 shrink-0" />
              )}
              <span>{virtualOverrideEnabled ? "Unlocked · Virt" : "Locked · Board"}</span>
            </button>
          </div>

          {/* Recessed Digital Telemetry Readout */}
          <div className="inst-readout flex shrink-0 items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[10.5px] tabular-nums whitespace-nowrap">
            <Activity
              className={`h-3 w-3 shrink-0 ${
                telemetry ? "text-[#4ADE80]" : "text-[#64748B]"
              }`}
            />
            <span className="text-[#E6ECF2]">{fps} FPS</span>
            <span className="text-[#334155]">|</span>
            <span className="text-[#7DD3FC]">
              cyc {telemetry ? telemetry.sim_cycles.toLocaleString() : "0"}
            </span>
          </div>
        </div>

        {/* Band 2: Clock Controls & Co-Sim Tools (scrollable overflow guard on narrow widths, zero overlap) */}
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto px-3 py-1.5">
          {/* Clock control cluster */}
          <div className="inst-well flex shrink-0 items-center gap-0.5 rounded p-0.5">
            {[
              { id: 1, label: "Run", icon: Play, activeCls: "inst-btn-green" },
              { id: 0, label: "Pause", icon: Pause, activeCls: "inst-btn-amber" },
              { id: 2, label: "Step", icon: StepForward, activeCls: "inst-btn-cyan" },
              { id: 3, label: "Reset", icon: RotateCcw, activeCls: "inst-btn-red" },
            ].map(({ id, label, icon: Icon, activeCls }) => (
              <button
                key={id}
                type="button"
                onClick={() => sendInputs(virtualInputsMask, id)}
                className={`inst-btn shrink-0 px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap ${
                  clockControl === id ? activeCls : "border-transparent bg-transparent shadow-none"
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="h-4 w-px shrink-0 bg-[#28313F]" />

          <button
            type="button"
            onClick={() => void toggleTurboHost()}
            title="Turbo Host Mode (Multi-Core): evaluate CXXRTL batches on laptop CPU threads"
            className={`inst-btn shrink-0 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${
              hostAccel.enabled ? "inst-btn-green" : ""
            }`}
          >
            <Zap className={`h-3 w-3 shrink-0 ${hostAccel.enabled ? "text-[#4ADE80]" : "text-[#8B98A8]"}`} />
            <span>
              {hostAccel.enabled
                ? `Turbo ${hostAccel.worker_threads}C · ${hostAccel.simulated_mhz.toFixed(0)}MHz`
                : "Turbo Host"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleSplitBrain()}
            title={
              telemetry
                ? `Split-Brain Co-Sim: Laptop CPU runs RTL at multi-MHz, ${targetMeta.boardLabel} mirrors physical I/O over UART`
                : "Split-Brain Co-Sim (UART mirroring inactive until target hardware streams telemetry)"
            }
            className={`inst-btn shrink-0 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${
              hostAccel.split_brain_active ? "inst-btn-teal" : ""
            }`}
          >
            <Cpu className={`h-3 w-3 shrink-0 ${hostAccel.split_brain_active ? "text-[#2DD4BF]" : "text-[#8B98A8]"}`} />
            <span>Split-Brain</span>
            {hostAccel.split_brain_active && !telemetry && (
              <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-1 font-mono text-[8.5px] text-[#FCD34D]">
                NO UART
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setFaultOpen((o) => !o)}
            title="Live Fault Injection & Parallel Hardware Chaos Sweep"
            className={`inst-btn shrink-0 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${
              faultOpen ? "inst-btn-red" : ""
            }`}
          >
            <ShieldAlert className={`h-3 w-3 shrink-0 ${faultOpen ? "text-[#F87171]" : "text-[#8B98A8]"}`} />
            <span>Chaos / Fault</span>
          </button>

          <button
            type="button"
            onClick={() => setCalibrateMode((v) => !v)}
            title="Drag switches, buttons, and LEDs to align with board photo"
            className={`inst-btn ml-auto shrink-0 px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap ${
              calibrateMode ? "inst-btn-amber" : ""
            }`}
          >
            <Move className="h-3 w-3 shrink-0" />
            <span>{calibrateMode ? "Done Calibrating" : "Calibrate"}</span>
          </button>
        </div>
      </header>

      {/* Recessed Time-Travel Snapshots Bar */}
      {(hostAccel.enabled || snapshots.length > 0) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#25303F] bg-[#0E141C] px-3 py-1 text-[11px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.55)]">
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <History className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
              Time-Travel
            </span>
            <span className="inst-readout rounded px-1.5 py-0 font-mono text-[10px] tabular-nums text-[#CBD5E1]">
              {snapshots.length} snaps
            </span>
            <button
              type="button"
              disabled={snapshots.length === 0}
              onClick={() => {
                const target = Math.max(0, hostAccel.total_host_cycles - 1000);
                void handleRewind(target);
              }}
              className="inst-btn shrink-0 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap"
            >
              <StepBack className="h-3 w-3 text-[#38BDF8]" />
              <span>Step Back (-1000)</span>
            </button>
            {timelineError && (
              <span className="rounded border border-[#EF4444]/40 bg-[#EF4444]/12 px-1.5 py-0 font-mono text-[10px] text-[#FCA5A5]">
                {timelineError}
              </span>
            )}
          </div>
          {snapshots.length > 1 && (
            <div className="flex min-w-[180px] flex-1 items-center gap-2">
              <input
                type="range"
                min={0}
                max={snapshots.length - 1}
                value={sliderValue}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setSelectedSnapIdx(idx);
                  const snap = snapshots[idx];
                  if (snap) void handleRewind(snap.cycle);
                }}
                className="h-1.5 w-full cursor-pointer accent-[#0EA5E9]"
              />
              <span className="inst-readout shrink-0 rounded px-1.5 py-0 font-mono text-[10px] tabular-nums whitespace-nowrap text-[#7DD3FC]">
                cyc {hostAccel.total_host_cycles.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Recessed Chaos / Fault Injection Bar */}
      {faultOpen && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[#EF4444]/35 bg-[#190F12] px-3 py-1.5 text-[11px] shadow-[inset_0_2px_5px_rgba(0,0,0,0.6)]">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="mr-0.5 shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#F87171]">
              Fault Inject
            </span>
            <input
              type="text"
              value={faultNet}
              onChange={(e) => setFaultNet(e.target.value)}
              className="inst-input w-28 shrink-0 px-1.5 py-0.5 font-mono text-[11px]"
              placeholder="net/port"
            />
            <button
              type="button"
              onClick={() => void handleInjectFault("stuck_at0")}
              className="inst-btn shrink-0 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#FCA5A5] hover:border-[#EF4444]/60"
            >
              Stuck-At-0
            </button>
            <button
              type="button"
              onClick={() => void handleInjectFault("stuck_at1")}
              className="inst-btn shrink-0 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#FCA5A5] hover:border-[#EF4444]/60"
            >
              Stuck-At-1
            </button>
            <button
              type="button"
              onClick={() => void handleInjectFault("bit_flip_seu")}
              className="inst-btn shrink-0 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#FCD34D] hover:border-[#F59E0B]/60"
            >
              SEU Bit-Flip
            </button>
            <button
              type="button"
              onClick={() => void handleClearFault()}
              className="inst-btn shrink-0 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#CBD5E1] hover:border-[#475569]"
              title="Clear any active injected fault"
            >
              Clear Fault
            </button>
            <button
              type="button"
              onClick={() => void handleRunFaultSweep()}
              className="inst-btn inst-btn-red shrink-0 px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
            >
              Run Fault Sweep
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            {faultStatus && <span className="text-[#FCA5A5]">{faultStatus}</span>}
            {faultReport && (
              <span className="inst-readout shrink-0 rounded px-1.5 py-0.5 tabular-nums whitespace-nowrap text-[#E6ECF2]">
                <span className="text-[#F87171]">{faultReport.critical_count} Critical</span>
                <span className="mx-1 text-[#475569]">/</span>
                <span className="text-[#4ADE80]">{faultReport.tolerant_count} Tolerant</span>
              </span>
            )}
          </div>
        </div>
      )}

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

      {/* Live Pin I/O Mirror Drawer (Dynamically labeled per active target board) */}
      <section className="shrink-0 border-t border-[#28313F] bg-[#0F1318]">
        <button
          type="button"
          onClick={() => setPinDrawerOpen((v) => !v)}
          className="inst-toolbar flex h-7 w-full items-center justify-between gap-2 px-3 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#C7D2DE] hover:text-[#F1F5F9]"
        >
          <span className="min-w-0 truncate">
            Live Pin I/O ({targetMeta.boardLabel} &harr; Z7-20)
            <span className="ml-2 font-mono text-[10px] font-normal normal-case tracking-normal text-[#7D8C9F]">
              {drc ? `${drc.bindings.length} mapped pins` : "No XDC bound"}
            </span>
          </span>
          {pinDrawerOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#7D8C9F]" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#7D8C9F]" />
          )}
        </button>

        {pinDrawerOpen && (
          <div className="grid max-h-48 grid-cols-1 gap-2.5 overflow-y-auto bg-[#0B0F14] p-2.5 md:grid-cols-2">
            {/* Inputs Table */}
            <div className="inst-well overflow-x-auto rounded">
              <div className="flex items-center justify-between gap-2 border-b border-[#25303F] bg-[#141A23] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-[#8B98A8]">
                <span className="truncate">
                  Inputs ({virtualOverrideEnabled ? "Virtual Override" : "Board Controls"})
                </span>
                {!(mockMode || targetMode === "virtual_board") && (
                  <button
                    type="button"
                    onClick={toggleGlobalOverride}
                    className={`inst-btn shrink-0 px-1.5 py-0 text-[9px] font-bold normal-case whitespace-nowrap ${
                      virtualOverrideEnabled ? "inst-btn-cyan" : "inst-btn-amber"
                    }`}
                  >
                    {virtualOverrideEnabled ? (
                      <Unlock className="h-2.5 w-2.5" />
                    ) : (
                      <Lock className="h-2.5 w-2.5" />
                    )}
                    <span>{virtualOverrideEnabled ? "Lock" : "Unlock"}</span>
                  </button>
                )}
              </div>
              {inputBindings.length === 0 ? (
                <div className="p-2.5 text-[11px] text-[#64748B]">
                  No input pins constrained in active XDC.
                </div>
              ) : (
                <table className="w-full min-w-[340px] border-collapse text-left font-mono text-[10.5px]">
                  <thead className="border-b border-[#1E2632] bg-[#0E131A] text-[9.5px] uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-2 py-1 whitespace-nowrap">Port</th>
                      <th className="px-2 py-1 whitespace-nowrap">Z7-20</th>
                      <th className="px-2 py-1 whitespace-nowrap">{targetMeta.hostColLabel}</th>
                      <th className="px-2 py-1 whitespace-nowrap">Source</th>
                      <th className="px-2 py-1 text-right whitespace-nowrap">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#151C26]">
                    {inputBindings.map((b) => {
                      const bit = b.bit_index ?? 0;
                      const isEsp32OrFrdmOnly = targetMode === "esp32_hil" && !mockMode;
                      const isMixedMode = targetMode === "esp32_hil" && mockMode;
                      const isBoundPhys = !targetMeta.isVirtualOnly && b.control_mode === "PhysicalLocked";
                      const isOverridden = ((overrideMask >> bit) & 1) === 1;
                      const isPhys = isBoundPhys && !virtualOverrideEnabled && (isEsp32OrFrdmOnly || !isOverridden);
                      const val = isPhys
                        ? (physicalInputsMask >> bit) & 1
                        : (virtualInputsMask >> bit) & 1;
                      const hostPin = formatHostPin(b.package_pin, b.esp32_gpio, targetMeta);
                      return (
                        <tr key={b.port_name} className="hover:bg-[#121821]">
                          <td className="px-2 py-0.5 font-medium whitespace-nowrap text-[#E6ECF2]">
                            {b.port_name}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap text-[#8B98A8]">
                            {b.package_pin}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap text-[#7DD3FC]">
                            {hostPin}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap">
                            <span
                              className={`rounded border px-1 py-0 text-[9px] font-semibold ${
                                isPhys
                                  ? "border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#FCD34D]"
                                  : isMixedMode && isOverridden
                                    ? "border-[#0EA5E9]/40 bg-[#0EA5E9]/15 text-[#7DD3FC]"
                                    : "border-[#334155] bg-[#18202B] text-[#94A3B8]"
                              }`}
                            >
                              {isPhys
                                ? `HW ${hostPin}`
                                : isMixedMode && isOverridden
                                  ? "VIRT (OVR)"
                                  : "VIRT"}
                            </span>
                            {isMixedMode && isBoundPhys && (
                              <button
                                type="button"
                                onClick={() => handleToggleOverrideBit(bit, !isOverridden)}
                                className="inst-btn ml-1.5 px-1 py-0 text-[8.5px]"
                                title={
                                  isOverridden
                                    ? "Lock back to physical pin (VIRT_REL)"
                                    : "Unlock to override physical input from Virtual Board"
                                }
                              >
                                {isOverridden ? "Lock" : "Unlock"}
                              </button>
                            )}
                          </td>
                          <td className="px-2 py-0.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-block min-w-5 rounded border px-1.5 text-center text-[10px] font-bold tabular-nums ${
                                val === 1
                                  ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#4ADE80] shadow-[0_0_6px_rgba(34,197,94,0.28)]"
                                  : "border-[#28313F] bg-[#131922] text-[#64748B]"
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
            <div className="inst-well overflow-x-auto rounded">
              <div className="border-b border-[#25303F] bg-[#141A23] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-[#8B98A8]">
                Outputs (Design &rarr; Z7-20 &amp; {targetMeta.hostColLabel})
              </div>
              {outputBindings.length === 0 ? (
                <div className="p-2.5 text-[11px] text-[#64748B]">
                  No output pins constrained in active XDC.
                </div>
              ) : (
                <table className="w-full min-w-[300px] border-collapse text-left font-mono text-[10.5px]">
                  <thead className="border-b border-[#1E2632] bg-[#0E131A] text-[9.5px] uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-2 py-1 whitespace-nowrap">Port</th>
                      <th className="px-2 py-1 whitespace-nowrap">Z7-20</th>
                      <th className="px-2 py-1 whitespace-nowrap">{targetMeta.hostColLabel}</th>
                      <th className="px-2 py-1 text-right whitespace-nowrap">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#151C26]">
                    {outputBindings.map((b) => {
                      const bit = b.bit_index ?? 0;
                      const val = (outputsMask >> bit) & 1;
                      const hostPin = formatHostPin(b.package_pin, b.esp32_gpio, targetMeta);
                      return (
                        <tr key={b.port_name} className="hover:bg-[#121821]">
                          <td className="px-2 py-0.5 font-medium whitespace-nowrap text-[#E6ECF2]">
                            {b.port_name}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap text-[#8B98A8]">
                            {b.package_pin}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap text-[#7DD3FC]">
                            {hostPin}
                          </td>
                          <td className="px-2 py-0.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-block min-w-5 rounded border px-1.5 text-center text-[10px] font-bold tabular-nums ${
                                val === 1
                                  ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#4ADE80] shadow-[0_0_6px_rgba(34,197,94,0.28)]"
                                  : "border-[#28313F] bg-[#131922] text-[#64748B]"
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
