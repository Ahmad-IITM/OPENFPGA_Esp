import { useEffect, useState } from "react";
import { FolderOpen, FolderPlus, History, X } from "lucide-react";
import type { RecentProject } from "../types";

interface ProjectModalProps {
  open: boolean;
  initialTab: "create" | "open";
  recentProjects: RecentProject[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCreateProject: (
    projectDir: string,
    projectName: string,
    defaultLang: string
  ) => void;
  onOpenProject: (projectDir: string) => void;
}

export function ProjectModal({
  open,
  initialTab,
  recentProjects,
  busy,
  error,
  onClose,
  onCreateProject,
  onOpenProject,
}: ProjectModalProps) {
  const [tab, setTab] = useState<"create" | "open">(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);
  const [projectName, setProjectName] = useState("z720_lab1");
  const [projectLocation, setProjectLocation] = useState(
    "D:\\OpenFPGA-Projects"
  );
  const [targetPart] = useState("xc7z020clg400-1");
  const [defaultLang, setDefaultLang] = useState<"sv" | "v" | "vhd">("sv");
  const [openDir, setOpenDir] = useState("D:\\OpenFPGA-Projects\\z720_lab1");

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-lg rounded border border-[#C8CDD2] bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
            Project Manager — OpenFPGA-ESP
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5A626A] hover:bg-[#D0D7DE] hover:text-[#1E1E1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-[#C8CDD2] bg-[#F5F6F7] px-4 pt-2">
          <button
            type="button"
            onClick={() => setTab("create")}
            className={`flex items-center gap-1.5 rounded-t px-3 py-1.5 text-[12px] font-medium ${
              tab === "create"
                ? "border border-b-0 border-[#C8CDD2] bg-white text-[#0066B8]"
                : "text-[#5A626A] hover:text-[#1E1E1E]"
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Create New Project
          </button>
          <button
            type="button"
            onClick={() => setTab("open")}
            className={`flex items-center gap-1.5 rounded-t px-3 py-1.5 text-[12px] font-medium ${
              tab === "open"
                ? "border border-b-0 border-[#C8CDD2] bg-white text-[#0066B8]"
                : "text-[#5A626A] hover:text-[#1E1E1E]"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Existing Project
          </button>
        </div>

        <div className="space-y-4 p-4">
          {tab === "create" ? (
            <>
              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#1E1E1E]">
                  Project Name
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  disabled={busy}
                  className="w-full rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#1E1E1E]">
                  Project Location
                </label>
                <input
                  type="text"
                  value={projectLocation}
                  onChange={(e) => setProjectLocation(e.target.value)}
                  disabled={busy}
                  className="w-full rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                />
                <p className="font-mono text-[10px] text-[#5A626A]">
                  Project will be created at: {projectLocation}\{projectName}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-[#1E1E1E]">
                    Target Part
                  </label>
                  <input
                    type="text"
                    value={targetPart}
                    readOnly
                    className="w-full rounded border border-[#C8CDD2] bg-[#F5F6F7] px-2.5 py-1.5 font-mono text-[11px] text-[#5A626A]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-[#1E1E1E]">
                    Default HDL Language
                  </label>
                  <select
                    value={defaultLang}
                    onChange={(e) =>
                      setDefaultLang(e.target.value as "sv" | "v" | "vhd")
                    }
                    className="w-full rounded border border-[#C8CDD2] bg-white px-2 py-1.5 text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                  >
                    <option value="sv">SystemVerilog (.sv)</option>
                    <option value="v">Verilog (.v)</option>
                    <option value="vhd">VHDL (.vhd)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E6E8EB] pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded border border-[#C8CDD2] bg-[#F0F0F0] px-3 py-1.5 text-[12px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !projectName.trim() || !projectLocation.trim()}
                  onClick={() =>
                    onCreateProject(
                      projectLocation.trim(),
                      projectName.trim(),
                      defaultLang
                    )
                  }
                  className="rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  {busy ? "Creating..." : "Create Project"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#1E1E1E]">
                  Project Directory (containing openfpga.json)
                </label>
                <input
                  type="text"
                  value={openDir}
                  onChange={(e) => setOpenDir(e.target.value)}
                  disabled={busy}
                  placeholder="D:\OpenFPGA-Projects\z720_lab1"
                  className="w-full rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                />
              </div>

              {recentProjects.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-[#5A626A]">
                    <History className="h-3.5 w-3.5" />
                    Recent Projects
                  </div>
                  <div className="max-h-36 divide-y divide-[#E6E8EB] overflow-y-auto rounded border border-[#C8CDD2]">
                    {recentProjects.map((rp) => (
                      <button
                        key={rp.project_dir}
                        type="button"
                        onClick={() => onOpenProject(rp.project_dir)}
                        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left hover:bg-[#F5F6F7]"
                      >
                        <div>
                          <div className="text-[12px] font-medium text-[#0066B8]">
                            {rp.name}
                          </div>
                          <div className="font-mono text-[10px] text-[#5A626A]">
                            {rp.project_dir}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#5A626A]">
                          Open
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E6E8EB] pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded border border-[#C8CDD2] bg-[#F0F0F0] px-3 py-1.5 text-[12px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !openDir.trim()}
                  onClick={() => onOpenProject(openDir.trim())}
                  className="rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  {busy ? "Opening..." : "Open Project"}
                </button>
              </div>
            </>
          )}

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
