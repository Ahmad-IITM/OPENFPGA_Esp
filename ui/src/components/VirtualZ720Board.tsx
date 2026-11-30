import { useRef, useState } from "react";
import { Lock } from "lucide-react";
import type { DeviceTelemetryFrame, DrcReport } from "../types";

interface VirtualZ720BoardProps {
  drc: DrcReport | null;
  telemetry: DeviceTelemetryFrame | null;
  virtualInputsMask: number;
  calibrateMode: boolean;
  onUpdateInputs: (nextMask: number) => void;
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
  { key: "SW0", bit: 0, pin: "M20", peripheral: "Sw0" },
  { key: "SW1", bit: 1, pin: "M19", peripheral: "Sw1" },
];

const BTN_ITEMS = [
  { key: "BTN0", bit: 2, pin: "D19", peripheral: "Btn0" },
  { key: "BTN1", bit: 3, pin: "D20", peripheral: "Btn1" },
  { key: "BTN2", bit: 4, pin: "L20", peripheral: "Btn2" },
  { key: "BTN3", bit: 5, pin: "L19", peripheral: "Btn3" },
];

export function VirtualZ720Board({
  drc,
  telemetry,
  virtualInputsMask,
  calibrateMode,
  onUpdateInputs,
}: VirtualZ720BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [hotspots, setHotspots] = useState<HotspotMap>(loadHotspots);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const outputsMask = telemetry?.outputs_mask ?? 0;
  const physicalInputsMask = telemetry?.physical_inputs_mask ?? 0;

  const isLocked = (peripheral: string): boolean => {
    if (!drc) return false;
    return drc.bindings.some(
      (b) =>
        b.virtual_peripheral === peripheral &&
        b.control_mode === "PhysicalLocked"
    );
  };

  const getInputState = (bit: number, peripheral: string): boolean => {
    if (isLocked(peripheral)) {
      return ((physicalInputsMask >> bit) & 1) === 1;
    }
    return ((virtualInputsMask >> bit) & 1) === 1;
  };

  const toggleBit = (bit: number) => {
    onUpdateInputs(virtualInputsMask ^ (1 << bit));
  };

  const setBit = (bit: number, active: boolean) => {
    const next = active
      ? virtualInputsMask | (1 << bit)
      : virtualInputsMask & ~(1 << bit);
    onUpdateInputs(next);
  };

  const rgbColor = (rBit: number, gBit: number, bBit: number) => {
    const r = ((outputsMask >> rBit) & 1) * 245;
    const g = ((outputsMask >> gBit) & 1) * 230;
    const b = ((outputsMask >> bBit) & 1) * 255;
    const lit = r > 0 || g > 0 || b > 0;
    return {
      lit,
      css: lit ? `rgb(${r}, ${g}, ${b})` : "rgba(30, 38, 48, 0.75)",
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

  const ld4 = rgbColor(4, 5, 6);
  const ld5 = rgbColor(7, 8, 9);

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-[#F8F9FA] p-3">
      <div
        ref={boardRef}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={() => setDraggingKey(null)}
        onPointerLeave={() => setDraggingKey(null)}
        className="relative aspect-[3/2] w-full max-w-[820px] select-none overflow-hidden rounded border border-[#C8CDD2] bg-white shadow-sm"
      >
        <img
          src="/board-z720.png"
          alt="Virtual Z7-20 Board"
          draggable={false}
          className="h-full w-full object-contain"
        />

        {/* Green LEDs LD0-LD3 */}
        {[0, 1, 2, 3].map((idx) => {
          const key = `LD${idx}`;
          const pos = hotspots[key];
          const lit = ((outputsMask >> idx) & 1) === 1;
          const info = z720PinForOutputBit(idx);
          const tooltip = info
            ? `${info.port} · ${info.pin} · GPIO${info.gpio} · ${lit ? "HIGH" : "LOW"}`
            : `${key} · Unmapped · ${lit ? "HIGH" : "LOW"}`;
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
                calibrateMode ? "cursor-move ring-2 ring-[#0066B8] rounded p-0.5 bg-white/75" : ""
              }`}
              title={tooltip}
            >
              <div
                className={`h-3.5 w-3.5 rounded-full border transition-all duration-75 ${
                  lit
                    ? "border-[#1A7F37] bg-[#22C55E] shadow-[0_0_10px_#22C55E]"
                    : "border-[#5A626A] bg-[#1E293B]/80"
                }`}
              />
              <span className="rounded bg-white/85 px-1 font-mono text-[9px] font-semibold text-[#1E1E1E]">
                {key}
              </span>
            </div>
          );
        })}

        {/* RGB LEDs LD4_RGB & LD5_RGB */}
        {[
          { key: "LD4_RGB", state: ld4 },
          { key: "LD5_RGB", state: ld5 },
        ].map(({ key, state }) => {
          const pos = hotspots[key];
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
                calibrateMode ? "cursor-move ring-2 ring-[#0066B8] rounded p-0.5 bg-white/75" : ""
              }`}
              title={key}
            >
              <div
                className="h-4 w-4 rounded-full border border-[#5A626A] transition-all duration-75"
                style={{
                  backgroundColor: state.css,
                  boxShadow: state.lit ? `0 0 12px ${state.css}` : "none",
                }}
              />
              <span className="rounded bg-white/85 px-1 font-mono text-[9px] font-semibold text-[#1E1E1E]">
                {key.replace("_RGB", "")}
              </span>
            </div>
          );
        })}

        {/* Slide Switches SW0-SW1 */}
        {SW_ITEMS.map(({ key, bit, pin, peripheral }) => {
          const pos = hotspots[key];
          const locked = isLocked(peripheral);
          const active = getInputState(bit, peripheral);
          const b = bindingFor(peripheral);
          const tooltip = b
            ? `${b.port_name} · ${pin} · GPIO${b.esp32_gpio} · ${active ? "HIGH" : "LOW"}${locked ? " (ESP32 PHYS)" : ""}`
            : `${key} · ${pin} · Virtual · ${active ? "HIGH" : "LOW"}`;
          return (
            <button
              key={key}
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
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              title={tooltip}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 rounded border px-1.5 py-1 transition ${
                calibrateMode
                  ? "cursor-move border-[#0066B8] bg-white/90 ring-2 ring-[#0066B8]"
                  : locked
                    ? "cursor-not-allowed border-[#B25E00] bg-[#FFF4E5]/90"
                    : active
                      ? "border-[#1A7F37] bg-[#E6F4EA]/95 shadow-sm"
                      : "border-[#5A626A]/70 bg-white/85 hover:border-[#0066B8]"
              }`}
            >
              <div className="relative h-6 w-3.5 rounded bg-[#1E293B] p-0.5">
                <div
                  className={`h-2.5 w-2.5 rounded-xs transition-transform ${
                    active ? "translate-y-0 bg-[#22C55E]" : "translate-y-2.5 bg-[#94A3B8]"
                  }`}
                />
              </div>
              <span className="font-mono text-[9px] font-bold text-[#1E1E1E]">
                {key}
              </span>
              {locked && (
                <span className="flex items-center gap-0.5 rounded bg-[#B25E00] px-1 font-mono text-[8px] font-bold text-white">
                  <Lock className="h-2 w-2" />
                  PHYS
                </span>
              )}
            </button>
          );
        })}

        {/* Pushbuttons BTN0-BTN3 */}
        {BTN_ITEMS.map(({ key, bit, pin, peripheral }) => {
          const pos = hotspots[key];
          const locked = isLocked(peripheral);
          const active = getInputState(bit, peripheral);
          const b = bindingFor(peripheral);
          const tooltip = b
            ? `${b.port_name} · ${pin} · GPIO${b.esp32_gpio} · ${active ? "HIGH" : "LOW"}${locked ? " (ESP32 PHYS)" : ""}`
            : `${key} · ${pin} · Virtual · ${active ? "HIGH" : "LOW"}`;
          return (
            <button
              key={key}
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
              onPointerLeave={() =>
                !calibrateMode && !locked && active && setBit(bit, false)
              }
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              title={tooltip}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 rounded border px-1.5 py-1 transition ${
                calibrateMode
                  ? "cursor-move border-[#0066B8] bg-white/90 ring-2 ring-[#0066B8]"
                  : locked
                    ? "cursor-not-allowed border-[#B25E00] bg-[#FFF4E5]/90"
                    : active
                      ? "border-[#0066B8] bg-[#DCEBF7]/95 shadow-sm"
                      : "border-[#5A626A]/70 bg-white/85 hover:border-[#0066B8]"
              }`}
            >
              <div
                className={`h-4 w-4 rounded-full border ${
                  active
                    ? "border-[#0066B8] bg-[#0066B8]"
                    : "border-[#5A626A] bg-[#E6E8EB]"
                }`}
              />
              <span className="font-mono text-[9px] font-bold text-[#1E1E1E]">
                {key}
              </span>
              {locked && (
                <span className="flex items-center gap-0.5 rounded bg-[#B25E00] px-1 font-mono text-[8px] font-bold text-white">
                  <Lock className="h-2 w-2" />
                  PHYS
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
