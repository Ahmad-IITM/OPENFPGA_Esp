import {
  Activity,
  Cpu,
  Monitor,
  Plug,
  RefreshCw,
  Unplug,
  Wrench,
} from "lucide-react";
import type {
  DeviceTelemetryFrame,
  EspPortInfo,
  ToolchainStatus,
} from "../types";

interface TopStatusBarProps {
  toolchainStatus: ToolchainStatus;
  onOpenToolchainModal: () => void;
  ports: EspPortInfo[];
  selectedPort: string;
  onSelectPort: (port: string) => void;
  onRefreshPorts: () => void;
  mockMode: boolean;
  onToggleMockMode: (mock: boolean) => void;
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onOpenVirtualBoard: () => void;
  telemetry: DeviceTelemetryFrame | null;
  fps: number;
}

export function TopStatusBar({
  toolchainStatus,
  onOpenToolchainModal,
  ports,
  selectedPort,
  onSelectPort,
  onRefreshPorts,
  mockMode,
  onToggleMockMode,
  connected,
  onConnect,
  onDisconnect,
  onOpenVirtualBoard,
  telemetry,
  fps,
}: TopStatusBarProps) {
  const isReady = toolchainStatus !== "NotInstalled";

  return (
    <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#C8CDD2] bg-[#F0F0F0] px-2.5 select-none">
      {/* Left: Brand & Part */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-1.5">
          <Cpu className="h-4 w-4 text-[#0066B8]" />
          <span className="text-[13px] font-semibold tracking-tight text-[#1E1E1E]">
            OpenFPGA-ESP
          </span>
          <span className="text-[#C8CDD2]">|</span>
          <span className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5A626A]">
            xc7z020clg400-1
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
          {isReady ? "Yosys Ready" : "Install Toolchain"}
        </button>
      </div>

      {/* Right: HIL Connection + Virtual Board */}
      <div className="flex shrink-0 items-center gap-1.5">
        <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] text-[#1E1E1E]">
          <input
            type="checkbox"
            checked={mockMode}
            disabled={connected}
            onChange={(e) => onToggleMockMode(e.target.checked)}
            className="accent-[#0066B8]"
          />
          <span>Mock HIL</span>
        </label>

        {!mockMode && (
          <div className="flex shrink-0 items-center gap-1">
            <select
              value={selectedPort}
              disabled={connected}
              onChange={(e) => onSelectPort(e.target.value)}
              className="max-w-36 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none disabled:opacity-50"
            >
              {ports.length === 0 && <option value="">No COM ports</option>}
              {ports.map((p) => (
                <option key={p.port_name} value={p.port_name}>
                  {p.port_name}
                  {p.is_esp32_s3
                    ? " (ESP32-S3)"
                    : p.is_usb_uart_bridge
                      ? " (USB-UART)"
                      : ""}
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
        )}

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

        <div className="flex shrink-0 items-center gap-1 rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#1E1E1E]">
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

        <button
          type="button"
          onClick={onOpenVirtualBoard}
          className="flex shrink-0 items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#005599]"
        >
          <Monitor className="h-3.5 w-3.5" />
          Open Virtual Board
        </button>
      </div>
    </header>
  );
}
