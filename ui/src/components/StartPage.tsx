import {
  ChevronRight,
  Cpu,
  FolderOpen,
  FolderPlus,
  History,
  Monitor,
  Play,
  Wrench,
} from "lucide-react";
import type { RecentProject, ToolchainStatus } from "../types";
import brandLogoFull from "../assets/brand/openfpga-esp-logo.png";
import brandIcon from "../assets/brand/openfpga-esp-icon.png";

interface StartPageProps {
  toolchainStatus: ToolchainStatus;
  recentProjects: RecentProject[];
  onCreateProject: () => void;
  onOpenProject: () => void;
  onOpenRecent: (projectDir: string) => void;
  onOpenExample: () => void;
  onOpenToolchain: () => void;
  onOpenVirtualBoard: () => void;
  onOpenRealFpga: () => void;
}

export function StartPage({
  toolchainStatus,
  recentProjects,
  onCreateProject,
  onOpenProject,
  onOpenRecent,
  onOpenExample,
  onOpenToolchain,
  onOpenVirtualBoard,
  onOpenRealFpga,
}: StartPageProps) {
  const isReady = toolchainStatus !== "NotInstalled";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F0F0F0] text-[#1E1E1E]">
      {/* Top Banner */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-white px-6 select-none">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center rounded-md border border-[#1E3A5F] bg-gradient-to-b from-[#0D223D] to-[#005299] px-2.5 py-1 shadow-xs">
            <img
              src={brandLogoFull}
              alt="OpenFPGA-ESP"
              className="h-4.5 w-auto object-contain"
            />
          </div>
          <span className="rounded border border-[#C8CDD2] bg-[#F5F6F7] px-2 py-0.5 font-mono text-[11px] text-[#5A626A]">
            xc7z020clg400-1 · ESP32-S3 HIL
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenToolchain}
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium ${
              isReady
                ? "border-[#1A7F37]/40 bg-[#E6F4EA] text-[#1A7F37] hover:bg-[#D5EBD9]"
                : "border-[#B25E00]/40 bg-[#FFF4E5] text-[#B25E00] hover:bg-[#FFE8CC]"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            {isReady ? "Yosys / OSS CAD Suite Ready" : "Install / Import Toolchain"}
          </button>
          <button
            type="button"
            onClick={onOpenVirtualBoard}
            className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#005599]"
          >
            <Monitor className="h-3.5 w-3.5" />
            Open Virtual Board
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 overflow-y-auto p-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#1E3A5F] bg-gradient-to-b from-[#0D223D] to-[#005299] p-1.5 shadow-sm">
            <img
              src={brandIcon}
              alt="OpenFPGA-ESP Chip"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[#1E1E1E]">
              Welcome to OpenFPGA-ESP
            </h1>
            <p className="mt-0.5 text-xs text-[#5A626A]">
              Offline-first HDL synthesis, behavioral simulation, RTL schematic viewer,
              Virtual Z7-20 ESP32-S3 HIL, and JTAG FPGA programming.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Quick Start */}
          <section className="space-y-3 rounded border border-[#C8CDD2] bg-white p-4 md:col-span-6">
            <h2 className="border-b border-[#E6E8EB] pb-2 text-[13px] font-semibold text-[#1E1E1E]">
              Quick Start
            </h2>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onCreateProject}
                className="flex w-full items-center justify-between rounded border border-[#C8CDD2] bg-[#F8F9FA] px-3.5 py-2.5 text-left transition hover:border-[#0066B8] hover:bg-[#DCEBF7]/40"
              >
                <div className="flex items-center gap-3">
                  <FolderPlus className="h-4 w-4 text-[#0066B8]" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#0066B8]">
                      Create Project &gt;
                    </div>
                    <div className="text-[11px] text-[#5A626A]">
                      Create a clean empty RTL / Simulation / XDC workspace
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[#5A626A]" />
              </button>

              <button
                type="button"
                onClick={onOpenProject}
                className="flex w-full items-center justify-between rounded border border-[#C8CDD2] bg-[#F8F9FA] px-3.5 py-2.5 text-left transition hover:border-[#0066B8] hover:bg-[#DCEBF7]/40"
              >
                <div className="flex items-center gap-3">
                  <FolderOpen className="h-4 w-4 text-[#1A7F37]" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#1E1E1E]">
                      Open Project &gt;
                    </div>
                    <div className="text-[11px] text-[#5A626A]">
                      Open an existing directory containing openfpga.json
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[#5A626A]" />
              </button>

              <button
                type="button"
                onClick={onOpenExample}
                className="flex w-full items-center justify-between rounded border border-[#C8CDD2] bg-[#F8F9FA] px-3.5 py-2.5 text-left transition hover:border-[#0066B8] hover:bg-[#DCEBF7]/40"
              >
                <div className="flex items-center gap-3">
                  <Play className="h-4 w-4 text-[#B25E00]" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#1E1E1E]">
                      Open Example Project (Z7-20 Blinky)
                    </div>
                    <div className="text-[11px] text-[#5A626A]">
                      Launch the in-memory Z7-20 blinky + testbench + XDC demo
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[#5A626A]" />
              </button>
            </div>
          </section>

          {/* Recent Projects + Tasks */}
          <section className="flex flex-col gap-4 md:col-span-6">
            <div className="flex-1 rounded border border-[#C8CDD2] bg-white p-4">
              <div className="mb-2 flex items-center gap-1.5 border-b border-[#E6E8EB] pb-2 text-[13px] font-semibold text-[#1E1E1E]">
                <History className="h-4 w-4 text-[#5A626A]" />
                Recent Projects
              </div>

              {recentProjects.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-[#5A626A]">
                  No recent disk projects yet. Click Create Project or Open Project.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E8EB]">
                  {recentProjects.map((rp) => (
                    <button
                      key={rp.project_dir}
                      type="button"
                      onClick={() => onOpenRecent(rp.project_dir)}
                      className="flex w-full items-center justify-between py-2 text-left hover:bg-[#F8F9FA]"
                    >
                      <div className="min-w-0 pr-3">
                        <div className="text-[12px] font-medium text-[#0066B8]">
                          {rp.name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-[#5A626A]">
                          {rp.project_dir}
                        </div>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#5A626A]" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded border border-[#C8CDD2] bg-white p-4">
              <h2 className="mb-2 border-b border-[#E6E8EB] pb-2 text-[13px] font-semibold text-[#1E1E1E]">
                Hardware Tasks
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenRealFpga}
                  className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-[#F8F9FA] px-3 py-1.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
                >
                  <Cpu className="h-3.5 w-3.5 text-[#0066B8]" />
                  Connect Real FPGA (JTAG)
                </button>
                <button
                  type="button"
                  onClick={onOpenToolchain}
                  className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-[#F8F9FA] px-3 py-1.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
                >
                  <Wrench className="h-3.5 w-3.5 text-[#5A626A]" />
                  Manage OSS CAD Suite
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
