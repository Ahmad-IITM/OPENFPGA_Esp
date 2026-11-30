import { useState } from "react";
import { Download, FolderArchive, X } from "lucide-react";
import type { ToolchainProgress, ToolchainStatus } from "../types";

interface ToolchainModalProps {
  open: boolean;
  status: ToolchainStatus;
  progress: ToolchainProgress | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onInstallUrl: (url: string) => void;
  onImportOffline: (archivePath: string) => void;
}

const DEFAULT_OSS_URL =
  "https://github.com/YosysHQ/oss-cad-suite-build/releases/download/2026-11-30/oss-cad-suite-windows-x64-20261130.tgz";

export function ToolchainModal({
  open,
  status,
  progress,
  busy,
  error,
  onClose,
  onInstallUrl,
  onImportOffline,
}: ToolchainModalProps) {
  const [url, setUrl] = useState(DEFAULT_OSS_URL);
  const [archivePath, setArchivePath] = useState("");

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-lg rounded border border-[#C8CDD2] bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2.5">
          <div>
            <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
              OSS CAD Suite Toolchain Manager
            </h2>
            <p className="text-[11px] text-[#5A626A]">
              Managed install under %LOCALAPPDATA%\OpenFPGA-ESP\toolchains\
            </p>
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
          {status !== "NotInstalled" && (
            <div className="rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
              Active Yosys: {status.Ready.yosys_path}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[#1E1E1E]">
              Online Auto-Download (.tgz / .exe / .zip)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={busy}
                className="flex-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !url.trim()}
                onClick={() => onInstallUrl(url.trim())}
                className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#E6E8EB] pt-3">
            <label className="block text-[12px] font-medium text-[#1E1E1E]">
              Offline USB / Local Archive Import (.tgz / .exe / .zip)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="E:\oss-cad-suite-windows-x64-20261130.tgz"
                value={archivePath}
                onChange={(e) => setArchivePath(e.target.value)}
                disabled={busy}
                className="flex-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !archivePath.trim()}
                onClick={() => onImportOffline(archivePath.trim())}
                className="flex items-center gap-1.5 rounded border border-[#C8CDD2] bg-[#F0F0F0] px-3 py-1.5 text-[12px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                <FolderArchive className="h-3.5 w-3.5" />
                Import
              </button>
            </div>
          </div>

          {progress && (
            <div className="space-y-1.5 rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2.5">
              <div className="flex justify-between font-mono text-[11px] text-[#1E1E1E]">
                <span>{progress.stage}</span>
                <span>{progress.percent.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded bg-[#E6E8EB]">
                <div
                  className="h-full bg-[#0066B8] transition-all duration-150"
                  style={{
                    width: `${Math.min(100, Math.max(0, progress.percent))}%`,
                  }}
                />
              </div>
            </div>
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
