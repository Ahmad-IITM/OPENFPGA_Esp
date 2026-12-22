import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  LayoutTemplate,
  Monitor,
  Moon,
  Plug,
  RefreshCw,
  Search,
  Settings,
  Sun,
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
import {
  getThemeMode,
  initTheme,
  setThemeMode,
  subscribeTheme,
  type ThemeMode,
} from "../utils/theme";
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeMode, setLocalThemeMode] = useState<ThemeMode>(() => getThemeMode());

  const [quickQuery, setQuickQuery] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickIdx, setQuickIdx] = useState(0);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    initTheme();
    setLocalThemeMode(getThemeMode());
    return subscribeTheme((mode) => {
      setLocalThemeMode(mode);
    });
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [settingsOpen]);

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

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: "dark", label: "Dark", icon: Moon },
    { id: "light", label: "Light", icon: Sun },
    { id: "system", label: "System", icon: Monitor },
  ];

  return (
    <header className="flex shrink-0 flex-col border-b border-[var(--inst-hairline)] bg-[var(--inst-chassis)] text-[var(--inst-ink)] select-none">
      {/* Row 1: Menu Bar + Brand + Quick Access + Settings (Theme) + Layout */}
      <div className="inst-toolbar flex min-h-8 flex-wrap items-center justify-between gap-2 px-2.5 py-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFileMenuOpen((v) => !v)}
              className="inst-btn px-2 py-0.5 text-[11px] font-medium"
            >
              <span>File</span>
              <ChevronDown className="h-3 w-3 text-[var(--inst-muted)]" />
            </button>

            {fileMenuOpen && (
              <div
                onMouseLeave={() => setFileMenuOpen(false)}
                className="inst-chassis absolute left-0 top-full z-40 mt-1 w-44 rounded py-1 shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onNewProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
                >
                  New Project...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onOpenProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
                >
                  Open Project...
                </button>
                <div className="my-1 border-t border-[var(--inst-hairline-soft)]" />
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    onCloseProject();
                  }}
                  className="block w-full px-3 py-1 text-left text-[11px] text-[var(--inst-err-text)] hover:bg-[var(--inst-err-soft)]"
                >
                  Close Project
                </button>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div
              title="OpenFPGA-ESP"
              className="flex items-center gap-1 rounded border border-[#1E3A5F] bg-[#0B233E] px-1.5 py-0.5 shadow-xs"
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
              title={projectName}
              className="inst-readout max-w-44 truncate rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--inst-ink-body)]"
            >
              {projectName}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenToolchainModal}
            className={`inst-btn shrink-0 px-2 py-0.5 text-[11px] font-medium ${
              isReady ? "inst-btn-green" : "inst-btn-amber"
            }`}
          >
            <Wrench className="h-3 w-3" />
            {isReady ? "Yosys Ready" : "Toolchain"}
          </button>

          <select
            value={targetMode}
            onChange={(e) => onChangeTargetMode(e.target.value as TargetMode)}
            title="Active Hardware Target Mode"
            className="inst-input shrink-0 px-2 py-0.5 text-[11px] font-medium"
          >
            <option value="esp32_hil">MCU HIL</option>
            <option value="virtual_board">Virtual Board Only</option>
            <option value="real_fpga">Real FPGA (JTAG)</option>
          </select>
        </div>

        {/* Right of Row 1: Quick Access + Layout Selector + Settings (Theme) */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="relative shrink-0">
            <div className="inst-input flex items-center px-2 py-0.5">
              <Search className="mr-1.5 h-3 w-3 text-[var(--inst-muted)]" />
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
                className="w-36 bg-transparent text-[11px] text-[var(--inst-ink)] placeholder-[var(--inst-dim)] focus:outline-none sm:w-40"
              />
            </div>

            {quickOpen && filteredCommands.length > 0 && (
              <div className="inst-chassis absolute right-0 top-full z-50 mt-1 max-h-64 w-64 overflow-y-auto rounded py-1 shadow-lg">
                {filteredCommands.map((cmd, idx) => (
                  <button
                    key={cmd.id}
                    type="button"
                    onMouseDown={() => executeQuick(cmd)}
                    className={`flex w-full items-center justify-between px-2.5 py-1 text-left text-[11px] ${
                      idx === quickIdx
                        ? "bg-[var(--inst-accent-soft)] font-medium text-[var(--inst-accent-text)]"
                        : "text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
                    }`}
                  >
                    <span>{cmd.label}</span>
                    <span className="text-[9px] uppercase text-[var(--inst-muted)]">
                      {cmd.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="inst-input flex shrink-0 items-center gap-1 px-2 py-0.5">
            <LayoutTemplate className="h-3 w-3 text-[var(--inst-muted)]" />
            <select
              value={layoutPreset}
              onChange={(e) => {
                if (e.target.value === "__reset__") {
                  onResetLayout();
                  return;
                }
                onChangeLayoutPreset(e.target.value as LayoutPreset);
              }}
              title="Layout Selector"
              className="bg-transparent text-[11px] text-[var(--inst-ink)] focus:outline-none"
            >
              <option value="default">Default Layout</option>
              <option value="simulation">Simulation</option>
              <option value="rtl_analysis">RTL Analysis</option>
              <option value="hardware_debug">Hardware Debug</option>
              <option value="__reset__">Reset Layout</option>
            </select>
          </div>

          {/* Settings Popover (Dark / Light / System Theme Toggle) */}
          <div ref={settingsRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              title="Settings (Theme & Toolchains)"
              className={`inst-btn px-2 py-0.5 text-[11px] font-medium ${
                settingsOpen ? "inst-btn-cyan" : ""
              }`}
            >
              <Settings className="h-3 w-3" />
              <span className="hidden sm:inline">Settings</span>
            </button>

            {settingsOpen && (
              <div className="inst-chassis absolute right-0 top-full z-50 mt-1 w-64 rounded p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between border-b border-[var(--inst-hairline-soft)] pb-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--inst-muted)]">
                    Appearance
                  </span>
                  <span className="font-mono text-[9.5px] uppercase text-[var(--inst-accent-text)]">
                    {themeMode}
                  </span>
                </div>

                <div className="inst-well mb-3 grid grid-cols-3 gap-1 rounded p-1">
                  {themeOptions.map(({ id, label, icon: Icon }) => {
                    const active = themeMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setThemeMode(id)}
                        className={`flex items-center justify-center gap-1 rounded-xs px-1.5 py-1 text-[10.5px] font-semibold transition ${
                          active
                            ? "border border-[var(--inst-accent-border)] bg-[var(--inst-accent-soft)] text-[var(--inst-accent-text)]"
                            : "border border-transparent text-[var(--inst-muted)] hover:bg-[var(--inst-hover)] hover:text-[var(--inst-ink)]"
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5 border-t border-[var(--inst-hairline-soft)] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onOpenToolchainModal();
                    }}
                    className="inst-btn w-full justify-start px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    <Wrench className="h-3.5 w-3.5 text-[var(--inst-accent-text)]" />
                    Toolchain Settings...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onResetLayout();
                    }}
                    className="inst-btn w-full justify-start px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    <LayoutTemplate className="h-3.5 w-3.5 text-[var(--inst-muted)]" />
                    Reset Pane Layout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Hardware COM Port, Target Model, HIL Connection, Flash & Virtual Board */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 bg-[var(--inst-surface)] px-2.5 py-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {/* COM Port Selector + Refresh */}
          <div className="flex shrink-0 items-center gap-1">
            <select
              value={selectedPort}
              disabled={connected}
              onChange={(e) => onSelectPort(e.target.value)}
              title="Detected Serial COM Ports"
              className="inst-input max-w-52 px-2 py-0.5 font-mono text-[11px] disabled:opacity-50"
            >
              {serialPorts.length === 0 && (
                <option value="">No target detected (0 ports)</option>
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
              className="inst-btn shrink-0 p-1"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          {/* Target Model Selector */}
          <div className="flex shrink-0 items-center gap-1">
            <select
              value={espModel}
              onChange={(e) => onChangeEspModel(e.target.value as EspModelId)}
              title="Target Board Model"
              className="inst-input px-2 py-0.5 text-[11px] font-medium"
            >
              <option value="esp32-s3-devkitc-1">ESP32-S3 DevKit</option>
              <option value="esp32-s2-devkitm-1">ESP32-S2 DevKit</option>
              <option value="frdm_mcxa156">NXP FRDM-MCXA156</option>
            </select>
            {autoHintMatches && (
              <span
                title="Auto-detected from USB VID/PID or device descriptor"
                className="rounded border border-[var(--inst-ok-border)] bg-[var(--inst-ok-soft)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--inst-ok-text)]"
              >
                Auto
              </span>
            )}
          </div>

          <label
            title={
              targetMode === "virtual_board"
                ? "Virtual Board Only always runs in software without hardware connected"
                : "When unchecked, physical inputs are locked on the Virtual Board. When checked (Mock HIL), virtual inputs can override hardware."
            }
            className="inst-input flex shrink-0 cursor-pointer items-center gap-1 px-2 py-0.5 text-[11px]"
          >
            <input
              type="checkbox"
              checked={targetMode === "virtual_board" ? true : mockMode}
              disabled={connected || targetMode === "virtual_board"}
              onChange={(e) => onToggleMockMode(e.target.checked)}
              className="accent-[#0ea5e9]"
            />
            <span>Mock HIL</span>
          </label>

          {connected ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="inst-btn inst-btn-red shrink-0 px-2 py-0.5 text-[11px] font-medium"
            >
              <Unplug className="h-3 w-3" />
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              className="inst-btn inst-btn-green shrink-0 px-2 py-0.5 text-[11px] font-medium"
            >
              <Plug className="h-3 w-3" />
              Connect
            </button>
          )}

          <div className="inst-readout flex shrink-0 items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] tabular-nums">
            <Activity
              className={`h-3 w-3 ${
                connected ? "text-[var(--inst-ok-text)]" : "text-[var(--inst-muted)]"
              }`}
            />
            <span>{connected ? `${fps} FPS` : "IDLE"}</span>
            <span className="text-[var(--inst-hairline)]">|</span>
            <span className="text-[var(--inst-muted)]">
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
            className="inst-btn inst-btn-amber shrink-0 px-2.5 py-0.5 text-[11px] font-medium"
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
            className="inst-btn inst-btn-cyan shrink-0 px-2.5 py-0.5 text-[11px] font-semibold"
          >
            <Monitor className="h-3.5 w-3.5" />
            Open Virtual Board
          </button>
        </div>
      </div>
    </header>
  );
}
