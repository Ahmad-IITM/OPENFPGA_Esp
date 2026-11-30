import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FileText,
  FlaskConical,
} from "lucide-react";

interface SourcesTreeProps {
  topModule: string;
  topTb: string;
  fileExt: string;
  activeTab: "hdl" | "tb" | "xdc" | "schematic" | "waveform" | "summary";
  onSelectHdl: () => void;
  onSelectTb: () => void;
  onSelectXdc: () => void;
}

export function SourcesTree({
  topModule,
  topTb,
  fileExt,
  activeTab,
  onSelectHdl,
  onSelectTb,
  onSelectXdc,
}: SourcesTreeProps) {
  const [designOpen, setDesignOpen] = useState(true);
  const [constrOpen, setConstrOpen] = useState(true);
  const [simOpen, setSimOpen] = useState(true);

  return (
    <aside className="flex w-48 shrink-0 flex-col border-r border-[#C8CDD2] bg-white select-none">
      <div className="flex h-7 items-center border-b border-[#C8CDD2] bg-[#E6E8EB] px-2.5 text-[11px] font-semibold tracking-wide text-[#1E1E1E]">
        Sources
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1 text-[12px]">
        {/* Design Sources */}
        <div>
          <button
            type="button"
            onClick={() => setDesignOpen((v) => !v)}
            className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#F0F0F0]"
          >
            {designOpen ? (
              <ChevronDown className="h-3 w-3 text-[#5A626A]" />
            ) : (
              <ChevronRight className="h-3 w-3 text-[#5A626A]" />
            )}
            <span>Design Sources (1)</span>
          </button>

          {designOpen && (
            <button
              type="button"
              onClick={onSelectHdl}
              className={`flex w-full items-center gap-1.5 py-1 pl-6 pr-2 text-left font-mono text-[11px] ${
                activeTab === "hdl"
                  ? "bg-[#DCEBF7] font-medium text-[#0066B8]"
                  : "text-[#1E1E1E] hover:bg-[#F5F6F7]"
              }`}
            >
              <FileCode className="h-3.5 w-3.5 shrink-0 text-[#0066B8]" />
              <span className="truncate">
                {topModule}.{fileExt}
              </span>
            </button>
          )}
        </div>

        {/* Constraints */}
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setConstrOpen((v) => !v)}
            className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#F0F0F0]"
          >
            {constrOpen ? (
              <ChevronDown className="h-3 w-3 text-[#5A626A]" />
            ) : (
              <ChevronRight className="h-3 w-3 text-[#5A626A]" />
            )}
            <span>Constraints (1)</span>
          </button>

          {constrOpen && (
            <button
              type="button"
              onClick={onSelectXdc}
              className={`flex w-full items-center gap-1.5 py-1 pl-6 pr-2 text-left font-mono text-[11px] ${
                activeTab === "xdc"
                  ? "bg-[#DCEBF7] font-medium text-[#0066B8]"
                  : "text-[#1E1E1E] hover:bg-[#F5F6F7]"
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#1A7F37]" />
              <span className="truncate">z720_constraints.xdc</span>
            </button>
          )}
        </div>

        {/* Simulation Sources */}
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setSimOpen((v) => !v)}
            className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#F0F0F0]"
          >
            {simOpen ? (
              <ChevronDown className="h-3 w-3 text-[#5A626A]" />
            ) : (
              <ChevronRight className="h-3 w-3 text-[#5A626A]" />
            )}
            <span>Simulation Sources (1)</span>
          </button>

          {simOpen && (
            <button
              type="button"
              onClick={onSelectTb}
              className={`flex w-full items-center gap-1.5 py-1 pl-6 pr-2 text-left font-mono text-[11px] ${
                activeTab === "tb"
                  ? "bg-[#DCEBF7] font-medium text-[#0066B8]"
                  : "text-[#1E1E1E] hover:bg-[#F5F6F7]"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#B25E00]" />
              <span className="truncate">
                {topTb}.{fileExt}
              </span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
