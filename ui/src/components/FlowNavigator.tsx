import { useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FilePlus,
  FileText,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Play,
  PlayCircle,
  Settings,
  Zap,
} from "lucide-react";
import type { EspModelId } from "../types";

export type FlowAction =
  | "new-project"
  | "open-project"
  | "add-source"
  | "summary"
  | "hdl"
  | "xdc"
  | "tb"
  | "toolchain"
  | "sim"
  | "elaborate"
  | "synth"
  | "utilization"
  | "timing"
  | "board"
  | "ila"
  | "flash"
  | "real-fpga"
  | "import-xdc"
  | "validate-xdc";

interface FlowNavigatorProps {
  width?: number;
  activeAction: FlowAction | null;
  simBusy: boolean;
  elaborateBusy: boolean;
  synthBusy: boolean;
  flashBusy: boolean;
  esp32Detected: boolean;
  selectedPort: string;
  espModel?: EspModelId;
  onAction: (action: FlowAction) => void;
}

interface SectionConfig {
  id: string;
  title: string;
  accent: string;
  items: Array<{
    action: FlowAction;
    label: string;
    icon: typeof Cpu;
    busy?: boolean;
    disabled?: boolean;
    title?: string;
  }>;
}

export function FlowNavigator({
  width = 208,
  activeAction,
  simBusy,
  elaborateBusy,
  synthBusy,
  flashBusy,
  esp32Detected,
  selectedPort,
  espModel = "esp32-s3-devkitc-1",
  onAction,
}: FlowNavigatorProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const targetBoardLabel =
    espModel === "frdm_mcxa156"
      ? "FRDM-MCXA156"
      : espModel === "esp32-s2-devkitm-1"
        ? "ESP32-S2"
        : "ESP32-S3";
  const flashDisabled = !esp32Detected || !selectedPort || flashBusy;
  const flashTooltip = !esp32Detected
    ? `Connect a ${targetBoardLabel} over USB to enable flashing`
    : !selectedPort
      ? `Select a ${targetBoardLabel} COM port to flash`
      : `Generate CXXRTL + pin_map.h and flash ${targetBoardLabel}`;

  const sections: SectionConfig[] = [
    {
      id: "project",
      title: "PROJECT MANAGER",
      accent: "bg-[#64748B]",
      items: [
        { action: "toolchain", label: "Settings", icon: Settings },
        { action: "add-source", label: "Add Sources", icon: FilePlus },
        { action: "new-project", label: "New Project", icon: FolderPlus },
        { action: "open-project", label: "Open Project", icon: FolderOpen },
        { action: "summary", label: "Project Summary", icon: FolderKanban },
      ],
    },
    {
      id: "sim",
      title: "SIMULATION",
      accent: "bg-[#22C55E]",
      items: [
        {
          action: "sim",
          label: simBusy ? "Simulating..." : "Run Behavioral Simulation",
          icon: PlayCircle,
          busy: simBusy,
        },
      ],
    },
    {
      id: "rtl",
      title: "RTL ANALYSIS",
      accent: "bg-[#0EA5E9]",
      items: [
        {
          action: "elaborate",
          label: elaborateBusy ? "Elaborating..." : "Open Elaborated Design",
          icon: GitBranch,
          busy: elaborateBusy,
        },
      ],
    },
    {
      id: "synth",
      title: "SYNTHESIS",
      accent: "bg-[#F59E0B]",
      items: [
        {
          action: "synth",
          label: synthBusy ? "Running Synthesis..." : "Run Synthesis",
          icon: Play,
          busy: synthBusy,
        },
        { action: "utilization", label: "Report Utilization", icon: BarChart3 },
        { action: "timing", label: "Report Timing Summary", icon: Clock },
      ],
    },
    {
      id: "hw",
      title: "PROGRAM AND DEBUG",
      accent: "bg-[#14B8A6]",
      items: [
        { action: "board", label: "Open Virtual Z7-20 Board", icon: Cpu },
        {
          action: "ila",
          label: "Open ILA / VLA Debugger",
          icon: Activity,
        },
        {
          action: "flash",
          label: flashBusy
            ? espModel === "frdm_mcxa156"
              ? "Flashing FRDM-MCXA156..."
              : espModel === "esp32-s2-devkitm-1"
                ? "Flashing ESP32-S2..."
                : "Flashing ESP32-S3..."
            : espModel === "frdm_mcxa156"
              ? "Program NXP FRDM-MCXA156"
              : espModel === "esp32-s2-devkitm-1"
                ? "Program ESP32-S2"
                : "Program ESP32-S3",
          icon: Zap,
          busy: flashBusy,
          disabled: flashDisabled,
          title: flashTooltip,
        },
        {
          action: "real-fpga",
          label: "Connect Real FPGA (JTAG)",
          icon: Cpu,
        },
        {
          action: "import-xdc",
          label: "Import Custom XDC",
          icon: FileText,
        },
        {
          action: "validate-xdc",
          label: "Validate XDC / DRC",
          icon: CheckCircle2,
        },
      ],
    },
  ];

  return (
    <aside
      className="flex shrink-0 flex-col border-r border-[var(--inst-hairline)] bg-[var(--inst-chassis)] select-none"
      style={{ width: `${width}px` }}
    >
      {/* Instrument header strip */}
      <div className="inst-toolbar flex h-7 shrink-0 items-center justify-between px-2.5">
        <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[var(--inst-ink-body)]">
          Flow Navigator
        </span>
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            simBusy || elaborateBusy || synthBusy || flashBusy
              ? "bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.9)]"
              : "bg-[#22C55E] shadow-[0_0_6px_rgba(34,197,94,0.8)]"
          }`}
          title={
            simBusy || elaborateBusy || synthBusy || flashBusy
              ? "Task running"
              : "Flow ready"
          }
        />
      </div>

      {/* Recessed navigation rail */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {sections.map((sec) => {
          const isCollapsed = !!collapsed[sec.id];
          return (
            <div
              key={sec.id}
              className="mb-1.5 overflow-hidden rounded border border-[var(--inst-hairline-soft)] bg-[var(--inst-surface)]"
            >
              <button
                type="button"
                onClick={() => toggle(sec.id)}
                className="flex w-full items-center gap-1.5 border-b border-[var(--inst-hairline-soft)] bg-[var(--inst-raised)] px-2 py-1 text-left text-[9.5px] font-bold tracking-[0.1em] text-[var(--inst-muted)] transition hover:text-[var(--inst-ink-strong)]"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3 w-3 shrink-0 text-[var(--inst-dim)]" />
                ) : (
                  <ChevronDown className="h-3 w-3 shrink-0 text-[var(--inst-dim)]" />
                )}
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${sec.accent} opacity-85`} />
                <span className="truncate">{sec.title}</span>
              </button>

              {!isCollapsed && (
                <div className="bg-[var(--inst-well)] py-0.5">
                  {sec.items.map(({ action, label, icon: Icon, busy, disabled, title }) => {
                    const isActive = activeAction === action;
                    return (
                      <button
                        key={action}
                        type="button"
                        disabled={busy || disabled}
                        title={title}
                        onClick={() => onAction(action)}
                        className={`group flex w-full items-center gap-2 border-l-2 px-2.5 py-1.5 text-left text-[11.5px] transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          isActive
                            ? "border-[var(--inst-accent)] bg-[var(--inst-accent-soft)] font-medium text-[var(--inst-accent-text)]"
                            : "border-transparent text-[var(--inst-ink-body)] hover:border-[var(--inst-rim)] hover:bg-[var(--inst-hover)] hover:text-[var(--inst-ink-strong)]"
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 transition ${
                            busy
                              ? "animate-pulse text-[var(--inst-warn-text)]"
                              : isActive
                                ? "text-[var(--inst-accent-text)]"
                                : "text-[var(--inst-muted)] group-hover:text-[var(--inst-ink)]"
                          }`}
                        />
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        {busy && (
                          <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.9)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
