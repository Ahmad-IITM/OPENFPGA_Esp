import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  Move,
  Pause,
  Play,
  RotateCcw,
  StepForward,
} from "lucide-react";
import { VirtualZ720Board } from "./VirtualZ720Board";
import type { DeviceTelemetryFrame, DrcReport } from "../types";

export function VirtualBoardWindow() {
  const [drc, setDrc] = useState<DrcReport | null>(null);
  const [telemetry, setTelemetry] = useState<DeviceTelemetryFrame | null>(null);
  const [fps, setFps] = useState(0);
  const frameCountRef = useRef(0);

  const [virtualInputsMask, setVirtualInputsMask] = useState(0);
  const [clockControl, setClockControl] = useState(1);
  const [calibrateMode, setCalibrateMode] = useState(false);

  useEffect(() => {
    invoke<DrcReport | null>("get_active_drc")
      .then((res) => {
        if (res) setDrc(res);
      })
      .catch(() => {});

    const unlistenTelem = listen<DeviceTelemetryFrame>("hil-telemetry", (e) => {
      setTelemetry(e.payload);
      frameCountRef.current += 1;
    });

    const unlistenDrc = listen<DrcReport>("drc-updated", (e) => {
      setDrc(e.payload);
    });

    const timer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    return () => {
      window.clearInterval(timer);
      unlistenTelem.then((fn) => fn()).catch(() => {});
      unlistenDrc.then((fn) => fn()).catch(() => {});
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

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F8F9FA]">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-[#F0F0F0] px-3 select-none">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">
            Virtual Z7-20 Hardware Target
          </span>
          <span className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5A626A]">
            ESP32-S3 HIL Mirror
          </span>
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
        calibrateMode={calibrateMode}
        onUpdateInputs={(mask) => sendInputs(mask, clockControl)}
      />
    </div>
  );
}
