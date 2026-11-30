import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  LayoutTemplate,
  Monitor,
  Plug,
  RefreshCw,
  Search,
  Unplug,
  Wrench,
  Zap,
} from "lucide-react";
import type {
  DetectedSerialPort,
  DeviceTelemetryFrame,
  EspModelId,
  LayoutPreset,
  TargetMode,
  ToolchainStatus,
} from "../types";
import brandIcon from "../assets/brand/openfpga-esp-icon.png";
import brandWordmark from "../assets/brand/openfpga-esp-wordmark.png";

export interface QuickAccessItem {
  id: string;
  label: string;
  category: string;
  run: () => void;
}

interface TopStatusBarProps {
  projectName: string;
  targetMode: TargetMode;
  onChangeTargetMode: (mode: TargetMode) => void;
  layoutPreset: LayoutPreset;
  onChangeLayoutPreset: (preset: LayoutPreset) => void;
  onResetLayout: () => void;
  quickCommands: QuickAccessItem[];
  toolchainStatus: ToolchainStatus;
  onOpenToolchainModal: () => void;
  serialPorts: DetectedSerialPort[];
  selectedPort: string;
  onSelectPort: (port: string) => void;
  onRefreshPorts: () => void;
  espModel: EspModelId;
  onChangeEspModel: (model: EspModelId) => void;
  esp32Detected: boolean;
  mockMode: boolean;
  onToggleMockMode: (mock: boolean) => void;
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onFlashEsp32: () => void;
  flashBusy: boolean;
  onOpenVirtualBoard: () => void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onCloseProject: () => void;
  telemetry: DeviceTelemetryFrame | null;
  fps: number;
}

export function TopStatusBar({
  projectName,
  targetMode,
  onChangeTargetMode,
  layoutPreset,
  onChangeLayoutPreset,
  onResetLayout,
  quickCommands,
  toolchainStatus,
  onOpenToolchainModal,
  serialPorts,
  selectedPort,
  onSelectPort,
  onRefreshPorts,
  espModel,
  onChangeEspModel,
  esp32Detected,
  mockMode,
  onToggleMockMode,
  connected,
  onConnect,
  onDisconnect,
  onFlashEsp32,
  flashBusy,
  onOpenVirtualBoard,
  onNewProject,
  onOpenProject,
  onCloseProject,
  telemetry,
  fps,
}: TopStatusBarProps) {
  const isReady = toolchainStatus !== "NotInstalled";
  const [fileMenuOpen, setFileMenuOpen] = useState(false);

  const [quickQuery, setQuickQuery] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickIdx, setQuickIdx] = useState(0);
  const quickInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        quickInputRef.current?.focus();
        setQuickOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filteredCommands = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return quickCommands;
    return quickCommands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [quickQuery, quickCommands]);

  const executeQuick = (item?: QuickAccessItem) => {
    if (!item) return;
    setQuickOpen(false);
    setQuickQuery("");
    item.run();
  };

  const selectedPortInfo = serialPorts.find((p) => p.port_name === selectedPort);
  const autoHintMatches =
    (selectedPortInfo?.detected_esp_model === "Esp32S2DevKit" &&
      espModel === "esp32-s2-devkitm-1") ||
    (selectedPortInfo?.detected_esp_model === "FrdmMcxa156" &&
      espModel === "frdm_mcxa156") ||
    (selectedPortInfo?.detected_esp_model === "Esp32S3DevKit" &&
      espModel === "esp32-s3-devkitc-1");

  const flashDisabled = !esp32Detected || !selectedPort || flashBusy;
  const flashTitle = !esp32Detected
    ? "Connect an ESP32-S3, ESP32-S2, or NXP FRDM-MCXA156 over USB to enable flashing"
    : !selectedPort
      ? "Select a target COM port to flash"
      : espModel === "frdm_mcxa156"
        ? "Generate CXXRTL + pin_map.h and flash NXP FRDM-MCXA156 via MCU-Link"
        : "Generate CXXRTL + pin_map.h and flash ESP32";

  return (
    <header className="flex shrink-0 flex-col border-b border-[#C8CDD2] bg-[#F0F0F0] select-none">
      {/* Row 1: Vivado Menu Bar + Global Quick Access + Layout Selector */}
      <div className="flex h-8 items-center justify-between gap-3 border-b border-[#D8DCE0] px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFileMenuOpen((v) => !v)}
              className="flex items-center gap-0.5 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
            >
              <span>File</span>
              <ChevronDown className="h-3 w-3 text-[#5A626A]" />
            </button>

            {fileMenuOpen && (
              <div
                onMouseLeave={() => setFileMenuOpen(false)}
                className="absolute left-0 top-full z-40 mt-0.5 w-40 rounded border border-[#C8CDD2] bg-white py-1 shadow-md"
              >
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onNewProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[#1E1E1E] hover:bg-[#DCEBF7]"
                >
                  New Project...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onOpenProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[#1E1E1E] hover:bg-[#DCEBF7]"
                >
                  Open Project...
                </button>
                <div className="my-1 border-t border-[#E6E8EB]" />
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onCloseProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[#C42B1C] hover:bg-[#FDECEA]"
                >
                  Close Project
                </button>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div
              title="OpenFPGA-ESP"
              className="flex items-center gap-1 rounded border border-[#1E3A5F] bg-gradient-to-b from-[#0D223D] to-[#005299] px-1.5 py-0.5 shadow-xs"
            >
              <img
                src={brandIcon}
                alt="OpenFPGA-ESP"
                className="h-3.5 w-3.5 object-contain"
              />
              <img
                src={brandWordmark}
                alt="OpenFPGA-ESP"
                className="h-2.5 w-auto object-contain"
              />
            </div>
            <span
              title="Active Project"
              className="max-w-44 truncate rounded border border-[#C8CDD2] bg-[#E6E8EB] px-1.5 py-0.5 text-[10px] font-medium text-[#1E1E1E]"
            >
              {projectName}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenToolchainModal}
            className={`flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
              isReady
                ? "border-[#1A7F37]/40 bg-[#E6F4EA] text-[#1A7F37] hover:bg-[#D5EBD9]"
                : "border-[#B25E00]/40 bg-[#FFF4E5] text-[#B25E00] hover:bg-[#FFE8CC]"
            }`}
          >
            <Wrench className="h-3 w-3" />
            {isReady ? "Yosys Ready" : "Toolchain"}
          </button>

          <select
            value={targetMode}
            onChange={(e) => onChangeTargetMode(e.target.value as TargetMode)}
            title="Active Hardware Target Mode"
            className="shrink-0 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
          >
            <option value="esp32_hil">ESP32 HIL</option>
            <option value="virtual_board">Virtual Board Only</option>
            <option value="real_fpga">Real FPGA (JTAG)</option>
          </select>
        </div>

        {/* Right of Row 1: Quick Access + Layout Selector */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="relative shrink-0">
            <div className="flex items-center rounded border border-[#C8CDD2] bg-white px-2 py-0.5">
              <Search className="mr-1.5 h-3 w-3 text-[#5A626A]" />
              <input
                ref={quickInputRef}
                type="text"
                value={quickQuery}
                onFocus={() => setQuickOpen(true)}
                onBlur={() => setTimeout(() => setQuickOpen(false), 150)}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setQuickIdx(0);
                  setQuickOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setQuickIdx((i) =>
                      Math.min(filteredCommands.length - 1, i + 1)
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setQuickIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    executeQuick(filteredCommands[quickIdx]);
                  } else if (e.key === "Escape") {
                    setQuickOpen(false);
                    quickInputRef.current?.blur();
                  }
                }}
                placeholder="Quick Access (Ctrl+K)"
                className="w-40 bg-transparent text-[11px] text-[#1E1E1E] placeholder-[#5A626A] focus:outline-none"
              />
            </div>

            {quickOpen && filteredCommands.length > 0 && (
              <div className="absolute right-0 top-full z-50 mt-0.5 max-h-64 w-64 overflow-y-auto rounded border border-[#C8CDD2] bg-white py-1 shadow-lg">
                {filteredCommands.map((cmd, idx) => (
                  <button
                    key={cmd.id}
                    type="button"
                    onMouseDown={() => executeQuick(cmd)}
                    className={`flex w-full items-center justify-between px-2.5 py-1 text-left text-[11px] ${
                      idx === quickIdx
                        ? "bg-[#DCEBF7] font-medium text-[#0066B8]"
                        : "text-[#1E1E1E] hover:bg-[#F5F6F7]"
                    }`}
                  >
                    <span>{cmd.label}</span>
                    <span className="text-[9px] uppercase text-[#5A626A]">
                      {cmd.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5">
            <LayoutTemplate className="h-3 w-3 text-[#5A626A]" />
            <select
              value={layoutPreset}
              onChange={(e) => {
                if (e.target.value === "__reset__") {
                  onResetLayout();
                  return;
                }
                onChangeLayoutPreset(e.target.value as LayoutPreset);
              }}
              title="Vivado Layout Selector"
              className="bg-transparent text-[11px] text-[#1E1E1E] focus:outline-none"
            >
              <option value="default">Default Layout</option>
              <option value="simulation">Simulation</option>
              <option value="rtl_analysis">RTL Analysis</option>
              <option value="hardware_debug">Hardware Debug</option>
              <option value="__reset__">Reset Layout</option>
            </select>
          </div>
        </div>
      </div>

      {/* Row 2: Hardware COM Port, ESP Model, HIL Connection, Flash & Virtual Board */}
      <div className="flex h-8 items-center justify-between gap-2 bg-[#F5F6F7] px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {/* COM Port Selector + Refresh */}
          <div className="flex shrink-0 items-center gap-1">
            <select
              value={selectedPort}
              disabled={connected}
              onChange={(e) => onSelectPort(e.target.value)}
              title="Detected Serial COM Ports"
              className="max-w-52 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none disabled:opacity-50"
            >
              {serialPorts.length === 0 && (
                <option value="">No ESP32 detected (0 ports)</option>
              )}
              {serialPorts.map((p) => (
                <option key={p.port_name} value={p.port_name}>
                  {p.port_name} —{" "}
                  {p.is_esp32
                    ? `${p.description.replace(/\s*\(COM\d+\)/i, "")} (ESP32)`
                    : `${p.description.replace(/\s*\(COM\d+\)/i, "")} [Non-ESP32]`}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={connected}
              onClick={onRefreshPorts}
              title="Refresh COM ports"
              className="shrink-0 rounded border border-[#C8CDD2] bg-white p-1 text-[#5A626A] hover:bg-[#E6E8EB] disabled:opacity-40"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          {/* ESP Model Selector */}
          <div className="flex shrink-0 items-center gap-1">
            <select
              value={espModel}
              onChange={(e) => onChangeEspModel(e.target.value as EspModelId)}
              title="Target ESP32 Board Model"
              className="rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
            >
              <option value="esp32-s3-devkitc-1">ESP32-S3 DevKit</option>
              <option value="esp32-s2-devkitm-1">ESP32-S2 DevKit</option>
              <option value="frdm_mcxa156">NXP FRDM-MCXA156</option>
            </select>
            {autoHintMatches && (
              <span
                title="Auto-detected from USB VID/PID or device descriptor"
                className="rounded bg-[#E6F4EA] px-1.5 py-0.5 text-[9px] font-semibold text-[#1A7F37]"
              >
                Auto
              </span>
            )}
          </div>

          <label
            title={
              targetMode === "virtual_board"
                ? "Virtual Board Only always runs in software without an ESP32 connected"
                : "When unchecked (ESP32 only), physical inputs are locked on the Virtual Board and outputs mirror on both. When checked (ESP32 + Mock HIL), every button gets an Unlock toggle so Virtual Board inputs can override ESP32."
            }
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] text-[#1E1E1E]"
          >
            <input
              type="checkbox"
              checked={targetMode === "virtual_board" ? true : mockMode}
              disabled={connected || targetMode === "virtual_board"}
              onChange={(e) => onToggleMockMode(e.target.checked)}
              className="accent-[#0066B8]"
            />
            <span>Mock HIL</span>
          </label>

          {connected ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="flex shrink-0 items-center gap-1 rounded border border-[#C42B1C]/50 bg-[#FDECEA] px-2 py-0.5 text-[11px] font-medium text-[#C42B1C] hover:bg-[#FADBD8]"
            >
              <Unplug className="h-3 w-3" />
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              className="flex shrink-0 items-center gap-1 rounded border border-[#1A7F37]/50 bg-[#E6F4EA] px-2 py-0.5 text-[11px] font-medium text-[#1A7F37] hover:bg-[#D5EBD9]"
            >
              <Plug className="h-3 w-3" />
              Connect
            </button>
          )}

          <div className="flex shrink-0 items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#1E1E1E]">
            <Activity
              className={`h-3 w-3 ${
                connected ? "text-[#1A7F37]" : "text-[#5A626A]"
              }`}
            />
            <span>{connected ? `${fps} FPS` : "IDLE"}</span>
            <span className="text-[#C8CDD2]">|</span>
            <span className="text-[#5A626A]">
              {telemetry ? telemetry.sim_cycles.toLocaleString() : "0"}c
            </span>
          </div>
        </div>

        {/* Right of Row 2: Flash & Virtual Board */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={flashDisabled}
            onClick={onFlashEsp32}
            title={flashTitle}
            className="flex shrink-0 items-center gap-1 rounded border border-[#B25E00]/50 bg-[#FFF4E5] px-2.5 py-0.5 text-[11px] font-medium text-[#B25E00] hover:bg-[#FFE8CC] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Zap className="h-3 w-3" />
            {flashBusy
              ? "Flashing..."
              : espModel === "frdm_mcxa156"
                ? "Flash Target"
                : "Flash ESP"}
          </button>

          <button
            type="button"
            onClick={onOpenVirtualBoard}
            className="flex shrink-0 items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#005599]"
          >
            <Monitor className="h-3.5 w-3.5" />
            Open Virtual Board
          </button>
        </div>
      </div>
    </header>
  );
}
