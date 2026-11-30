import { useState } from "react";
import { Cpu, RefreshCw, Upload, X } from "lucide-react";
import type { FpgaDetectResult } from "../types";

interface RealFpgaModalProps {
  open: boolean;
  detectResult: FpgaDetectResult | null;
  detectBusy: boolean;
  programBusy: boolean;
  error: string | null;
  onClose: () => void;
  onDetect: () => void;
  onProgram: (
    bitstreamPath: string,
    board: string | null,
    cable: string | null,
    writeFlash: boolean
  ) => void;
}

const BOARD_PRESETS = [
  { value: "auto", label: "Auto-Detect" },
  { value: "pynq_z2", label: "pynq_z2 (XC7Z020)" },
  { value: "pynq_z1", label: "pynq_z1 (XC7Z020)" },
  { value: "arty_a7_35t", label: "arty_a7_35t (XC7A35T)" },
  { value: "basys3", label: "basys3 (XC7A35T)" },
  { value: "tangnano9k", label: "tangnano9k (GW1NR-9)" },
  { value: "custom", label: "Custom Board Flag..." },
];

export function RealFpgaModal({
  open,
  detectResult,
  detectBusy,
  programBusy,
  error,
  onClose,
  onDetect,
  onProgram,
}: RealFpgaModalProps) {
  const [boardPreset, setBoardPreset] = useState("auto");
  const [customBoard, setCustomBoard] = useState("");
  const [cable, setCable] = useState("");
  const [bitstreamPath, setBitstreamPath] = useState("");
  const [writeFlash, setWriteFlash] = useState(false);

  if (!open) return null;

  const resolvedBoard =
    boardPreset === "auto"
      ? null
      : boardPreset === "custom"
        ? customBoard.trim() || null
        : boardPreset;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-2xl rounded border border-[#C8CDD2] bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#0066B8]" />
            <div>
              <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
                Real FPGA Hardware Manager (openFPGALoader JTAG)
              </h2>
              <p className="text-[11px] text-[#5A626A]">
                Scan JTAG chain and program .bit / .bin / .fs bitstreams
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5A626A] hover:bg-[#D0D7DE] hover:text-[#1E1E1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* JTAG Scan Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#1E1E1E]">
                1. JTAG Hardware Chain
              </span>
              <button
                type="button"
                disabled={detectBusy}
                onClick={onDetect}
                className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#DCEBF7] px-2.5 py-1 text-[11px] font-medium text-[#0066B8] hover:bg-[#C6E0F5] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${detectBusy ? "animate-spin" : ""}`}
                />
                {detectBusy ? "Scanning..." : "Scan / Detect JTAG"}
              </button>
            </div>

            {detectResult && detectResult.devices.length > 0 ? (
              <div className="overflow-hidden rounded border border-[#C8CDD2]">
                <table className="w-full border-collapse text-left font-mono text-[11px]">
                  <thead className="border-b border-[#C8CDD2] bg-[#F5F6F7] text-[#5A626A]">
                    <tr>
                      <th className="px-2 py-1">Index</th>
                      <th className="px-2 py-1">Cable</th>
                      <th className="px-2 py-1">Family</th>
                      <th className="px-2 py-1">Device</th>
                      <th className="px-2 py-1">IDCODE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EB]">
                    {detectResult.devices.map((d) => (
                      <tr key={d.index}>
                        <td className="px-2 py-1">{d.index}</td>
                        <td className="px-2 py-1">{d.cable}</td>
                        <td className="px-2 py-1">{d.family || "-"}</td>
                        <td className="px-2 py-1 font-semibold text-[#0066B8]">
                          {d.device || "-"}
                        </td>
                        <td className="px-2 py-1">{d.idcode || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <pre className="max-h-24 overflow-auto rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2 font-mono text-[11px] text-[#5A626A]">
                {detectResult
                  ? detectResult.raw_log || "No JTAG devices detected."
                  : "Click Scan / Detect JTAG to probe attached FPGA boards."}
              </pre>
            )}
          </div>

          {/* Program Device Section */}
          <div className="space-y-3 border-t border-[#E6E8EB] pt-3">
            <div className="text-[12px] font-semibold text-[#1E1E1E]">
              2. Program Bitstream
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#1E1E1E]">
                  Board Preset (`-b`)
                </label>
                <select
                  value={boardPreset}
                  onChange={(e) => setBoardPreset(e.target.value)}
                  className="w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                >
                  {BOARD_PRESETS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
                {boardPreset === "custom" && (
                  <input
                    type="text"
                    value={customBoard}
                    onChange={(e) => setCustomBoard(e.target.value)}
                    placeholder="e.g. zedboard"
                    className="mt-1 w-full rounded border border-[#C8CDD2] px-2 py-1 font-mono text-[11px]"
                  />
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#1E1E1E]">
                  Cable Override (`-c`, optional)
                </label>
                <input
                  type="text"
                  value={cable}
                  onChange={(e) => setCable(e.target.value)}
                  placeholder="e.g. digilent, ft2232, cmsisdap"
                  className="w-full rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#1E1E1E]">
                Bitstream Path (`.bit` / `.bin` / `.fs`)
              </label>
              <input
                type="text"
                value={bitstreamPath}
                onChange={(e) => setBitstreamPath(e.target.value)}
                placeholder="D:\OpenFPGA-Projects\lab1\build\top.bit"
                className="w-full rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-4 text-[12px] text-[#1E1E1E]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="fpga_mem"
                    checked={!writeFlash}
                    onChange={() => setWriteFlash(false)}
                    className="accent-[#0066B8]"
                  />
                  <span>SRAM (Volatile)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="fpga_mem"
                    checked={writeFlash}
                    onChange={() => setWriteFlash(true)}
                    className="accent-[#0066B8]"
                  />
                  <span>Flash (`-f`, Persistent)</span>
                </label>
              </div>

              <button
                type="button"
                disabled={programBusy || !bitstreamPath.trim()}
                onClick={() =>
                  onProgram(
                    bitstreamPath.trim(),
                    resolvedBoard,
                    cable.trim() || null,
                    writeFlash
                  )
                }
                className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {programBusy ? "Programming..." : "Program Device"}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2.5 font-mono text-[11px] text-[#C42B1C]">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
