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

  const flashDisabled = !esp32Detected || !selectedPort || flashBusy;
  const flashTooltip = !esp32Detected
    ? "Connect an ESP32-S3 over USB to enable flashing"
    : !selectedPort
      ? "Select an ESP32 COM port to flash"
      : "Generate CXXRTL + pin_map.h and flash ESP32-S3";

  const sections: SectionConfig[] = [
    {
      id: "project",
      title: "PROJECT MANAGER",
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
      className="flex shrink-0 flex-col border-r border-[#C8CDD2] bg-[#F5F6F7] select-none"
      style={{ width: `${width}px` }}
    >
      <div className="flex h-7 items-center border-b border-[#C8CDD2] bg-[#E6E8EB] px-2.5 text-[11px] font-semibold tracking-wide text-[#1E1E1E]">
        Flow Navigator
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {sections.map((sec) => {
          const isCollapsed = !!collapsed[sec.id];
          return (
            <div key={sec.id} className="mb-1">
              <button
                type="button"
                onClick={() => toggle(sec.id)}
                className="flex w-full items-center gap-1 bg-[#E6E8EB]/60 px-2 py-1 text-left text-[10px] font-bold tracking-wider text-[#5A626A] hover:bg-[#E6E8EB]"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3 w-3 shrink-0" />
                ) : (
                  <ChevronDown className="h-3 w-3 shrink-0" />
                )}
                <span>{sec.title}</span>
              </button>

              {!isCollapsed && (
                <div className="py-0.5">
                  {sec.items.map(({ action, label, icon: Icon, busy, disabled, title }) => {
                    const isActive = activeAction === action;
                    return (
                      <button
                        key={action}
                        type="button"
                        disabled={busy || disabled}
                        title={title}
                        onClick={() => onAction(action)}
                        className={`flex w-full items-center gap-2 border-l-2 px-3 py-1.5 text-left text-[12px] transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          isActive
                            ? "border-[#0066B8] bg-[#DCEBF7]/70 font-medium text-[#0066B8]"
                            : "border-transparent text-[#1E1E1E] hover:bg-[#E6E8EB]/70"
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? "text-[#0066B8]" : "text-[#5A626A]"
                          }`}
                        />
                        <span className="truncate">{label}</span>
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
