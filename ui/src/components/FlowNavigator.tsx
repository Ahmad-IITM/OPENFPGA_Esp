import { useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileCode,
  FileText,
  FolderKanban,
  GitBranch,
  Play,
  PlayCircle,
  Plug,
  Settings,
  Unplug,
} from "lucide-react";

export type FlowAction =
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
  | "toggle-hil"
  | "validate-xdc";

interface FlowNavigatorProps {
  activeAction: FlowAction | null;
  connected: boolean;
  simBusy: boolean;
  elaborateBusy: boolean;
  synthBusy: boolean;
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
  }>;
}

export function FlowNavigator({
  activeAction,
  connected,
  simBusy,
  elaborateBusy,
  synthBusy,
  onAction,
}: FlowNavigatorProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const sections: SectionConfig[] = [
    {
      id: "project",
      title: "PROJECT MANAGER",
      items: [
        { action: "summary", label: "Project Summary", icon: FolderKanban },
        { action: "hdl", label: "Design Sources", icon: FileCode },
        { action: "xdc", label: "Constraints (.xdc)", icon: FileText },
        { action: "toolchain", label: "Settings / Toolchain", icon: Settings },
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
          label: synthBusy ? "Running Synthesis..." : "Run Synthesis & STA",
          icon: Play,
          busy: synthBusy,
        },
        { action: "utilization", label: "Report Utilization", icon: BarChart3 },
        { action: "timing", label: "Report Timing Summary", icon: Clock },
      ],
    },
    {
      id: "hw",
      title: "HARDWARE MANAGER",
      items: [
        { action: "board", label: "Open Virtual Z7-20 Board", icon: Cpu },
        {
          action: "ila",
          label: "Open ILA / VLA Debugger",
          icon: Activity,
        },
        {
          action: "toggle-hil",
          label: connected ? "Disconnect ESP32-S3" : "Connect ESP32-S3",
          icon: connected ? Unplug : Plug,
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
    <aside className="flex w-56 shrink-0 flex-col border-r border-[#C8CDD2] bg-[#F5F6F7] select-none">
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
                  {sec.items.map(({ action, label, icon: Icon, busy }) => {
                    const isActive = activeAction === action;
                    return (
                      <button
                        key={action}
                        type="button"
                        disabled={busy}
                        onClick={() => onAction(action)}
                        className={`flex w-full items-center gap-2 border-l-2 px-3 py-1.5 text-left text-[12px] transition disabled:opacity-50 ${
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
