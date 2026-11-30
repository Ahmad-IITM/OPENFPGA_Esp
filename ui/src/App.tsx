import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Check, GitBranch, Play, PlayCircle } from "lucide-react";
import {
  EngineeringDrawer,
  type BottomTab,
} from "./components/EngineeringDrawer";
import { FlowNavigator, type FlowAction } from "./components/FlowNavigator";
import { RtlSchematicView } from "./components/RtlSchematicView";
import { SourcesTree } from "./components/SourcesTree";
import { ToolchainModal } from "./components/ToolchainModal";
import { TopStatusBar } from "./components/TopStatusBar";
import { WaveformIlaView } from "./components/WaveformIlaView";
import {
  DEFAULT_HDL,
  DEFAULT_TB,
  DEFAULT_XDC,
  type DeviceTelemetryFrame,
  type DrcReport,
  type EspPortInfo,
  type IlaConfig,
  type IlaStatus,
  type RtlGraph,
  type SimulationResult,
  type StaReport,
  type ToolchainProgress,
  type ToolchainStatus,
  type WaveformData,
} from "./types";

type CenterTab = "hdl" | "tb" | "xdc" | "schematic" | "waveform" | "summary";

export function App() {
  const [toolchainStatus, setToolchainStatus] =
    useState<ToolchainStatus>("NotInstalled");
  const [toolchainModalOpen, setToolchainModalOpen] = useState(false);
  const [toolchainProgress, setToolchainProgress] =
    useState<ToolchainProgress | null>(null);
  const [toolchainBusy, setToolchainBusy] = useState(false);
  const [toolchainError, setToolchainError] = useState<string | null>(null);

  const [ports, setPorts] = useState<EspPortInfo[]>([]);
  const [selectedPort, setSelectedPort] = useState("");
  const [mockMode, setMockMode] = useState(true);
  const [connected, setConnected] = useState(false);

  const [telemetry, setTelemetry] = useState<DeviceTelemetryFrame | null>(null);
  const [fps, setFps] = useState(0);
  const frameCountRef = useRef(0);

  const [centerTab, setCenterTab] = useState<CenterTab>("hdl");
  const [bottomTab, setBottomTab] = useState<BottomTab>("drc");
  const [activeFlow, setActiveFlow] = useState<FlowAction | null>("hdl");

  const [hdlText, setHdlText] = useState(DEFAULT_HDL);
  const [tbText, setTbText] = useState(DEFAULT_TB);
  const [xdcText, setXdcText] = useState(DEFAULT_XDC);
  const [topModule, setTopModule] = useState("z720_blinky");
  const [topTb] = useState("tb_z720_blinky");
  const [fileExt, setFileExt] = useState("sv");

  const [drc, setDrc] = useState<DrcReport | null>(null);
  const [sta, setSta] = useState<StaReport | null>(null);
  const [rtlGraph, setRtlGraph] = useState<RtlGraph | null>(null);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [waveformSource, setWaveformSource] = useState<"sim" | "ila" | null>(null);
  const [ilaStatus, setIlaStatus] = useState<IlaStatus>("Idle");
  const [virtualInputsMask, setVirtualInputsMask] = useState(0);
  const [logs, setLogs] = useState<string[]>([
    "[INFO] OpenFPGA-ESP Vivado-style IDE initialized (target: xc7z020clg400-1)",
  ]);

  const [actionError, setActionError] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [synthBusy, setSynthBusy] = useState(false);
  const [elaborateBusy, setElaborateBusy] = useState(false);

  const appendLog = (msg: string) => {
    const ts = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 200));
  };

  const refreshPorts = async () => {
    try {
      const found = await invoke<EspPortInfo[]>("list_serial_ports");
      setPorts(found);
      if (found.length > 0 && !selectedPort) {
        const preferred = found.find((p) => p.is_recommended) ?? found[0];
        setSelectedPort(preferred.port_name);
      }
    } catch {
      // Browser preview fallback when Tauri runtime is absent
    }
  };

  useEffect(() => {
    invoke<ToolchainStatus>("get_toolchain_status")
      .then(setToolchainStatus)
      .catch(() => {});
    refreshPorts();
    invoke<DrcReport>("validate_xdc", { xdcText })
      .then(setDrc)
      .catch(() => {});

    const unlistenTelem = listen<DeviceTelemetryFrame>("hil-telemetry", (e) => {
      setTelemetry(e.payload);
      frameCountRef.current += 1;
    });

    const unlistenProgress = listen<ToolchainProgress>(
      "toolchain-progress",
      (e) => {
        setToolchainProgress(e.payload);
      }
    );

    const unlistenIla = listen<WaveformData>("ila-triggered", (e) => {
      setWaveform(e.payload);
      setWaveformSource("ila");
      setIlaStatus("Triggered");
      setCenterTab("waveform");
      appendLog(
        `[ILA] Trigger captured ${e.payload.signals.length} probe signals (${e.payload.end_time + 1} samples)`
      );
    });

    const fpsTimer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    return () => {
      window.clearInterval(fpsTimer);
      unlistenTelem.then((fn) => fn()).catch(() => {});
      unlistenProgress.then((fn) => fn()).catch(() => {});
      unlistenIla.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const handleOpenVirtualBoard = async () => {
    try {
      const existing = await WebviewWindow.getByLabel("virtual-board");
      if (existing) {
        await existing.setFocus();
        return;
      }
      new WebviewWindow("virtual-board", {
        url: "/?view=board",
        title: "Virtual Z7-20 Board — ESP32-S3 HIL",
        width: 960,
        height: 680,
        minWidth: 720,
        minHeight: 520,
        resizable: true,
      });
    } catch (err) {
      setActionError(`Failed to open Virtual Board window: ${String(err)}`);
    }
  };

  const handleValidateXdc = async () => {
    setActionError(null);
    try {
      const report = await invoke<DrcReport>("validate_xdc", { xdcText });
      setDrc(report);
      setBottomTab("drc");
      appendLog(
        `validate_xdc: ${report.bindings.length} bindings, ${report.errors.length} errors, ${report.warnings.length} warnings`
      );
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] validate_xdc: ${String(err)}`);
    }
  };

  const handleRunSimulation = async () => {
    setActionError(null);
    setSimBusy(true);
    try {
      const res = await invoke<SimulationResult>("run_hdl_testbench", {
        hdlSource: hdlText,
        tbSource: tbText,
        fileExt,
        topTb,
      });
      if (res.log) {
        for (const line of res.log.split(/\r?\n/).filter((l) => l.trim())) {
          appendLog(`[SIM] ${line}`);
        }
      }
      setBottomTab("console");
      if (res.waveform) {
        setWaveform(res.waveform);
        setWaveformSource("sim");
        setCenterTab("waveform");
      }
      if (!res.passed) {
        setActionError("Behavioral simulation failed. Check Tcl / Log Console.");
      }
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] simulation: ${String(err)}`);
    } finally {
      setSimBusy(false);
    }
  };

  const handleArmIla = async (config: IlaConfig) => {
    setActionError(null);
    try {
      await invoke("arm_ila_trigger", { config });
      setIlaStatus("Armed");
      appendLog(
        `[ILA] Armed trigger on ${config.trigger_signal} (depth ${config.sample_depth})`
      );
    } catch (err) {
      setActionError(String(err));
    }
  };

  const handleForceVlaInputs = async (nextMask: number, clockControl: number) => {
    setVirtualInputsMask(nextMask);
    if (!connected) return;
    try {
      await invoke("update_virtual_inputs", {
        virtualInputsMask: nextMask,
        clockControl,
        targetHz: 1_000_000,
      });
    } catch (err) {
      setActionError(String(err));
    }
  };

  const handleElaborate = async () => {
    setActionError(null);
    setElaborateBusy(true);
    setCenterTab("schematic");
    try {
      const graph = await invoke<RtlGraph>("generate_rtl_schematic", {
        hdlSource: hdlText,
        fileExt,
        topModule,
      });
      setRtlGraph(graph);
      appendLog(
        `elaborate_rtl: ${graph.module_name} (${graph.ports.length} ports, ${graph.cells.length} cells)`
      );
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] elaborate_rtl: ${String(err)}`);
    } finally {
      setElaborateBusy(false);
    }
  };

  const handleSynthAndSta = async () => {
    setActionError(null);
    setSynthBusy(true);
    try {
      const report = await invoke<StaReport>("run_synthesis_and_sta", {
        hdlSource: hdlText,
        fileExt,
        topModule,
        xdcText,
      });
      setSta(report);
      setBottomTab("sta");
      appendLog(
        `synth_xilinx + STA: LUT=${report.utilization.total_luts}, FF=${report.utilization.ffs}, WNS=${report.wns_ns.toFixed(3)}ns`
      );
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] synth_xilinx: ${String(err)}`);
    } finally {
      setSynthBusy(false);
    }
  };

  const handleConnect = async () => {
    setActionError(null);
    try {
      await invoke("connect_hil", {
        portName: mockMode ? null : selectedPort,
        mockMode,
      });
      setConnected(true);
      await invoke("update_virtual_inputs", {
        virtualInputsMask: 0,
        clockControl: 1,
        targetHz: 1_000_000,
      });
      appendLog(
        `connect_hil: connected (${mockMode ? "Mock HIL" : selectedPort})`
      );
    } catch (err) {
      setActionError(String(err));
    }
  };

  const handleDisconnect = async () => {
    try {
      await invoke("disconnect_hil");
      appendLog("disconnect_hil: session closed");
    } finally {
      setConnected(false);
      setTelemetry(null);
      setFps(0);
    }
  };

  const handleFlowAction = (action: FlowAction) => {
    setActiveFlow(action);
    switch (action) {
      case "summary":
        setCenterTab("summary");
        break;
      case "hdl":
        setCenterTab("hdl");
        break;
      case "tb":
        setCenterTab("tb");
        break;
      case "xdc":
        setCenterTab("xdc");
        break;
      case "toolchain":
        setToolchainModalOpen(true);
        break;
      case "sim":
        handleRunSimulation();
        break;
      case "elaborate":
        handleElaborate();
        break;
      case "synth":
        handleSynthAndSta();
        break;
      case "utilization":
      case "timing":
        setBottomTab("sta");
        break;
      case "board":
        handleOpenVirtualBoard();
        break;
      case "ila":
        setCenterTab("waveform");
        break;
      case "toggle-hil":
        if (connected) handleDisconnect();
        else handleConnect();
        break;
      case "validate-xdc":
        handleValidateXdc();
        break;
    }
  };

  const handleInstallUrl = async (url: string) => {
    setToolchainBusy(true);
    setToolchainError(null);
    try {
      const status = await invoke<ToolchainStatus>("install_toolchain_from_url", {
        url,
      });
      setToolchainStatus(status);
      appendLog("Installed oss-cad-suite toolchain.");
    } catch (err) {
      setToolchainError(String(err));
    } finally {
      setToolchainBusy(false);
    }
  };

  const handleImportOffline = async (archivePath: string) => {
    setToolchainBusy(true);
    setToolchainError(null);
    try {
      const status = await invoke<ToolchainStatus>("import_offline_toolchain", {
        archivePath,
      });
      setToolchainStatus(status);
      appendLog("Imported offline oss-cad-suite archive.");
    } catch (err) {
      setToolchainError(String(err));
    } finally {
      setToolchainBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F0F0F0] text-[#1E1E1E]">
      <TopStatusBar
        toolchainStatus={toolchainStatus}
        onOpenToolchainModal={() => setToolchainModalOpen(true)}
        ports={ports}
        selectedPort={selectedPort}
        onSelectPort={setSelectedPort}
        onRefreshPorts={refreshPorts}
        mockMode={mockMode}
        onToggleMockMode={setMockMode}
        connected={connected}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onOpenVirtualBoard={handleOpenVirtualBoard}
        telemetry={telemetry}
        fps={fps}
      />

      {actionError && (
        <div className="border-b border-[#C42B1C]/40 bg-[#FDECEA] px-3 py-1 font-mono text-[11px] text-[#C42B1C]">
          {actionError}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Left: Vivado Flow Navigator */}
        <FlowNavigator
          activeAction={activeFlow}
          connected={connected}
          simBusy={simBusy}
          elaborateBusy={elaborateBusy}
          synthBusy={synthBusy}
          onAction={handleFlowAction}
        />

        {/* Narrow Sources Tree */}
        <SourcesTree
          topModule={topModule}
          topTb={topTb}
          fileExt={fileExt}
          activeTab={centerTab}
          onSelectHdl={() => {
            setCenterTab("hdl");
            setActiveFlow("hdl");
          }}
          onSelectTb={() => {
            setCenterTab("tb");
            setActiveFlow("tb");
          }}
          onSelectXdc={() => {
            setCenterTab("xdc");
            setActiveFlow("xdc");
          }}
        />

        {/* Center + Bottom Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {/* Center Tab Strip + Quick Actions */}
          <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 select-none">
            <div className="flex items-center gap-1">
              {[
                { id: "hdl" as const, label: `${topModule}.${fileExt}` },
                { id: "tb" as const, label: `${topTb}.${fileExt}` },
                { id: "xdc" as const, label: "z720_constraints.xdc" },
                { id: "schematic" as const, label: "RTL Schematic" },
                { id: "waveform" as const, label: "Waveform / ILA" },
                { id: "summary" as const, label: "Project Summary" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCenterTab(t.id)}
                  className={`rounded-t px-2.5 py-1 text-[11px] font-medium ${
                    centerTab === t.id
                      ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                      : "text-[#5A626A] hover:text-[#1E1E1E]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={topModule}
                onChange={(e) => setTopModule(e.target.value)}
                title="Top module"
                className="w-28 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <select
                value={fileExt}
                onChange={(e) => setFileExt(e.target.value)}
                className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E1E1E] focus:outline-none"
              >
                <option value="sv">.sv</option>
                <option value="v">.v</option>
                <option value="vhd">.vhd</option>
              </select>
              <button
                type="button"
                onClick={handleValidateXdc}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#F0F0F0]"
              >
                <Check className="h-3 w-3 text-[#1A7F37]" />
                Validate XDC
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={handleRunSimulation}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#F0F0F0] disabled:opacity-50"
              >
                <PlayCircle className="h-3 w-3 text-[#1A7F37]" />
                {simBusy ? "Sim..." : "Run Sim"}
              </button>
              <button
                type="button"
                disabled={elaborateBusy}
                onClick={handleElaborate}
                className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#F0F0F0] disabled:opacity-50"
              >
                <GitBranch className="h-3 w-3 text-[#0066B8]" />
                Elaborate
              </button>
              <button
                type="button"
                disabled={synthBusy}
                onClick={handleSynthAndSta}
                className="flex items-center gap-1 rounded border border-[#0066B8] bg-[#0066B8] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {synthBusy ? "Synthesizing..." : "Synth & STA"}
              </button>
            </div>
          </div>

          {/* Center Workspace Body */}
          <div className="min-h-0 flex-1 overflow-hidden">
            {centerTab === "hdl" && (
              <textarea
                value={hdlText}
                onChange={(e) => setHdlText(e.target.value)}
                spellCheck={false}
                className="h-full w-full resize-none bg-white p-3 font-mono text-[12px] leading-relaxed text-[#1E1E1E] focus:outline-none"
              />
            )}

            {centerTab === "tb" && (
              <textarea
                value={tbText}
                onChange={(e) => setTbText(e.target.value)}
                spellCheck={false}
                className="h-full w-full resize-none bg-white p-3 font-mono text-[12px] leading-relaxed text-[#1E1E1E] focus:outline-none"
              />
            )}

            {centerTab === "xdc" && (
              <textarea
                value={xdcText}
                onChange={(e) => setXdcText(e.target.value)}
                spellCheck={false}
                className="h-full w-full resize-none bg-white p-3 font-mono text-[12px] leading-relaxed text-[#1E1E1E] focus:outline-none"
              />
            )}

            {centerTab === "schematic" && (
              <RtlSchematicView
                graph={rtlGraph}
                busy={elaborateBusy}
                onRefresh={handleElaborate}
              />
            )}

            {centerTab === "waveform" && (
              <WaveformIlaView
                waveform={waveform}
                waveformSource={waveformSource}
                ilaStatus={ilaStatus}
                connected={connected}
                telemetry={telemetry}
                virtualInputsMask={virtualInputsMask}
                onArmIla={handleArmIla}
                onForceVlaInputs={handleForceVlaInputs}
                onRunSim={handleRunSimulation}
                simBusy={simBusy}
              />
            )}

            {centerTab === "summary" && (
              <div className="h-full overflow-auto bg-[#F8F9FA] p-4">
                <div className="grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded border border-[#C8CDD2] bg-white p-3">
                    <h3 className="mb-2 border-b border-[#E6E8EB] pb-1 text-[12px] font-semibold text-[#1E1E1E]">
                      Project Settings
                    </h3>
                    <dl className="space-y-1 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <dt className="text-[#5A626A]">Target Part:</dt>
                        <dd>xc7z020clg400-1 (Virtual Z7-20)</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#5A626A]">Top Module:</dt>
                        <dd>{topModule}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#5A626A]">HIL Target:</dt>
                        <dd>ESP32-S3 DevKit N16R8</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#5A626A]">Toolchain:</dt>
                        <dd>
                          {toolchainStatus === "NotInstalled"
                            ? "Not Installed"
                            : "OSS CAD Suite (Yosys)"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded border border-[#C8CDD2] bg-white p-3">
                    <h3 className="mb-2 border-b border-[#E6E8EB] pb-1 text-[12px] font-semibold text-[#1E1E1E]">
                      Synthesis &amp; Timing Status
                    </h3>
                    {sta ? (
                      <dl className="space-y-1 font-mono text-[11px]">
                        <div className="flex justify-between">
                          <dt className="text-[#5A626A]">WNS:</dt>
                          <dd
                            className={
                              sta.wns_ns >= 0
                                ? "font-semibold text-[#1A7F37]"
                                : "font-semibold text-[#C42B1C]"
                            }
                          >
                            {sta.wns_ns.toFixed(3)} ns
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#5A626A]">Est. Fmax:</dt>
                          <dd>{sta.achieved_fmax_mhz.toFixed(1)} MHz</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#5A626A]">Slice LUTs:</dt>
                          <dd>
                            {sta.utilization.total_luts} (
                            {sta.utilization.lut_pct.toFixed(2)}%)
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#5A626A]">Registers (FF):</dt>
                          <dd>
                            {sta.utilization.ffs} (
                            {sta.utilization.ff_pct.toFixed(2)}%)
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="text-[11px] text-[#5A626A]">
                        Synthesis has not been run yet.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Tabbed Engineering Drawer */}
          <EngineeringDrawer
            activeTab={bottomTab}
            onTabChange={setBottomTab}
            drc={drc}
            sta={sta}
            logs={logs}
          />
        </div>
      </div>

      <ToolchainModal
        open={toolchainModalOpen}
        status={toolchainStatus}
        progress={toolchainProgress}
        busy={toolchainBusy}
        error={toolchainError}
        onClose={() => setToolchainModalOpen(false)}
        onInstallUrl={handleInstallUrl}
        onImportOffline={handleImportOffline}
      />
    </div>
  );
}

export default App;
