import { useState } from "react";
import { Download, FolderArchive, RefreshCw, Trash2, X } from "lucide-react";
import type {
  ArmToolchainStatus,
  PioStatus,
  ToolchainProgress,
  ToolchainStatus,
} from "../types";

interface ToolchainModalProps {
  open: boolean;
  status: ToolchainStatus;
  progress: ToolchainProgress | null;
  busy: boolean;
  error: string | null;
  pioStatus: PioStatus | null;
  pioBusy: boolean;
  pioError: string | null;
  ghdlPath: string | null;
  ghdlBusy: boolean;
  ghdlError: string | null;
  armStatus: ArmToolchainStatus | null;
  armBusy: boolean;
  armError: string | null;
  onClose: () => void;
  onInstallUrl: (url: string) => void;
  onImportOffline: (archivePath: string) => void;
  onRefreshPio: () => void;
  onInstallPio: () => void;
  onInstallPythonAndPio: (pythonVersion: string, cleanReinstall?: boolean) => void;
  onRefreshGhdl: () => void;
  onInstallGhdl: (url: string) => void;
  onRefreshArm: () => void;
  onSetArmPath: (path: string) => void;
  onInstallArm: (source?: string) => void;
  onInstallPyocd: () => void;
  onDeleteYosys: () => void;
  onDeleteGhdl: () => void;
  onDeleteArm: () => void;
  onDeletePyocd: () => void;
  onDeletePio: () => void;
}

const DEFAULT_OSS_URL =
  "https://github.com/YosysHQ/oss-cad-suite-build/releases/download/2026-11-30/oss-cad-suite-windows-x64-20261130.tgz";

export function ToolchainModal({
  open,
  status,
  progress,
  busy,
  error,
  pioStatus,
  pioBusy,
  pioError,
  ghdlPath,
  ghdlBusy,
  ghdlError,
  armStatus,
  armBusy,
  armError,
  onClose,
  onInstallUrl,
  onImportOffline,
  onRefreshPio,
  onInstallPio,
  onInstallPythonAndPio,
  onRefreshGhdl,
  onInstallGhdl,
  onRefreshArm,
  onSetArmPath,
  onInstallArm,
  onInstallPyocd,
  onDeleteYosys,
  onDeleteGhdl,
  onDeleteArm,
  onDeletePyocd,
  onDeletePio,
}: ToolchainModalProps) {
  const [url, setUrl] = useState(DEFAULT_OSS_URL);
  const [archivePath, setArchivePath] = useState("");
  const [ghdlUrl, setGhdlUrl] = useState("latest");
  const [armPathInput, setArmPathInput] = useState("");
  const [armSourceInput, setArmSourceInput] = useState("");
  const [pythonVersion, setPythonVersion] = useState("3.12.8");

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded border border-[#C8CDD2] bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2.5">
          <div>
            <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
              OSS CAD Suite &amp; ESP32-S3 Toolchain Manager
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
            <div className="flex items-center justify-between gap-2 rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
              <span className="min-w-0 break-all">Active Yosys: {status.Ready.yosys_path}</span>
              <button
                type="button"
                disabled={busy}
                onClick={onDeleteYosys}
                title="Delete managed OSS CAD Suite / Yosys"
                className="flex shrink-0 items-center gap-1 rounded border border-[#C42B1C]/40 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-[#C42B1C] hover:bg-[#FDECEA] disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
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

          {/* GHDL VHDL Frontend Downloader */}
          <div className="space-y-2 border-t border-[#C8CDD2] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#1E1E1E]">
                VHDL Support (GHDL Standalone CLI)
              </span>
              <button
                type="button"
                disabled={ghdlBusy}
                onClick={onRefreshGhdl}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-[#F0F0F0] px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${ghdlBusy ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>

            {ghdlPath ? (
              <div className="flex items-center justify-between gap-2 rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
                <span className="min-w-0 break-all">GHDL Ready: {ghdlPath}</span>
                <button
                  type="button"
                  disabled={ghdlBusy}
                  onClick={onDeleteGhdl}
                  title="Delete managed GHDL"
                  className="flex shrink-0 items-center gap-1 rounded border border-[#C42B1C]/40 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-[#C42B1C] hover:bg-[#FDECEA] disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="rounded border border-[#B25E00]/40 bg-[#FFF4E5] px-2.5 py-1.5 text-[11px] font-medium text-[#B25E00]">
                  GHDL Not Installed (required for .vhd / .vhdl elaboration &amp; synthesis)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ghdlUrl}
                    onChange={(e) => setGhdlUrl(e.target.value)}
                    disabled={ghdlBusy}
                    placeholder="latest or direct GHDL Windows .zip URL"
                    className="flex-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={ghdlBusy}
                    onClick={() => onInstallGhdl(ghdlUrl.trim() || "latest")}
                    className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {ghdlBusy ? "Installing..." : "Install GHDL"}
                  </button>
                </div>
              </div>
            )}

            {ghdlError && (
              <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2.5 font-mono text-[11px] text-[#C42B1C]">
                {ghdlError}
              </div>
            )}
          </div>

          {/* ARM GNU Toolchain & pyOCD (NXP FRDM-MCXA156) */}
          <div className="space-y-2 border-t border-[#C8CDD2] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#1E1E1E]">
                ARM GNU Toolchain (arm-none-eabi-g++) &amp; pyOCD (FRDM-MCXA156)
              </span>
              <button
                type="button"
                disabled={armBusy}
                onClick={onRefreshArm}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-[#F0F0F0] px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${armBusy ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>

            {armStatus?.arm_gcc_installed ? (
              <div className="flex items-start justify-between gap-2 rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
                <div className="min-w-0 break-all">
                  <div>
                    Installed: {armStatus.arm_gcc_path}
                    {armStatus.arm_gcc_version ? ` (${armStatus.arm_gcc_version})` : ""}
                  </div>
                  {armStatus.arm_objcopy_path && (
                    <div className="mt-0.5 text-[10px]">
                      objcopy: {armStatus.arm_objcopy_path}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={armBusy}
                  onClick={onDeleteArm}
                  title="Delete managed ARM GNU Toolchain"
                  className="flex shrink-0 items-center gap-1 rounded border border-[#C42B1C]/40 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-[#C42B1C] hover:bg-[#FDECEA] disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            ) : (
              <div className="rounded border border-[#B25E00]/40 bg-[#FFF4E5] px-2.5 py-1.5 text-[11px] font-medium text-[#B25E00]">
                Missing: arm-none-eabi-g++ not found (required for NXP FRDM-MCXA156)
              </div>
            )}

            {armStatus?.pyocd_installed ? (
              <div className="flex items-center justify-between gap-2 rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
                <span className="min-w-0 break-all">
                  pyOCD Installed: {armStatus.pyocd_path}
                  {armStatus.pyocd_version ? ` (v${armStatus.pyocd_version})` : ""} ·
                  mcxa156 pack: {armStatus.mcxa156_pack_installed ? "Installed" : "Missing"}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {!armStatus.mcxa156_pack_installed && (
                    <button
                      type="button"
                      disabled={armBusy}
                      onClick={onInstallPyocd}
                      className="rounded border border-[#0066B8] bg-[#0066B8] px-2 py-0.5 font-sans text-[10px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                    >
                      Install Pack
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={armBusy}
                    onClick={onDeletePyocd}
                    title="Uninstall pyOCD"
                    className="flex items-center gap-1 rounded border border-[#C42B1C]/40 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-[#C42B1C] hover:bg-[#FDECEA] disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded border border-[#B25E00]/40 bg-[#FFF4E5] p-2.5">
                <span className="text-[11px] font-medium text-[#B25E00]">
                  Missing: pyocd not found (needed for MCU-Link CMSIS-DAP flashing)
                </span>
                <button
                  type="button"
                  disabled={armBusy}
                  onClick={onInstallPyocd}
                  className="flex shrink-0 items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  <Download className="h-3 w-3" />
                  {armBusy ? "Installing..." : "Install pyOCD"}
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={armPathInput}
                onChange={(e) => setArmPathInput(e.target.value)}
                disabled={armBusy}
                placeholder={
                  armStatus?.custom_arm_bin_dir ??
                  "Optional custom ARM GNU bin folder (e.g. C:\\...\\bin)"
                }
                className="flex-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <button
                type="button"
                disabled={armBusy}
                onClick={() => onSetArmPath(armPathInput)}
                className="rounded border border-[#C8CDD2] bg-[#F0F0F0] px-2.5 py-1.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                Apply Path
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={armSourceInput}
                onChange={(e) => setArmSourceInput(e.target.value)}
                disabled={armBusy}
                placeholder="Optional ARM GNU .zip path or URL (blank = auto-download ARM GNU 13.3 + pip pyocd)"
                className="flex-1 rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <button
                type="button"
                disabled={armBusy}
                onClick={() => onInstallArm(armSourceInput)}
                className="flex shrink-0 items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {armBusy
                  ? "Installing..."
                  : armStatus?.arm_gcc_installed && armStatus?.pyocd_installed
                    ? "Reinstall"
                    : "Install"}
              </button>
            </div>

            {armError && (
              <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2.5 font-mono text-[11px] text-[#C42B1C]">
                {armError}
              </div>
            )}
          </div>

          {/* ESP32-S3 Hardware Toolchain (PlatformIO CLI) */}
          <div className="space-y-2 border-t border-[#C8CDD2] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#1E1E1E]">
                ESP32-S3 Hardware Toolchain (PlatformIO CLI)
              </span>
              <button
                type="button"
                disabled={pioBusy}
                onClick={onRefreshPio}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-[#F0F0F0] px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${pioBusy ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>

            {pioStatus?.installed ? (
              <div className="flex items-center justify-between gap-2 rounded border border-[#1A7F37]/40 bg-[#E6F4EA] p-2.5 font-mono text-[11px] text-[#1A7F37]">
                <span className="min-w-0 break-all">
                  PIO Ready ({pioStatus.is_isolated ? "Isolated" : "System"}):{" "}
                  {pioStatus.path}
                  {pioStatus.version ? ` (${pioStatus.version})` : ""}
                </span>
                <button
                  type="button"
                  disabled={pioBusy}
                  onClick={onDeletePio}
                  title="Delete isolated PlatformIO toolchain"
                  className="flex shrink-0 items-center gap-1 rounded border border-[#C42B1C]/40 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-[#C42B1C] hover:bg-[#FDECEA] disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded border border-[#B25E00]/40 bg-[#FFF4E5] p-2.5">
                <span className="text-[11px] font-medium text-[#B25E00]">
                  PlatformIO Not Found on PATH or Python Scripts
                </span>
                <button
                  type="button"
                  disabled={pioBusy}
                  onClick={onInstallPio}
                  className="flex shrink-0 items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  <Download className="h-3 w-3" />
                  {pioBusy ? "Installing..." : "Install PlatformIO (pip)"}
                </button>
              </div>
            )}

            {(pioStatus?.existing_system_pio || pioStatus?.existing_user_pio_dir) && (
              <div className="space-y-2 rounded border border-[#B25E00]/40 bg-[#FFF4E5]/70 p-2.5">
                <div className="text-[11px] font-semibold text-[#B25E00]">
                  Existing PlatformIO detected
                  {pioStatus.existing_system_pio
                    ? `: ${pioStatus.existing_system_pio}`
                    : " (~/.platformio)"}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={pioBusy}
                    onClick={onRefreshPio}
                    className="rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
                  >
                    Use Existing
                  </button>
                  <button
                    type="button"
                    disabled={pioBusy || !pythonVersion.trim()}
                    onClick={() => onInstallPythonAndPio(pythonVersion.trim(), false)}
                    className="rounded border border-[#0066B8] bg-[#DCEBF7] px-2 py-0.5 text-[11px] font-medium text-[#0066B8] hover:bg-[#C6E0F5]"
                  >
                    Isolate in App Toolchain Dir
                  </button>
                  <button
                    type="button"
                    disabled={pioBusy || !pythonVersion.trim()}
                    onClick={() => onInstallPythonAndPio(pythonVersion.trim(), true)}
                    className="rounded border border-[#C42B1C]/50 bg-[#FDECEA] px-2 py-0.5 text-[11px] font-medium text-[#C42B1C] hover:bg-[#FADBD8]"
                  >
                    Clean / Reinstall
                  </button>
                </div>
              </div>
            )}

            {pioStatus && pioStatus.detected_pythons.length > 0 && (
              <div className="rounded border border-[#E6E8EB] bg-[#F8F9FA] px-2.5 py-1.5 font-mono text-[10px] text-[#5A626A]">
                Detected Python(s): {pioStatus.detected_pythons.join(", ")}
              </div>
            )}

            {pioError && (
              <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2.5 font-mono text-[11px] text-[#C42B1C]">
                {pioError}
              </div>
            )}

            <div className="space-y-1.5 rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2.5">
              <label className="block text-[11px] font-medium text-[#1E1E1E]">
                Managed Python Installer + Auto Add to User PATH + PIO
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={pythonVersion}
                  onChange={(e) => setPythonVersion(e.target.value)}
                  disabled={pioBusy}
                  placeholder="3.12.8"
                  className="w-28 rounded border border-[#C8CDD2] bg-white px-2 py-1 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                />
                <select
                  value={["3.11.9", "3.12.8", "3.13.1"].includes(pythonVersion) ? pythonVersion : "custom"}
                  onChange={(e) => {
                    if (e.target.value !== "custom") setPythonVersion(e.target.value);
                  }}
                  disabled={pioBusy}
                  className="rounded border border-[#C8CDD2] bg-white px-2 py-1 text-[11px] text-[#1E1E1E]"
                >
                  <option value="3.12.8">Python 3.12.8 (Recommended)</option>
                  <option value="3.11.9">Python 3.11.9</option>
                  <option value="3.13.1">Python 3.13.1</option>
                  <option value="custom">Custom</option>
                </select>
                <button
                  type="button"
                  disabled={pioBusy || !pythonVersion.trim()}
                  onClick={() => onInstallPythonAndPio(pythonVersion.trim())}
                  className="flex shrink-0 items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  <Download className="h-3 w-3" />
                  {pioBusy ? "Installing..." : "Install Python + PIO"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
