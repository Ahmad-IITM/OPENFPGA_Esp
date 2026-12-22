import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Lock, Unlock } from "lucide-react";
import type { DeviceTelemetryFrame, DrcReport, TargetMode } from "../types";

interface VirtualZ720BoardProps {
  drc: DrcReport | null;
  telemetry: DeviceTelemetryFrame | null;
  virtualInputsMask: number;
  overrideMask?: number;
  calibrateMode: boolean;
  mockMode?: boolean;
  targetMode?: TargetMode;
  espModel?: string;
  virtualOverrideEnabled?: boolean;
  onUpdateInputs: (nextMask: number) => void;
  onToggleOverrideBit?: (bit: number, nextEnabled: boolean) => void;
}

interface HotspotPos {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
}

type HotspotMap = Record<string, HotspotPos>;

const STORAGE_KEY = "openfpga_z720_hotspots_v1";

const DEFAULT_HOTSPOTS: HotspotMap = {
  SW0: { x: 34.8, y: 83.8 },
  SW1: { x: 39.2, y: 83.8 },
  BTN0: { x: 65.5, y: 84.8 },
  BTN1: { x: 70.6, y: 84.8 },
  BTN2: { x: 75.8, y: 84.8 },
  BTN3: { x: 81.0, y: 84.8 },
  LD0: { x: 66.5, y: 69.5 },
  LD1: { x: 70.8, y: 69.5 },
  LD2: { x: 75.1, y: 69.5 },
  LD3: { x: 79.4, y: 69.5 },
  LD4_RGB: { x: 56.8, y: 69.5 },
  LD5_RGB: { x: 61.2, y: 69.5 },
};

const FRDM_MCXA156_PIN_SHORT: Record<string, { short: string; full: string }> = {
  H16: { short: "P3_1", full: "P3_1 (CLK)" },
  M20: { short: "P1_8", full: "P1_8 (D0)" },
  M19: { short: "P1_9", full: "P1_9 (D1)" },
  D19: { short: "P1_7", full: "P1_7 (SW2)" },
  D20: { short: "P3_29", full: "P0_6 / P3_29 (SW3)" },
  L20: { short: "P1_4", full: "P1_4" },
  L19: { short: "P1_5", full: "P1_5" },
  R14: { short: "P2_0", full: "P2_0" },
  P14: { short: "P2_1", full: "P2_1" },
  N16: { short: "P2_2", full: "P2_2" },
  M14: { short: "P2_3", full: "P2_3" },
  N15: { short: "P3_12", full: "P3_12 (D12-R)" },
  G17: { short: "P3_13", full: "P3_13 (D12-G)" },
  L15: { short: "P3_0", full: "P3_0 (D12-B)" },
  M15: { short: "P2_4", full: "P2_4" },
  L14: { short: "P2_5", full: "P2_5" },
  G14: { short: "P2_6", full: "P2_6" },
  Y18: { short: "P2_12", full: "P2_12 (JA0)" },
  Y19: { short: "P2_13", full: "P2_13 (JA1)" },
  Y16: { short: "P2_16", full: "P2_16 (JA2)" },
  Y17: { short: "P2_17", full: "P2_17 (JA3)" },
  W14: { short: "P3_14", full: "P3_14 (JB0)" },
  Y14: { short: "P3_15", full: "P3_15 (JB1)" },
};

function loadHotspots(): HotspotMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_HOTSPOTS;
    return { ...DEFAULT_HOTSPOTS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_HOTSPOTS;
  }
}

const SW_ITEMS = [
  { key: "SW0", bit: 2, pin: "M20", peripheral: "Sw0" },
  { key: "SW1", bit: 3, pin: "M19", peripheral: "Sw1" },
];

const BTN_ITEMS = [
  { key: "BTN0", bit: 0, pin: "D19", peripheral: "Btn0" },
  { key: "BTN1", bit: 1, pin: "D20", peripheral: "Btn1" },
  { key: "BTN2", bit: 4, pin: "L20", peripheral: "Btn2" },
  { key: "BTN3", bit: 5, pin: "L19", peripheral: "Btn3" },
];

export function VirtualZ720Board({
  drc,
  telemetry,
  virtualInputsMask,
  overrideMask = 0,
  calibrateMode,
  mockMode = false,
  targetMode = "esp32_hil",
  espModel = "esp32-s3-devkitc-1",
  virtualOverrideEnabled = false,
  onUpdateInputs,
  onToggleOverrideBit,
}: VirtualZ720BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [hotspots, setHotspots] = useState<HotspotMap>(loadHotspots);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const maskRef = useRef<number>(virtualInputsMask);
  const holdTimersRef = useRef<Record<number, number>>({});
  const holdUntilRef = useRef<Record<number, number>>({});
  const previewSeqRef = useRef(0);
  const [ghostPreview, setGhostPreview] = useState<{
    key: string;
    bit: number;
    nextMask: number;
    previewOutputs: number;
    changedMask: number;
  } | null>(null);

  useEffect(() => {
    maskRef.current = virtualInputsMask;
  }, [virtualInputsMask]);

  useEffect(() => {
    return () => {
      Object.values(holdTimersRef.current).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const outputsMask = telemetry?.outputs_mask ?? 0;
  const physicalInputsMask = telemetry?.physical_inputs_mask ?? 0;
  const isVirtualOnly = targetMode === "virtual_board";
  const isRealFpga = targetMode === "real_fpga";
  const isFrdmMcxa = !isVirtualOnly && !isRealFpga && espModel === "frdm_mcxa156";
  const isEsp32Only = targetMode === "esp32_hil" && !mockMode && !virtualOverrideEnabled;
  const isMixedMode = targetMode === "esp32_hil" && (mockMode || (isFrdmMcxa && virtualOverrideEnabled));

  const formatHostPin = (packagePin: string, esp32Gpio?: number): string => {
    if (isVirtualOnly) return "VIRT";
    if (isRealFpga) return packagePin;
    if (isFrdmMcxa) {
      return FRDM_MCXA156_PIN_SHORT[packagePin.trim().toUpperCase()]?.full ?? packagePin;
    }
    return esp32Gpio && esp32Gpio > 0 ? `GPIO${esp32Gpio}` : "Unmapped";
  };

  const formatHostPinShort = (packagePin: string, esp32Gpio?: number): string => {
    if (isVirtualOnly) return "VIRT";
    if (isRealFpga) return packagePin;
    if (isFrdmMcxa) {
      return FRDM_MCXA156_PIN_SHORT[packagePin.trim().toUpperCase()]?.short ?? "HW";
    }
    return esp32Gpio && esp32Gpio > 0 ? `IO${esp32Gpio}` : "HW";
  };

  const isPhysicalBound = (peripheral: string): boolean => {
    if (isVirtualOnly || !drc) return false;
    return drc.bindings.some(
      (b) =>
        b.virtual_peripheral === peripheral &&
        b.control_mode === "PhysicalLocked"
    );
  };

  const isOverridden = (bit: number): boolean => ((overrideMask >> bit) & 1) === 1;

  const isLocked = (peripheral: string, bit: number): boolean => {
    if (mockMode || isVirtualOnly) return false;
    if (isFrdmMcxa) return !virtualOverrideEnabled;
    if (!isPhysicalBound(peripheral)) return false;
    if (isEsp32Only) return true;
    return !isOverridden(bit);
  };

  const getInputSourceBadge = (
    peripheral: string,
    bit: number,
    packagePin: string,
    gpio?: number
  ): { text: string; titleHint: string; cls: string } => {
    const shortPin = formatHostPinShort(packagePin, gpio);
    const fullPin = formatHostPin(packagePin, gpio);
    if (isFrdmMcxa && !mockMode) {
      if (virtualOverrideEnabled) {
        return {
          text: "VIRT",
          titleHint: "Virtual override active",
          cls: "border-[#0284C7] bg-[#0B2D44]/95 text-[#7DD3FC]",
        };
      }
      return {
        text: isPhysicalBound(peripheral) ? shortPin : "BRD",
        titleHint: isPhysicalBound(peripheral) ? `Locked to FRDM ${fullPin}` : "Board control locked",
        cls: "border-[#D97706] bg-[#3B2108]/95 text-[#FCD34D]",
      };
    }
    if (isPhysicalBound(peripheral)) {
      if (isMixedMode && isOverridden(bit)) {
        return {
          text: "OVR",
          titleHint: `Virtual override on ${fullPin}`,
          cls: "border-[#0284C7] bg-[#0B2D44]/95 text-[#7DD3FC]",
        };
      }
      return {
        text: shortPin,
        titleHint: `Hardware ${fullPin}`,
        cls: "border-[#D97706] bg-[#3B2108]/95 text-[#FCD34D]",
      };
    }
    return {
      text: "VIRT",
      titleHint: "Virtual / pinless input",
      cls: "border-[#3A4658] bg-[#141B24]/95 text-[#94A3B8]",
    };
  };

  const getInputState = (bit: number, peripheral: string): boolean => {
    if (isLocked(peripheral, bit)) {
      return ((physicalInputsMask >> bit) & 1) === 1;
    }
    const virt = ((virtualInputsMask >> bit) & 1) === 1;
    const phys = isPhysicalBound(peripheral) && ((physicalInputsMask >> bit) & 1) === 1;
    return virt || phys;
  };

  const toggleBit = (bit: number) => {
    const next = maskRef.current ^ (1 << bit);
    maskRef.current = next;
    onUpdateInputs(next);
  };

  const setBit = (bit: number, active: boolean) => {
    const existing = holdTimersRef.current[bit];
    if (existing !== undefined) {
      window.clearTimeout(existing);
      delete holdTimersRef.current[bit];
    }
    if (active) {
      holdUntilRef.current[bit] = Date.now() + 140;
      const next = maskRef.current | (1 << bit);
      maskRef.current = next;
      onUpdateInputs(next);
    } else {
      const rem = Math.max(0, (holdUntilRef.current[bit] ?? 0) - Date.now());
      if (rem === 0) {
        const next = maskRef.current & ~(1 << bit);
        maskRef.current = next;
        onUpdateInputs(next);
      } else {
        holdTimersRef.current[bit] = window.setTimeout(() => {
          delete holdTimersRef.current[bit];
          const next = maskRef.current & ~(1 << bit);
          maskRef.current = next;
          onUpdateInputs(next);
        }, rem);
      }
    }
  };

  const bindingFor = (peripheral: string) =>
    drc?.bindings.find((b) => b.virtual_peripheral === peripheral);

  const outputBindingForBit = (bit: number) =>
    drc?.auto_telemetry_outputs.find((o) => o.bit_index === bit);

  const z720PinForOutputBit = (bit: number) => {
    const out = outputBindingForBit(bit);
    if (!out) return null;
    const b = drc?.bindings.find((x) => x.port_name === out.port_name);
    return { port: out.port_name, pin: b?.package_pin ?? "?", gpio: out.esp32_gpio };
  };

  const rgbColor = (rBit: number, gBit: number, bBit: number) => {
    const rBound = !!outputBindingForBit(rBit);
    const gBound = !!outputBindingForBit(gBit);
    const bBound = !!outputBindingForBit(bBit);
    const r = rBound ? ((outputsMask >> rBit) & 1) * 255 : 0;
    const g = gBound ? ((outputsMask >> gBit) & 1) * 235 : 0;
    const b = bBound ? ((outputsMask >> bBit) & 1) * 255 : 0;
    const lit = r > 0 || g > 0 || b > 0;
    return {
      lit,
      css: lit ? `rgb(${r}, ${g}, ${b})` : "#18202B",
      glow: lit ? `rgba(${r}, ${g}, ${b}, 0.75)` : "transparent",
      halo: lit ? `rgba(${r}, ${g}, ${b}, 0.30)` : "transparent",
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!calibrateMode || !draggingKey || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const x = Math.min(98, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(98, Math.max(2, ((e.clientY - rect.top) / rect.height) * 100));
    setHotspots((prev) => {
      const next = { ...prev, [draggingKey]: { x, y } };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const ld4 = rgbColor(0, 1, 2);
  const ld5 = rgbColor(7, 8, 9);

  const requestGhostPreview = (key: string, bit: number) => {
    const seq = ++previewSeqRef.current;
    const nextMask = maskRef.current ^ (1 << bit);
    invoke<number>("preview_virtual_inputs", { inputsMask: nextMask })
      .then((previewOutputs) => {
        if (previewSeqRef.current !== seq) return;
        setGhostPreview({
          key,
          bit,
          nextMask,
          previewOutputs,
          changedMask: outputsMask ^ previewOutputs,
        });
      })
      .catch(() => {
        if (previewSeqRef.current === seq) setGhostPreview(null);
      });
  };

  const clearGhostPreview = () => {
    previewSeqRef.current += 1;
    setGhostPreview(null);
  };

  const describeGhostDelta = (): string[] => {
    if (!ghostPreview) return [];
    const changes: string[] = [];
    for (let idx = 0; idx < 4; idx++) {
      const outBit = idx + 3;
      if (((ghostPreview.changedMask >> outBit) & 1) === 1) {
        const nextOn = ((ghostPreview.previewOutputs >> outBit) & 1) === 1;
        changes.push(`LD${idx}→${nextOn ? "ON" : "OFF"}`);
      }
    }
    if ((ghostPreview.changedMask & 0b111) !== 0) changes.push("LD4_RGBΔ");
    if (((ghostPreview.changedMask >> 7) & 0b111) !== 0) changes.push("LD5_RGBΔ");
    return changes;
  };

  const ghostDeltaLabels = describeGhostDelta();

  const silkscreenTarget = isVirtualOnly
    ? "VIRTUAL ONLY"
    : isRealFpga
      ? "REAL FPGA JTAG"
      : isFrdmMcxa
        ? "NXP FRDM-MCXA156"
        : espModel === "esp32-s2-devkitm-1"
          ? "ESP32-S2"
          : "ESP32-S3";

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#090C10] p-2.5 sm:p-3">
      {/* Beveled Outer Instrument PCB Frame */}
      <div className="inst-pcb-bezel relative w-full max-w-[780px] rounded-lg p-2.5 pb-3">
        {/* Corner Machined Fastener Screws */}
        <span className="inst-screw pointer-events-none absolute left-2 top-2 z-20" />
        <span className="inst-screw pointer-events-none absolute right-2 top-2 z-20" />
        <span className="inst-screw pointer-events-none absolute bottom-2 left-2 z-20" />
        <span className="inst-screw pointer-events-none absolute bottom-2 right-2 z-20" />

        {/* Subtle Top Silkscreen Bar */}
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-4 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6D7C8F] select-none">
          <span className="whitespace-nowrap">
            PYNQ-Z7-20 // {silkscreenTarget}
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            {calibrateMode && (
              <span className="rounded border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-1.5 py-0 text-[#FCD34D]">
                CALIBRATION · DRAG
              </span>
            )}
            <span>
              OUT:0x{outputsMask.toString(16).toUpperCase().padStart(4, "0")} · IN:0x
              {((virtualInputsMask | physicalInputsMask) & 0xffff).toString(16).toUpperCase().padStart(4, "0")}
            </span>
          </span>
        </div>

        {/* Recessed PCB Image Stage — extra bottom padding so staggered callout badges never clip */}
        <div
          ref={boardRef}
          onPointerMove={handleBoardPointerMove}
          onPointerUp={() => setDraggingKey(null)}
          onPointerLeave={() => setDraggingKey(null)}
          className="inst-well relative aspect-[3/2] w-full select-none overflow-hidden rounded"
        >
          <img
            src="/board-z720.png"
            alt="Virtual Z7-20 Board"
            draggable={false}
            className="h-full w-full object-contain opacity-95"
          />

          {/* Subtle vignette for lens bloom pop */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_58%,rgba(5,8,12,0.52)_100%)]" />

          {/* Green LEDs LD0-LD3 (canonical output bits 3..6) */}
          {[0, 1, 2, 3].map((idx) => {
            const outBit = idx + 3;
            const key = `LD${idx}`;
            const pos = hotspots[key];
            const info = z720PinForOutputBit(outBit);
            const lit = !!info && ((outputsMask >> outBit) & 1) === 1;
            const hostPin = info ? formatHostPin(info.pin, info.gpio) : "Unmapped";
            const tooltip = info
              ? `${info.port} · ${info.pin} · ${hostPin} · ${lit ? "HIGH" : "LOW"}`
              : `${key} · Unmapped · ${lit ? "HIGH" : "LOW"}`;
            const ghostWillToggle =
              ghostPreview !== null && ((ghostPreview.changedMask >> outBit) & 1) === 1;
            const ghostNextLit =
              ghostPreview !== null && ((ghostPreview.previewOutputs >> outBit) & 1) === 1;
            return (
              <div
                key={key}
                onPointerDown={(e) => {
                  if (calibrateMode) {
                    e.stopPropagation();
                    setDraggingKey(key);
                  }
                }}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 ${
                  calibrateMode
                    ? "cursor-move rounded border border-[#38BDF8] bg-[#0B121B]/85 p-0.5 ring-1 ring-[#38BDF8]/50"
                    : ""
                }`}
                title={tooltip}
              >
                {/* Metallic LED bezel collar */}
                <div
                  className={`flex h-5 w-5 items-center justify-center rounded-full border bg-gradient-to-b from-[#1E2632] to-[#0A0E14] shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${
                    ghostWillToggle
                      ? ghostNextLit
                        ? "border-dashed border-[#4ADE80] ring-2 ring-[#4ADE80]/60 animate-pulse"
                        : "border-dashed border-[#F59E0B] ring-2 ring-[#F59E0B]/55 animate-pulse"
                      : "border-[#3A4658]"
                  }`}
                >
                  <div
                    className={`inst-led-dot h-3.5 w-3.5 transition-all duration-75 ${
                      lit ? "inst-led-green-on" : "inst-led-off"
                    }`}
                  />
                </div>
                <span className="rounded border border-[#2C3747] bg-[#090D12]/90 px-1 font-mono text-[8px] font-bold leading-tight tracking-wide text-[#CBD5E1] shadow-sm">
                  {key}
                </span>
              </div>
            );
          })}

          {/* RGB LEDs LD4_RGB & LD5_RGB */}
          {[
            { key: "LD4_RGB", state: ld4, shift: 0 },
            { key: "LD5_RGB", state: ld5, shift: 7 },
          ].map(({ key, state, shift }) => {
            const pos = hotspots[key];
            const rgbGhostToggle =
              ghostPreview !== null && ((ghostPreview.changedMask >> shift) & 0b111) !== 0;
            const rInfo = z720PinForOutputBit(shift);
            const gInfo = z720PinForOutputBit(shift + 1);
            const bInfo = z720PinForOutputBit(shift + 2);
            const rgbPins = [
              rInfo ? `R:${formatHostPin(rInfo.pin, rInfo.gpio)}` : null,
              gInfo ? `G:${formatHostPin(gInfo.pin, gInfo.gpio)}` : null,
              bInfo ? `B:${formatHostPin(bInfo.pin, bInfo.gpio)}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={key}
                onPointerDown={(e) => {
                  if (calibrateMode) {
                    e.stopPropagation();
                    setDraggingKey(key);
                  }
                }}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 ${
                  calibrateMode
                    ? "cursor-move rounded border border-[#38BDF8] bg-[#0B121B]/85 p-0.5 ring-1 ring-[#38BDF8]/50"
                    : ""
                }`}
                title={`${key} · ${state.lit ? "LIT" : "OFF"}${rgbPins ? ` (${rgbPins})` : ""}`}
              >
                <div
                  className={`flex h-5.5 w-5.5 items-center justify-center rounded-full border bg-gradient-to-b from-[#232C3A] to-[#0A0E14] shadow-[0_2px_5px_rgba(0,0,0,0.85)] ${
                    rgbGhostToggle
                      ? "border-dashed border-[#38BDF8] ring-2 ring-[#38BDF8]/60 animate-pulse"
                      : "border-[#3F4D61]"
                  }`}
                >
                  <div
                    className="h-4 w-4 rounded-full border transition-all duration-75"
                    style={{
                      background: state.lit
                        ? `radial-gradient(circle at 32% 28%, #FFFFFF 0%, ${state.css} 45%, #0B1118 100%)`
                        : "radial-gradient(circle at 35% 30%, #2F3A4A 0%, #151C25 58%, #090D12 100%)",
                      borderColor: state.lit ? state.css : "#2F3B4C",
                      boxShadow: state.lit
                        ? `inset 0 1px 2px rgba(255,255,255,0.6), 0 0 8px ${state.glow}, 0 0 20px ${state.halo}`
                        : "inset 0 1px 2px rgba(255,255,255,0.12), inset 0 -2px 3px rgba(0,0,0,0.7)",
                    }}
                  />
                </div>
                <span className="rounded border border-[#2C3747] bg-[#090D12]/90 px-1 font-mono text-[8px] font-bold leading-tight tracking-wide text-[#CBD5E1] shadow-sm">
                  {key.replace("_RGB", "")}
                </span>
              </div>
            );
          })}

          {/* Tactile Slide Switches SW0-SW1 — centered control + staggered callout pill cleanly below silkscreen */}
          {SW_ITEMS.map(({ key, bit, pin, peripheral }, idx) => {
            const pos = hotspots[key];
            const locked = isLocked(peripheral, bit);
            const active = getInputState(bit, peripheral);
            const b = bindingFor(peripheral);
            const hostPin = formatHostPin(pin, b?.esp32_gpio);
            const badge = getInputSourceBadge(peripheral, bit, pin, b?.esp32_gpio);
            const tooltip = b
              ? `${b.port_name} · ${pin} · ${hostPin} · ${active ? "HIGH" : "LOW"} (${badge.titleHint})`
              : `${key} · ${pin} · ${hostPin} · ${active ? "HIGH" : "LOW"} (${badge.titleHint})`;
            const staggered = idx % 2 === 1;
            return (
              <div
                key={key}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <button
                  type="button"
                  disabled={!calibrateMode && locked}
                  onPointerDown={(e) => {
                    if (calibrateMode) {
                      e.stopPropagation();
                      setDraggingKey(key);
                    }
                  }}
                  onClick={() => {
                    if (!calibrateMode && !locked) toggleBit(bit);
                  }}
                  onMouseEnter={() => {
                    if (!calibrateMode && !locked) requestGhostPreview(key, bit);
                  }}
                  onMouseLeave={clearGhostPreview}
                  title={tooltip}
                  className={`flex w-7 flex-col items-center gap-0.5 rounded border px-1 py-0.5 shadow-[0_3px_8px_rgba(0,0,0,0.78)] transition ${
                    calibrateMode
                      ? "cursor-move border-[#38BDF8] bg-[#0F1722]/95 ring-1 ring-[#38BDF8]"
                      : locked
                        ? "cursor-not-allowed border-[#D97706]/80 bg-[#25170B]/92"
                        : active
                          ? "border-[#22C55E] bg-gradient-to-b from-[#172820] to-[#0E1813] shadow-[0_0_10px_rgba(34,197,94,0.28),0_3px_8px_rgba(0,0,0,0.75)]"
                          : "border-[#3A4658] bg-gradient-to-b from-[#1E2632] to-[#11161E] hover:border-[#38BDF8]/80"
                  }`}
                >
                  {/* Recessed slide slot */}
                  <div className="relative h-5.5 w-3.5 rounded-sm border border-[#0A0E13] bg-[#06090D] p-[2px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)]">
                    <div
                      className={`h-2 w-2 rounded-[1px] border transition-transform duration-100 ${
                        active
                          ? "translate-y-0 border-[#4ADE80] bg-gradient-to-b from-[#4ADE80] to-[#16A34A] shadow-[0_0_6px_rgba(34,197,94,0.85)]"
                          : "translate-y-2 border-[#64748B] bg-gradient-to-b from-[#94A3B8] to-[#475569] shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[7.5px] font-bold leading-none tracking-tight text-[#E6ECF2]">
                    {key}
                  </span>
                </button>

                {/* Non-overlapping staggered callout pill cleanly below the silkscreen */}
                <div className="pointer-events-none absolute left-1/2 top-full flex -translate-x-1/2 flex-col items-center">
                  <span
                    className={`w-px bg-[#475569]/75 ${staggered ? "h-3.5" : "h-1"}`}
                  />
                  <button
                    type="button"
                    disabled={!isMixedMode || !isPhysicalBound(peripheral) || !onToggleOverrideBit}
                    onClick={() =>
                      isMixedMode &&
                      isPhysicalBound(peripheral) &&
                      onToggleOverrideBit?.(bit, !isOverridden(bit))
                    }
                    title={
                      isMixedMode && isPhysicalBound(peripheral)
                        ? isOverridden(bit)
                          ? "Click to lock back to physical pin (VIRT_REL)"
                          : "Click to unlock and override physical input"
                        : badge.titleHint
                    }
                    className={`pointer-events-auto flex items-center gap-0.5 rounded border px-1 py-[1px] font-mono text-[6.5px] font-bold leading-none tracking-wide whitespace-nowrap shadow-[0_1px_3px_rgba(0,0,0,0.85)] ${badge.cls} ${
                      isMixedMode && isPhysicalBound(peripheral)
                        ? "cursor-pointer hover:brightness-110"
                        : "cursor-default"
                    }`}
                  >
                    {locked && <Lock className="h-1.5 w-1.5 shrink-0" />}
                    {isMixedMode && isPhysicalBound(peripheral) && !locked && (
                      <Unlock className="h-1.5 w-1.5 shrink-0" />
                    )}
                    {badge.text}
                  </button>
                </div>
              </div>
            );
          })}

          {/* Tactile Pushbuttons BTN0-BTN3 — centered control + staggered callout pill cleanly below silkscreen */}
          {BTN_ITEMS.map(({ key, bit, pin, peripheral }, idx) => {
            const pos = hotspots[key];
            const locked = isLocked(peripheral, bit);
            const active = getInputState(bit, peripheral);
            const b = bindingFor(peripheral);
            const hostPin = formatHostPin(pin, b?.esp32_gpio);
            const badge = getInputSourceBadge(peripheral, bit, pin, b?.esp32_gpio);
            const tooltip = b
              ? `${b.port_name} · ${pin} · ${hostPin} · ${active ? "HIGH" : "LOW"} (${badge.titleHint})`
              : `${key} · ${pin} · ${hostPin} · ${active ? "HIGH" : "LOW"} (${badge.titleHint})`;
            const staggered = idx % 2 === 1;
            return (
              <div
                key={key}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <button
                  type="button"
                  disabled={!calibrateMode && locked}
                  onPointerDown={(e) => {
                    if (calibrateMode) {
                      e.stopPropagation();
                      setDraggingKey(key);
                      return;
                    }
                    if (!locked) setBit(bit, true);
                  }}
                  onPointerUp={() => !calibrateMode && !locked && setBit(bit, false)}
                  onPointerLeave={() => {
                    clearGhostPreview();
                    if (!calibrateMode && !locked && active) setBit(bit, false);
                  }}
                  onMouseEnter={() => {
                    if (!calibrateMode && !locked) requestGhostPreview(key, bit);
                  }}
                  title={tooltip}
                  className={`flex w-7.5 flex-col items-center gap-0.5 rounded border px-1 py-0.5 shadow-[0_3px_8px_rgba(0,0,0,0.78)] transition ${
                    calibrateMode
                      ? "cursor-move border-[#38BDF8] bg-[#0F1722]/95 ring-1 ring-[#38BDF8]"
                      : locked
                        ? "cursor-not-allowed border-[#D97706]/80 bg-[#25170B]/92"
                        : active
                          ? "translate-y-[1px] border-[#38BDF8] bg-gradient-to-b from-[#0E283A] to-[#081A27] shadow-[0_0_10px_rgba(14,165,233,0.38),inset_0_2px_4px_rgba(0,0,0,0.65)]"
                          : "border-[#3A4658] bg-gradient-to-b from-[#1E2632] to-[#11161E] hover:border-[#38BDF8]/80"
                  }`}
                >
                  {/* Machined pushbutton cap */}
                  <div
                    className={`h-4 w-4 rounded-full border transition-all ${
                      active
                        ? "border-[#7DD3FC] bg-[radial-gradient(circle_at_38%_35%,#7DD3FC_0%,#0284C7_58%,#082F49_100%)] shadow-[0_0_9px_rgba(56,189,248,0.85)]"
                        : "border-[#4A586D] bg-[radial-gradient(circle_at_35%_30%,#64748B_0%,#2A3444_58%,#131922_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_2px_3px_rgba(0,0,0,0.8)]"
                    }`}
                  />
                  <span className="font-mono text-[7px] font-bold leading-none tracking-tight text-[#E6ECF2]">
                    {key}
                  </span>
                </button>

                {/* Non-overlapping staggered callout pill cleanly below the silkscreen */}
                <div className="pointer-events-none absolute left-1/2 top-full flex -translate-x-1/2 flex-col items-center">
                  <span
                    className={`w-px bg-[#475569]/75 ${staggered ? "h-3.5" : "h-1"}`}
                  />
                  <button
                    type="button"
                    disabled={!isMixedMode || !isPhysicalBound(peripheral) || !onToggleOverrideBit}
                    onClick={() =>
                      isMixedMode &&
                      isPhysicalBound(peripheral) &&
                      onToggleOverrideBit?.(bit, !isOverridden(bit))
                    }
                    title={
                      isMixedMode && isPhysicalBound(peripheral)
                        ? isOverridden(bit)
                          ? "Click to lock back to physical pin (VIRT_REL)"
                          : "Click to unlock and override physical input"
                        : badge.titleHint
                    }
                    className={`pointer-events-auto flex items-center gap-0.5 rounded border px-1 py-[1px] font-mono text-[6.5px] font-bold leading-none tracking-wide whitespace-nowrap shadow-[0_1px_3px_rgba(0,0,0,0.85)] ${badge.cls} ${
                      isMixedMode && isPhysicalBound(peripheral)
                        ? "cursor-pointer hover:brightness-110"
                        : "cursor-default"
                    }`}
                  >
                    {locked && <Lock className="h-1.5 w-1.5 shrink-0" />}
                    {isMixedMode && isPhysicalBound(peripheral) && !locked && (
                      <Unlock className="h-1.5 w-1.5 shrink-0" />
                    )}
                    {badge.text}
                  </button>
                </div>
              </div>
            );
          })}

          {/* Speculative Switch Preview (Ghost LED Tooltip) */}
          {ghostPreview && (
            <div className="pointer-events-none absolute bottom-2 left-2 z-30 max-w-[31%] rounded border border-[#0EA5E9]/55 bg-[#090F17]/95 px-2 py-1 font-mono text-[9.5px] leading-tight shadow-[0_6px_18px_rgba(0,0,0,0.8)]">
              <div className="flex items-center gap-2 text-[#7DD3FC]">
                <span className="font-bold">GHOST PREVIEW ({ghostPreview.key})</span>
                <span className="text-[#94A3B8]">
                  IN:0x{ghostPreview.nextMask.toString(16).toUpperCase().padStart(4, "0")} &rarr; OUT:0x
                  {ghostPreview.previewOutputs.toString(16).toUpperCase().padStart(4, "0")}
                </span>
              </div>
              <div className="mt-0.5 text-[9.5px] text-[#CBD5E1]">
                {ghostDeltaLabels.length > 0 ? (
                  <span>
                    LED delta:{" "}
                    <span className="font-semibold text-[#4ADE80]">
                      {ghostDeltaLabels.join(" · ")}
                    </span>
                  </span>
                ) : (
                  <span className="text-[#64748B]">No LED change predicted</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
