import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Check, FilePlus, GitBranch, Play, PlayCircle, Save } from "lucide-react";
import { AddSourceModal, type SourceCategory } from "./components/AddSourceModal";
import { CodeEditor, type JumpRequest } from "./components/CodeEditor";
import {
  EngineeringDrawer,
  type BottomTab,
} from "./components/EngineeringDrawer";
import { FlowNavigator, type FlowAction } from "./components/FlowNavigator";
import { ProjectModal } from "./components/ProjectModal";
import { ProjectSummary } from "./components/ProjectSummary";
import { RealFpgaModal } from "./components/RealFpgaModal";
import {
  ResizeSplitter,
  resetAllPersistedLayouts,
  usePersistedSize,
} from "./components/ResizeSplitter";
import { RtlSchematicView } from "./components/RtlSchematicView";
import { SourcesTree } from "./components/SourcesTree";
import { StartPage } from "./components/StartPage";
import { ToolchainModal } from "./components/ToolchainModal";
import { TopStatusBar, type QuickAccessItem } from "./components/TopStatusBar";
import { VivadoContextMenu } from "./components/VivadoContextMenu";
import { WaveformIlaView } from "./components/WaveformIlaView";
import { drcToDiagnostics, parseToolDiagnostics } from "./utils/diagnostics";
import { extractHdlProbes } from "./utils/hdlProbes";
import { computeWaveformToggleActivity } from "./utils/toggleActivity";
import { mergeWaveformsSequential } from "./utils/waveformMerge";
import {
  DEFAULT_HDL,
  DEFAULT_TB,
  DEFAULT_XDC,
  type DetectedSerialPort,
  type DeviceTelemetryFrame,
  type DiagnosticItem,
  type DrcReport,
  type EspModelId,
  type FpgaDetectResult,
  type IlaConfig,
  type IlaStatus,
  type LayoutPreset,
  type PioStatus,
  type ArmToolchainStatus,
  type ProjectManifest,
  type ProjectState,
  type RecentProject,
  type RtlGraph,
  type SimulationConfig,
  type SimulationResult,
  type StaReport,
  type TargetMode,
  type ToolchainProgress,
  type ToolchainStatus,
  type WaveformData,
} from "./types";

type CenterTab = "hdl" | "tb" | "xdc" | "schematic" | "waveform" | "summary";

const RECENT_PROJECTS_KEY = "openfpga_recent_projects_v1";

function loadRecentProjects(): RecentProject[] {
  try {
    const raw = localStorage.getItem(RECENT_PROJECTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function fileExtOf(path: string): string {
  const dot = path.lastIndexOf(".");
  return dot > 0 ? path.slice(dot + 1).toLowerCase() : "sv";
}

function baseNameOf(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

export function App() {
  const [toolchainStatus, setToolchainStatus] =
    useState<ToolchainStatus>("NotInstalled");
  const [toolchainModalOpen, setToolchainModalOpen] = useState(false);
  const [toolchainProgress, setToolchainProgress] =
    useState<ToolchainProgress | null>(null);
  const [toolchainBusy, setToolchainBusy] = useState(false);
  const [toolchainError, setToolchainError] = useState<string | null>(null);
  const [pioStatus, setPioStatus] = useState<PioStatus | null>(null);
  const [pioBusy, setPioBusy] = useState(false);
  const [pioError, setPioError] = useState<string | null>(null);
  const [ghdlPath, setGhdlPath] = useState<string | null>(null);
  const [ghdlBusy, setGhdlBusy] = useState(false);
  const [ghdlError, setGhdlError] = useState<string | null>(null);
  const [armStatus, setArmStatus] = useState<ArmToolchainStatus | null>(null);
  const [armBusy, setArmBusy] = useState(false);
  const [armError, setArmError] = useState<string | null>(null);
  const [flashSuccessInfo, setFlashSuccessInfo] = useState<{
    topModule: string;
    boardLabel: string;
    port: string;
    status: string;
  } | null>(null);

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projectModalTab, setProjectModalTab] = useState<"create" | "open">("create");
  const [projectBusy, setProjectBusy] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(
    loadRecentProjects
  );

  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [addSourceBusy, setAddSourceBusy] = useState(false);
  const [addSourceError, setAddSourceError] = useState<string | null>(null);

  const [targetMode, setTargetMode] = useState<TargetMode>("esp32_hil");
  const [realFpgaModalOpen, setRealFpgaModalOpen] = useState(false);
  const [fpgaDetectResult, setFpgaDetectResult] =
    useState<FpgaDetectResult | null>(null);
  const [fpgaDetectBusy, setFpgaDetectBusy] = useState(false);
  const [fpgaProgramBusy, setFpgaProgramBusy] = useState(false);
  const [fpgaError, setFpgaError] = useState<string | null>(null);

  const [importXdcOpen, setImportXdcOpen] = useState(false);
  const [importXdcPath, setImportXdcPath] = useState("");
  const [importXdcError, setImportXdcError] = useState<string | null>(null);

  // Start on Homepage (StartPage) with no project loaded
  const [showStartPage, setShowStartPage] = useState(true);
  const [projectDir, setProjectDir] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("No Project");
  const [designSources, setDesignSources] = useState<string[]>([]);
  const [simSources, setSimSources] = useState<string[]>([]);
  const [constraints, setConstraints] = useState<string[]>([]);
  const [filesMap, setFilesMap] = useState<Record<string, string>>({});
  const [activeDesignFile, setActiveDesignFile] = useState("");
  const [activeSimFile, setActiveSimFile] = useState("");
  const [activeXdcFile, setActiveXdcFile] = useState("");
  const [topModule, setTopModule] = useState("");
  const [topTb, setTopTb] = useState("");
  const [dirtyFiles, setDirtyFiles] = useState<Record<string, boolean>>({});

  const [serialPorts, setSerialPorts] = useState<DetectedSerialPort[]>([]);
  const [selectedPort, setSelectedPort] = useState("");
  const [espModel, setEspModel] = useState<EspModelId>("esp32-s3-devkitc-1");
  const esp32Detected = serialPorts.some((p) => p.is_esp32);
  const [mockMode, setMockMode] = useState(true);
  const [connected, setConnected] = useState(false);

  const [telemetry, setTelemetry] = useState<DeviceTelemetryFrame | null>(null);
  const [fps, setFps] = useState(0);
  const frameCountRef = useRef(0);

  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>("default");
  const [centerTab, setCenterTab] = useState<CenterTab>("hdl");
  const [bottomTab, setBottomTab] = useState<BottomTab>("tcl");
  const [activeFlow, setActiveFlow] = useState<FlowAction | null>("hdl");
  const [workspaceBanner, setWorkspaceBanner] = useState(
    "PROJECT MANAGER - No Project"
  );
  const [workspaceCtxMenu, setWorkspaceCtxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const [drc, setDrc] = useState<DrcReport | null>(null);
  const [sta, setSta] = useState<StaReport | null>(null);
  const [rtlGraph, setRtlGraph] = useState<RtlGraph | null>(null);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [waveformSource, setWaveformSource] = useState<"sim" | "ila" | "stimulus" | null>(null);
  const [simConfig, setSimConfig] = useState<SimulationConfig>({
    timescale: "1ns",
    default_period: 10,
    duration: 200,
    forces: [],
  });
  const [ilaStatus, setIlaStatus] = useState<IlaStatus>("Idle");
  const [ilaProgress, setIlaProgress] = useState<number | null>(null);
  const [ilaTriggerIdx, setIlaTriggerIdx] = useState<number | null>(null);
  const [isHlaRunning, setIsHlaRunning] = useState(false);
  const [hlaStopped, setHlaStopped] = useState(false);
  const [hlaTriggerMarkers, setHlaTriggerMarkers] = useState<number[]>([]);
  const isHlaRunningRef = useRef(false);
  const activeIlaConfigRef = useRef<IlaConfig | null>(null);
  const ilaTriggerIdxRef = useRef<number | null>(null);
  const waveformSourceRef = useRef<"sim" | "ila" | "stimulus" | null>(null);
  const waveformEndRef = useRef<number>(0);
  const simConfigRef = useRef<SimulationConfig>(simConfig);
  const hdlTextRef = useRef<string>("");
  const fileExtRef = useRef<string>("sv");
  const [virtualInputsMask, setVirtualInputsMask] = useState(0);
  const [logs, setLogs] = useState<string[]>([
    "[INFO] OpenFPGA-ESP Vivado-style IDE initialized (target: xc7z020clg400-1)",
  ]);

  const [actionError, setActionError] = useState<string | null>(null);
  const [toolDiagnostics, setToolDiagnostics] = useState<DiagnosticItem[]>([]);
  const [jumpRequest, setJumpRequest] = useState<JumpRequest | null>(null);
  const [flowWidth, setFlowWidth] = usePersistedSize("flow_w", 208, 150, 340);
  const [sourcesWidth, setSourcesWidth] = usePersistedSize("sources_w", 224, 160, 380);
  const [drawerHeight, setDrawerHeight] = usePersistedSize("drawer_h", 224, 110, 440);
  const [simBusy, setSimBusy] = useState(false);
  const [synthBusy, setSynthBusy] = useState(false);
  const [elaborateBusy, setElaborateBusy] = useState(false);
  const [flashBusy, setFlashBusy] = useState(false);

  const hdlText = filesMap[activeDesignFile] ?? "";
  const tbText = filesMap[activeSimFile] ?? "";
  const xdcText = filesMap[activeXdcFile] ?? "";
  const fileExt = fileExtOf(activeDesignFile);
  const schematicNetActivity = useMemo(
    () => computeWaveformToggleActivity(waveform),
    [waveform]
  );

  simConfigRef.current = simConfig;
  hdlTextRef.current = hdlText;
  fileExtRef.current = fileExt;

  const activeEditorPath =
    centerTab === "hdl"
      ? activeDesignFile
      : centerTab === "tb"
        ? activeSimFile
        : centerTab === "xdc"
          ? activeXdcFile
          : activeDesignFile;

  const appendLog = (msg: string) => {
    const ts = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 200));
  };

  const recordRecentProject = (name: string, dir: string) => {
    setRecentProjects((prev) => {
      const next = [
        { name, project_dir: dir, opened_at: new Date().toISOString() },
        ...prev.filter((p) => p.project_dir !== dir),
      ].slice(0, 8);
      localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const applyProjectState = (state: ProjectState) => {
    setProjectDir(state.project_dir);
    setProjectName(state.manifest.name);
    setTopModule(state.manifest.top_module);
    setTopTb(state.manifest.top_tb);
    setDesignSources(state.manifest.design_sources);
    setSimSources(state.manifest.sim_sources);
    setConstraints(state.manifest.constraints);
    setFilesMap(state.files);
    setDirtyFiles({});
    setDrc(null);
    setSta(null);
    setRtlGraph(null);
    setWaveform(null);
    setWaveformSource(null);
    setTelemetry(null);
    setVirtualInputsMask(0);

    const firstDesign = state.manifest.design_sources[0] ?? "";
    const firstSim = state.manifest.sim_sources[0] ?? "";
    const firstXdc = state.manifest.constraints[0] ?? "";
    setActiveDesignFile(firstDesign);
    setActiveSimFile(firstSim);
    setActiveXdcFile(firstXdc);

    if (firstXdc && state.files[firstXdc]) {
      invoke<DrcReport>("validate_xdc", {
        xdcText: state.files[firstXdc],
        topModule: state.manifest.top_module,
        targetMode,
        hdlSource: firstDesign ? (state.files[firstDesign] ?? "") : "",
        fileExt: firstDesign ? fileExtOf(firstDesign) : "v",
      })
        .then(setDrc)
        .catch(() => {});
    }
    setCenterTab("hdl");
    setActiveFlow("hdl");
    setWorkspaceBanner(`PROJECT MANAGER - ${state.manifest.name}`);
  };

  const updateActiveFileContent = (path: string, content: string) => {
    setFilesMap((prev) => ({ ...prev, [path]: content }));
    if (projectDir) {
      setDirtyFiles((prev) => ({ ...prev, [path]: true }));
    }
  };

  const handleSaveCurrentFile = async () => {
    if (!projectDir) return;
    const path = activeEditorPath;
    const content = filesMap[path];
    if (content === undefined) return;
    try {
      await invoke("save_project_file", {
        projectDir,
        relPath: path,
        content,
      });
      setDirtyFiles((prev) => ({ ...prev, [path]: false }));
      appendLog(`[SAVE] Saved ${path}`);
      invoke("sync_mock_hdl", {
        hdlSource: hdlText,
        fileExt,
        topModule,
      }).catch(() => {});
    } catch (err) {
      setActionError(String(err));
    }
  };

  const applyModelHintFromPort = (port: DetectedSerialPort | undefined) => {
    if (!port?.detected_esp_model) return;
    if (port.detected_esp_model === "Esp32S2DevKit") {
      setEspModel("esp32-s2-devkitm-1");
    } else if (port.detected_esp_model === "FrdmMcxa156") {
      setEspModel("frdm_mcxa156");
    } else if (port.detected_esp_model === "Esp32S3DevKit") {
      setEspModel("esp32-s3-devkitc-1");
    }
  };

  const handleSelectPort = (portName: string) => {
    setSelectedPort(portName);
    const info = serialPorts.find((p) => p.port_name === portName);
    applyModelHintFromPort(info);
  };

  const refreshPorts = async () => {
    try {
      const found = await invoke<DetectedSerialPort[]>("scan_serial_ports");
      setSerialPorts(found);
      if (found.length > 0) {
        const current = found.find((p) => p.port_name === selectedPort);
        if (!selectedPort || !current) {
          const preferred = found.find((p) => p.is_esp32) ?? found[0];
          setSelectedPort(preferred.port_name);
          applyModelHintFromPort(preferred);
        } else {
          applyModelHintFromPort(current);
        }
      } else {
        setSelectedPort("");
      }
    } catch {
      // Browser preview fallback when Tauri runtime is absent
    }
  };

  useEffect(() => {
    invoke<ToolchainStatus>("get_toolchain_status")
      .then(setToolchainStatus)
      .catch(() => {});
    invoke<PioStatus>("check_pio_toolchain")
      .then(setPioStatus)
      .catch(() => {});
    invoke<string | null>("check_ghdl_toolchain")
      .then(setGhdlPath)
      .catch(() => {});
    invoke<ArmToolchainStatus>("check_arm_toolchain")
      .then(setArmStatus)
      .catch(() => {});
    refreshPorts();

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
      const prevEnd =
        waveformSourceRef.current === "ila" ? waveformEndRef.current : -1;
      const offset = prevEnd >= 0 ? prevEnd + 1 : 0;
      const localTrig = ilaTriggerIdxRef.current ?? 0;
      const absTrig = offset + localTrig;

      setWaveform((prev) => {
        const base = waveformSourceRef.current === "ila" ? prev : null;
        const merged = mergeWaveformsSequential(base, e.payload, 1);
        waveformEndRef.current = merged.end_time;
        return merged;
      });
      setWaveformSource("ila");
      waveformSourceRef.current = "ila";
      setHlaTriggerMarkers((prev) => [...prev, absTrig]);
      setIlaTriggerIdx(absTrig);
      setIlaProgress(null);
      setHlaStopped(false);
      setIlaStatus("Triggered");
      setCenterTab("waveform");
      appendLog(
        `[ILA] Trigger captured ${e.payload.signals.length} probe signals (+${e.payload.end_time + 1} samples, total ${offset + e.payload.end_time + 1})`
      );

      if (isHlaRunningRef.current && activeIlaConfigRef.current) {
        const nextCfg = activeIlaConfigRef.current;
        if (nextCfg.capture_mode === "Immediate") {
          invoke("run_immediate_ila_capture", {
            config: nextCfg,
            simConfig: simConfigRef.current,
            hdlSource: hdlTextRef.current,
            fileExt: fileExtRef.current,
          }).catch(() => {});
        } else {
          invoke("arm_ila_trigger", { config: nextCfg }).catch(() => {});
        }
      }
    });

    const unlistenIlaProgress = listen<{ received: number }>("ila-progress", (e) => {
      setIlaProgress(e.payload.received);
    });

    const unlistenIlaTrigIdx = listen<number>("ila-trigger-idx", (e) => {
      ilaTriggerIdxRef.current = e.payload;
      setIlaTriggerIdx(e.payload);
    });

    const unlistenFlash = listen<string>("flash-log", (e) => {
      appendLog(e.payload);
    });

    const unlistenVirtIn = listen<number>("virtual-inputs-changed", (e) => {
      setVirtualInputsMask(e.payload);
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
      unlistenIlaProgress.then((fn) => fn()).catch(() => {});
      unlistenIlaTrigIdx.then((fn) => fn()).catch(() => {});
      unlistenFlash.then((fn) => fn()).catch(() => {});
      unlistenVirtIn.then((fn) => fn()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    invoke("set_mock_mode", { mockMode }).catch(() => {});
  }, [mockMode]);

  useEffect(() => {
    invoke("set_target_mode", { targetMode }).catch(() => {});
  }, [targetMode]);

  useEffect(() => {
    setIsHlaRunning(false);
    isHlaRunningRef.current = false;
    handleClearHla();
    try {
      localStorage.setItem("openfpga_esp_model", espModel);
    } catch {}
    emit("esp-model-changed", espModel).catch(() => {});
  }, [espModel]);

  useEffect(() => {
    if (!connected || !mockMode) return;
    const timer = window.setTimeout(() => {
      invoke("sync_mock_hdl", {
        hdlSource: hdlText,
        fileExt,
        topModule,
      }).catch(() => {});
    }, 200);
    return () => window.clearTimeout(timer);
  }, [connected, mockMode, hdlText, fileExt, topModule]);

  // Ctrl+S shortcut for saving disk project files
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveCurrentFile();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleCreateProject = async (
    dir: string,
    name: string,
    defaultLang: string
  ) => {
    setProjectBusy(true);
    setProjectError(null);
    try {
      const state = await invoke<ProjectState>("create_project", {
        projectDir: dir,
        projectName: name,
        defaultLang,
      });
      applyProjectState(state);
      recordRecentProject(state.manifest.name, state.project_dir);
      setProjectModalOpen(false);
      setShowStartPage(false);
      appendLog(`[PROJECT] Created project '${state.manifest.name}' at ${state.project_dir}`);
    } catch (err) {
      setProjectError(String(err));
    } finally {
      setProjectBusy(false);
    }
  };

  const handleOpenProject = async (dir: string) => {
    setProjectBusy(true);
    setProjectError(null);
    try {
      const state = await invoke<ProjectState>("open_project", {
        projectDir: dir,
      });
      applyProjectState(state);
      recordRecentProject(state.manifest.name, state.project_dir);
      setProjectModalOpen(false);
      setShowStartPage(false);
      appendLog(`[PROJECT] Opened project '${state.manifest.name}' from ${state.project_dir}`);
    } catch (err) {
      setProjectError(String(err));
    } finally {
      setProjectBusy(false);
    }
  };

  const handleOpenExample = () => {
    setProjectDir(null);
    setProjectName("Example: Z7-20 Blinky");
    setDesignSources(["rtl/z720_blinky.sv"]);
    setSimSources(["sim/tb_z720_blinky.sv"]);
    setConstraints(["xdc/z720_constraints.xdc"]);
    setFilesMap({
      "rtl/z720_blinky.sv": DEFAULT_HDL,
      "sim/tb_z720_blinky.sv": DEFAULT_TB,
      "xdc/z720_constraints.xdc": DEFAULT_XDC,
    });
    setActiveDesignFile("rtl/z720_blinky.sv");
    setActiveSimFile("sim/tb_z720_blinky.sv");
    setActiveXdcFile("xdc/z720_constraints.xdc");
    setTopModule("z720_blinky");
    setTopTb("tb_z720_blinky");
    setDirtyFiles({});
    setSta(null);
    setRtlGraph(null);
    setWaveform(null);
    setCenterTab("hdl");
    setActiveFlow("hdl");
    setWorkspaceBanner("PROJECT MANAGER - Example: Z7-20 Blinky");
    setShowStartPage(false);
    invoke<DrcReport>("validate_xdc", {
      xdcText: DEFAULT_XDC,
      topModule: "z720_blinky",
      targetMode,
      hdlSource: DEFAULT_HDL,
      fileExt: "sv",
    })
      .then(setDrc)
      .catch(() => {});
    appendLog("[PROJECT] Loaded Example Project (Z7-20 Blinky)");
  };

  const handleCloseProject = () => {
    setProjectDir(null);
    setProjectName("No Project");
    setDesignSources([]);
    setSimSources([]);
    setConstraints([]);
    setFilesMap({});
    setActiveDesignFile("");
    setActiveSimFile("");
    setActiveXdcFile("");
    setTopModule("");
    setTopTb("");
    setDirtyFiles({});
    setDrc(null);
    setSta(null);
    setRtlGraph(null);
    setWaveform(null);
    setTelemetry(null);
    setVirtualInputsMask(0);
    setShowStartPage(true);
  };

  const handleAddSourceFile = async (
    category: SourceCategory,
    relPath: string,
    content: string
  ) => {
    setAddSourceBusy(true);
    setAddSourceError(null);
    try {
      if (projectDir) {
        const state = await invoke<ProjectState>("add_project_file", {
          projectDir,
          category,
          relPath,
          content,
        });
        setDesignSources(state.manifest.design_sources);
        setSimSources(state.manifest.sim_sources);
        setConstraints(state.manifest.constraints);
        setFilesMap(state.files);
      } else {
        setFilesMap((prev) => ({ ...prev, [relPath]: content }));
        if (category === "design") {
          setDesignSources((prev) =>
            prev.includes(relPath) ? prev : [...prev, relPath]
          );
        } else if (category === "sim") {
          setSimSources((prev) =>
            prev.includes(relPath) ? prev : [...prev, relPath]
          );
        } else {
          setConstraints((prev) =>
            prev.includes(relPath) ? prev : [...prev, relPath]
          );
        }
      }

      if (category === "design") {
        setActiveDesignFile(relPath);
        setCenterTab("hdl");
        if (!topModule.trim()) {
          const stem = baseNameOf(relPath).replace(/\.[^.]+$/, "");
          await handleSetTop(stem, false);
        }
      } else if (category === "sim") {
        setActiveSimFile(relPath);
        setCenterTab("tb");
        if (!topTb.trim()) {
          const stem = baseNameOf(relPath).replace(/\.[^.]+$/, "");
          await handleSetTop(stem, true);
        }
      } else {
        setActiveXdcFile(relPath);
        setCenterTab("xdc");
      }

      setAddSourceOpen(false);
      appendLog(`[SOURCE] Added ${relPath}`);
    } catch (err) {
      setAddSourceError(String(err));
    } finally {
      setAddSourceBusy(false);
    }
  };

  const handleSetTop = async (moduleName: string, isSim: boolean) => {
    if (isSim) setTopTb(moduleName);
    else setTopModule(moduleName);

    if (projectDir) {
      try {
        const manifest = await invoke<ProjectManifest>("set_top_module", {
          projectDir,
          topModule: moduleName,
          isSim,
        });
        setTopModule(manifest.top_module);
        setTopTb(manifest.top_tb);
      } catch (err) {
        setActionError(String(err));
      }
    }
    appendLog(
      `[PROJECT] Set ${isSim ? "top testbench" : "top module"} to '${moduleName}'`
    );
  };

  const handleOpenVirtualBoard = async () => {
    try {
      const existing = await WebviewWindow.getByLabel("virtual-board");
      if (existing) {
        try {
          await existing.unminimize();
          await existing.show();
          await existing.setFocus();
          return;
        } catch {
          await existing.close().catch(() => {});
        }
      }
      const win = new WebviewWindow("virtual-board", {
        url: "/?view=board",
        title:
          targetMode === "real_fpga"
            ? "Virtual Z7-20 Board — Real FPGA (JTAG)"
            : targetMode === "virtual_board"
              ? "Virtual Z7-20 Board — Virtual Only"
              : "Virtual Z7-20 Board — ESP32-S3 HIL",
        width: 960,
        height: 680,
        minWidth: 720,
        minHeight: 520,
        resizable: true,
      });
      win.once("tauri://error", (e) => {
        setActionError(`Failed to open Virtual Board window: ${String(e.payload)}`);
      });
      win.once("tauri://destroyed", () => {
        handleForceVlaInputs(0, 1);
      });
    } catch (err) {
      setActionError(`Failed to open Virtual Board window: ${String(err)}`);
    }
  };

  const handleValidateXdc = async (
    overrideText?: string,
    overrideMode?: TargetMode
  ) => {
    setActionError(null);
    const text = overrideText ?? xdcText;
    const mode = overrideMode ?? targetMode;
    try {
      const report = await invoke<DrcReport>("validate_xdc", {
        xdcText: text,
        topModule,
        targetMode: mode,
        hdlSource: hdlText,
        fileExt,
      });
      setDrc(report);
      setBottomTab("messages");
      appendLog(
        `validate_xdc (${mode}): ${report.bindings.length} bindings, ${report.errors.length} errors, ${report.warnings.length} warnings`
      );
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] validate_xdc: ${String(err)}`);
    }
  };

  const handleChangeTargetMode = (mode: TargetMode) => {
    setTargetMode(mode);
    if (mode === "virtual_board") {
      setMockMode(true);
    }
    appendLog(`[TARGET] Switched hardware mode to ${mode}`);
    if (xdcText.trim()) {
      handleValidateXdc(xdcText, mode);
    }
  };

  const handleDetectRealFpgas = async () => {
    setFpgaDetectBusy(true);
    setFpgaError(null);
    try {
      const res = await invoke<FpgaDetectResult>("detect_real_fpgas");
      setFpgaDetectResult(res);
      appendLog(
        `[JTAG] Detected ${res.devices.length} device(s) via openFPGALoader`
      );
    } catch (err) {
      setFpgaError(String(err));
    } finally {
      setFpgaDetectBusy(false);
    }
  };

  const handleProgramRealFpga = async (
    bitstreamPath: string,
    board: string | null,
    cable: string | null,
    writeFlash: boolean
  ) => {
    setFpgaProgramBusy(true);
    setFpgaError(null);
    setBottomTab("tcl");
    try {
      await invoke<string>("program_real_fpga", {
        bitstreamPath,
        board,
        cable,
        writeFlash,
      });
      appendLog(`[JTAG] Successfully programmed ${bitstreamPath}`);
    } catch (err) {
      setFpgaError(String(err));
      appendLog(`[ERROR] JTAG program: ${String(err)}`);
    } finally {
      setFpgaProgramBusy(false);
    }
  };

  const handleImportCustomXdc = async () => {
    setImportXdcError(null);
    const src = importXdcPath.trim();
    if (!src) return;
    try {
      let nextXdc = "";
      if (projectDir) {
        const state = await invoke<ProjectState>("import_custom_xdc", {
          projectDir,
          sourcePath: src,
        });
        setConstraints(state.manifest.constraints);
        setFilesMap(state.files);
        const imported =
          state.manifest.constraints[state.manifest.constraints.length - 1] ?? "";
        if (imported) {
          setActiveXdcFile(imported);
          nextXdc = state.files[imported] ?? "";
        }
      } else {
        nextXdc = await invoke<string>("read_text_file", { path: src });
        const fileName = src.split(/[\\/]/).pop() || "custom.xdc";
        const rel = `xdc/${fileName}`;
        setConstraints((prev) => (prev.includes(rel) ? prev : [...prev, rel]));
        setFilesMap((prev) => ({ ...prev, [rel]: nextXdc }));
        setActiveXdcFile(rel);
      }
      setCenterTab("xdc");
      setImportXdcOpen(false);
      setImportXdcPath("");
      await handleValidateXdc(nextXdc, targetMode);
    } catch (err) {
      setImportXdcError(String(err));
    }
  };

  const handleFlashEsp32 = async () => {
    setActionError(null);
    setIsHlaRunning(false);
    isHlaRunningRef.current = false;
    handleClearHla();
    setFlashBusy(true);
    setBottomTab("tcl");
    setWorkspaceBanner("HARDWARE MANAGER - xc7z020clg400-1");
    if (mockMode) {
      setMockMode(false);
      appendLog("[TARGET] Disabled Mock HIL for physical hardware flashing");
    }
    try {
      const msg = await invoke<string>("build_and_flash_esp32", {
        hdlSource: hdlText,
        xdcSource: xdcText,
        fileExt,
        topModule,
        comPort: selectedPort,
        projectDir,
        espModel,
      });
      appendLog(`[FLASH] ${msg}`);
      if (espModel === "frdm_mcxa156" && selectedPort) {
        try {
          await invoke("connect_hil", {
            portName: selectedPort,
            mockMode: false,
            hdlSource: hdlText,
            fileExt,
            espModel,
          });
          setConnected(true);
          appendLog(`[FLASH VERIFIED] MCXA156 running (connected ${selectedPort})`);
        } catch (connErr) {
          appendLog(`[WARN] Auto-reconnect ${selectedPort} after flash: ${String(connErr)}`);
        }
      }
      const boardLabel =
        espModel === "frdm_mcxa156"
          ? "NXP FRDM-MCXA156"
          : espModel === "esp32-s2-devkitm-1"
            ? "ESP32-S2 DevKit"
            : "ESP32-S3 DevKit";
      setFlashSuccessInfo({
        topModule: topModule || "top",
        boardLabel,
        port: selectedPort || "MCU-Link",
        status:
          espModel === "frdm_mcxa156"
            ? "MCXA156 verified & running"
            : msg,
      });
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] flash: ${String(err)}`);
    } finally {
      setFlashBusy(false);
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
      setBottomTab("tcl");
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
      setIsHlaRunning(true);
      isHlaRunningRef.current = true;
      setHlaStopped(false);
      activeIlaConfigRef.current = config;
      setIlaProgress(0);
      ilaTriggerIdxRef.current = null;
      await invoke("arm_ila_trigger", { config });
      setIlaStatus("Armed");
      appendLog(
        `[ILA] Armed continuous trigger on ${config.trigger_signal} (depth ${config.sample_depth})`
      );
    } catch (err) {
      setIsHlaRunning(false);
      isHlaRunningRef.current = false;
      setActionError(String(err));
    }
  };

  const handleRunImmediateIla = async (config: IlaConfig) => {
    setActionError(null);
    setSimBusy(true);
    try {
      const isFrdmSerial = espModel === "frdm_mcxa156" && connected && !mockMode;
      if (isFrdmSerial) {
        setIsHlaRunning(true);
        isHlaRunningRef.current = true;
        setHlaStopped(false);
        activeIlaConfigRef.current = config;
        setIlaProgress(0);
        ilaTriggerIdxRef.current = null;
        await invoke<WaveformData>("run_immediate_ila_capture", {
          config,
          simConfig,
          hdlSource: hdlText,
          fileExt,
        });
        setIlaStatus("Armed");
        setCenterTab("waveform");
        appendLog(`[ILA] Immediate continuous capture started (depth ${config.sample_depth})`);
      } else {
        const wave = await invoke<WaveformData>("run_immediate_ila_capture", {
          config,
          simConfig,
          hdlSource: hdlText,
          fileExt,
        });
        setWaveform(wave);
        setWaveformSource("ila");
        waveformSourceRef.current = "ila";
        waveformEndRef.current = wave.end_time;
        setIlaStatus("Triggered");
        setCenterTab("waveform");
        appendLog(
          `[ILA] Immediate capture complete (${wave.signals.length} probes, depth ${config.sample_depth})`
        );
      }
    } catch (err) {
      setIsHlaRunning(false);
      isHlaRunningRef.current = false;
      setActionError(String(err));
      appendLog(`[ERROR] Immediate ILA capture: ${String(err)}`);
    } finally {
      setSimBusy(false);
    }
  };

  const handleStopIla = async () => {
    setIsHlaRunning(false);
    isHlaRunningRef.current = false;
    setIlaProgress(null);
    setHlaStopped(true);
    setIlaStatus("Idle");
    try {
      await invoke("stop_ila_capture");
      appendLog("[ILA] Continuous capture stopped.");
    } catch (err) {
      appendLog(`[WARN] stop_ila_capture: ${String(err)}`);
    }
  };

  const handleClearHla = () => {
    setWaveform(null);
    setWaveformSource(null);
    waveformSourceRef.current = null;
    waveformEndRef.current = 0;
    setHlaTriggerMarkers([]);
    setIlaTriggerIdx(null);
    ilaTriggerIdxRef.current = null;
    setIlaProgress(null);
    setHlaStopped(false);
    setIlaStatus("Idle");
    appendLog("[ILA] Cleared accumulated HLA samples.");
  };

  const handleSimulateForces = async (config: SimulationConfig) => {
    setActionError(null);
    setSimBusy(true);
    try {
      const wave = await invoke<WaveformData>("simulate_forced_stimulus", {
        config,
        hdlSource: hdlText,
        fileExt,
      });
      setWaveform((prev) => mergeWaveformsSequential(prev, wave));
      setWaveformSource("stimulus");
      setCenterTab("waveform");
      appendLog(
        `[STIMULUS] Advanced simulation +${config.duration}${config.timescale} (${config.forces.length} active force(s))`
      );
    } catch (err) {
      setActionError(String(err));
      appendLog(`[ERROR] Force stimulus: ${String(err)}`);
    } finally {
      setSimBusy(false);
    }
  };

  const handleResetWaveform = () => {
    setIsHlaRunning(false);
    isHlaRunningRef.current = false;
    setWaveform(null);
    setWaveformSource(null);
    waveformSourceRef.current = null;
    waveformEndRef.current = 0;
    setHlaTriggerMarkers([]);
    setIlaTriggerIdx(null);
    setHlaStopped(false);
    setIlaStatus("Idle");
    appendLog("[STIMULUS] Reset simulation waveform to t = 0.");
  };

  const handleForceVlaInputs = async (nextMask: number, clockControl: number = 0) => {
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
    setToolDiagnostics([]);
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
      const msg = String(err);
      setActionError(msg);
      const parsed = parseToolDiagnostics(msg, activeDesignFile);
      setToolDiagnostics(
        parsed.length > 0
          ? parsed
          : [
              {
                severity: "error",
                message: msg,
                file_path: activeDesignFile || null,
                line: null,
                code: "ELAB",
              },
            ]
      );
      setBottomTab("messages");
      appendLog(`[ERROR] elaborate_rtl: ${msg}`);
    } finally {
      setElaborateBusy(false);
    }
  };

  const handleSynthAndSta = async () => {
    setActionError(null);
    setToolDiagnostics([]);
    setSynthBusy(true);
    try {
      const report = await invoke<StaReport>("run_synthesis_and_sta", {
        hdlSource: hdlText,
        fileExt,
        topModule,
        xdcText,
      });
      setSta(report);
      setBottomTab("reports");
      appendLog(
        `synth_xilinx + STA: LUT=${report.utilization.total_luts}, FF=${report.utilization.ffs}, WNS=${report.wns_ns.toFixed(3)}ns`
      );
    } catch (err) {
      const msg = String(err);
      setActionError(msg);
      const parsed = parseToolDiagnostics(msg, activeDesignFile);
      setToolDiagnostics(
        parsed.length > 0
          ? parsed
          : [
              {
                severity: "error",
                message: msg,
                file_path: activeDesignFile || null,
                line: null,
                code: "SYNTH",
              },
            ]
      );
      setBottomTab("messages");
      appendLog(`[ERROR] synth_xilinx: ${msg}`);
    } finally {
      setSynthBusy(false);
    }
  };

  const allDiagnostics: DiagnosticItem[] = [
    ...drcToDiagnostics(drc, activeXdcFile),
    ...toolDiagnostics,
  ];

  const diagnosticsForFile = (filePath: string): DiagnosticItem[] => {
    const base = filePath.split(/[\\/]/).pop();
    return allDiagnostics.filter((d) => {
      if (!d.file_path) return false;
      const dBase = d.file_path.split(/[\\/]/).pop();
      return d.file_path === filePath || (base && dBase === base);
    });
  };

  const handleJumpToDiagnostic = (diag: DiagnosticItem) => {
    if (!diag.file_path || !diag.line) return;
    const targetBase = diag.file_path.split(/[\\/]/).pop();
    const matchIn = (list: string[]) =>
      list.find((f) => f === diag.file_path || f.split(/[\\/]/).pop() === targetBase);

    const dMatch = matchIn(designSources);
    const sMatch = matchIn(simSources);
    const xMatch = matchIn(constraints);

    if (dMatch) {
      setActiveDesignFile(dMatch);
      setCenterTab("hdl");
    } else if (sMatch) {
      setActiveSimFile(sMatch);
      setCenterTab("tb");
    } else if (xMatch) {
      setActiveXdcFile(xMatch);
      setCenterTab("xdc");
    }
    setJumpRequest({ line: diag.line, column: diag.column ?? 1, nonce: Date.now() });
  };

  const handleConnect = async () => {
    setActionError(null);
    try {
      await invoke("connect_hil", {
        portName: mockMode ? null : selectedPort,
        mockMode,
        hdlSource: hdlText,
        fileExt,
        espModel,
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
      case "new-project":
        setProjectModalTab("create");
        setProjectModalOpen(true);
        break;
      case "open-project":
        setProjectModalTab("open");
        setProjectModalOpen(true);
        break;
      case "add-source":
        setAddSourceOpen(true);
        break;
      case "summary":
        setCenterTab("summary");
        setWorkspaceBanner(`PROJECT MANAGER - ${projectName}`);
        break;
      case "hdl":
        setCenterTab("hdl");
        setWorkspaceBanner(`PROJECT MANAGER - ${projectName}`);
        break;
      case "tb":
        setCenterTab("tb");
        setWorkspaceBanner(`SIMULATION - ${topTb || "tb"}`);
        break;
      case "xdc":
        setCenterTab("xdc");
        setWorkspaceBanner(`PROJECT MANAGER - ${projectName}`);
        break;
      case "toolchain":
        setToolchainModalOpen(true);
        break;
      case "sim":
        setWorkspaceBanner(`SIMULATION - ${topTb || "Behavioral Sim"}`);
        handleRunSimulation();
        break;
      case "elaborate":
        setWorkspaceBanner(`RTL ANALYSIS - ${topModule || "Elaborated Design"}`);
        handleElaborate();
        break;
      case "synth":
        setWorkspaceBanner("SYNTHESIS - synth_1");
        handleSynthAndSta();
        break;
      case "utilization":
      case "timing":
        setWorkspaceBanner("SYNTHESIS - synth_1");
        setBottomTab("reports");
        break;
      case "board":
        setWorkspaceBanner("HARDWARE MANAGER - xc7z020clg400-1");
        handleOpenVirtualBoard();
        break;
      case "ila":
        setWorkspaceBanner("HARDWARE MANAGER - xc7z020clg400-1");
        setCenterTab("waveform");
        break;
      case "flash":
        handleFlashEsp32();
        break;
      case "real-fpga":
        setWorkspaceBanner("HARDWARE MANAGER - Real FPGA (JTAG)");
        setRealFpgaModalOpen(true);
        break;
      case "import-xdc":
        setImportXdcOpen(true);
        break;
      case "validate-xdc":
        handleValidateXdc();
        break;
    }
  };

  const handleChangeLayoutPreset = (preset: LayoutPreset) => {
    setLayoutPreset(preset);
    switch (preset) {
      case "default":
        setCenterTab("hdl");
        setBottomTab("tcl");
        setWorkspaceBanner(`PROJECT MANAGER - ${projectName}`);
        break;
      case "simulation":
        setCenterTab("waveform");
        setBottomTab("tcl");
        setWorkspaceBanner(`SIMULATION - ${topTb || "Behavioral Sim"}`);
        break;
      case "rtl_analysis":
        setCenterTab("schematic");
        setBottomTab("messages");
        setWorkspaceBanner(`RTL ANALYSIS - ${topModule || "Elaborated Design"}`);
        break;
      case "hardware_debug":
        setCenterTab("waveform");
        setBottomTab("messages");
        setWorkspaceBanner("HARDWARE MANAGER - xc7z020clg400-1");
        break;
    }
  };

  const handleTclCommand = (raw: string) => {
    const cmd = raw.trim().toLowerCase();
    appendLog(`> ${raw}`);
    switch (cmd) {
      case "help":
        appendLog(
          "Tcl commands: help | clear | run_sim | elaborate | synth | validate_xdc | open_board"
        );
        break;
      case "clear":
        setLogs([]);
        break;
      case "run_sim":
        handleRunSimulation();
        break;
      case "elaborate":
        handleElaborate();
        break;
      case "synth":
        handleSynthAndSta();
        break;
      case "validate_xdc":
        handleValidateXdc();
        break;
      case "open_board":
        handleOpenVirtualBoard();
        break;
      default:
        appendLog(`[WARN] Unknown Tcl command: '${raw}'. Type 'help'.`);
        break;
    }
  };

  const quickCommands: QuickAccessItem[] = [
    {
      id: "new",
      label: "Create Project",
      category: "Project",
      run: () => handleFlowAction("new-project"),
    },
    {
      id: "open",
      label: "Open Project",
      category: "Project",
      run: () => handleFlowAction("open-project"),
    },
    {
      id: "add",
      label: "Add Sources",
      category: "Project",
      run: () => handleFlowAction("add-source"),
    },
    {
      id: "sim",
      label: "Run Behavioral Simulation",
      category: "Simulation",
      run: () => handleFlowAction("sim"),
    },
    {
      id: "elab",
      label: "Open Elaborated Design",
      category: "RTL",
      run: () => handleFlowAction("elaborate"),
    },
    {
      id: "synth",
      label: "Run Synthesis",
      category: "Synthesis",
      run: () => handleFlowAction("synth"),
    },
    {
      id: "flash",
      label:
        espModel === "frdm_mcxa156"
          ? "Program NXP FRDM-MCXA156"
          : espModel === "esp32-s2-devkitm-1"
            ? "Program ESP32-S2"
            : "Program ESP32-S3",
      category: "Hardware",
      run: () => handleFlowAction("flash"),
    },
    {
      id: "jtag",
      label: "Connect Real FPGA",
      category: "Hardware",
      run: () => handleFlowAction("real-fpga"),
    },
    {
      id: "board",
      label: "Open Virtual Board",
      category: "Hardware",
      run: () => handleFlowAction("board"),
    },
    {
      id: "ila",
      label: "Open ILA / VLA",
      category: "Debug",
      run: () => handleFlowAction("ila"),
    },
    {
      id: "settings",
      label: "Toolchain Settings",
      category: "Settings",
      run: () => handleFlowAction("toolchain"),
    },
  ];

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

  const handleRefreshPio = async () => {
    setPioBusy(true);
    setPioError(null);
    try {
      const st = await invoke<PioStatus>("check_pio_toolchain");
      setPioStatus(st);
    } catch (err) {
      setPioError(String(err));
    } finally {
      setPioBusy(false);
    }
  };

  const handleInstallPio = async () => {
    setPioBusy(true);
    setPioError(null);
    setBottomTab("tcl");
    try {
      const st = await invoke<PioStatus>("install_pio_toolchain");
      setPioStatus(st);
      if (st.installed) {
        appendLog(`[PIO] PlatformIO ready at ${st.path}`);
      }
    } catch (err) {
      setPioError(String(err));
      appendLog(`[ERROR] PlatformIO install: ${String(err)}`);
    } finally {
      setPioBusy(false);
    }
  };

  const handleInstallPythonAndPio = async (
    pythonVersion: string,
    cleanReinstall = false
  ) => {
    setPioBusy(true);
    setPioError(null);
    setBottomTab("tcl");
    try {
      const st = await invoke<PioStatus>("install_python_and_pio", {
        pythonVersion,
        cleanReinstall,
      });
      setPioStatus(st);
      if (st.installed) {
        appendLog(
          `[PYTHON+PIO] Python ${pythonVersion} & PlatformIO ready at ${st.path}`
        );
      }
    } catch (err) {
      setPioError(String(err));
      appendLog(`[ERROR] Python + PIO install: ${String(err)}`);
    } finally {
      setPioBusy(false);
    }
  };

  const handleRefreshGhdl = async () => {
    setGhdlBusy(true);
    setGhdlError(null);
    try {
      const path = await invoke<string | null>("check_ghdl_toolchain");
      setGhdlPath(path);
    } catch (err) {
      setGhdlError(String(err));
    } finally {
      setGhdlBusy(false);
    }
  };

  const handleInstallGhdl = async (url: string) => {
    setGhdlBusy(true);
    setGhdlError(null);
    setBottomTab("tcl");
    try {
      const path = await invoke<string>("install_ghdl_from_url", { url });
      setGhdlPath(path);
      appendLog(`[GHDL] Installed GHDL for VHDL support at ${path}`);
    } catch (err) {
      setGhdlError(String(err));
      appendLog(`[ERROR] GHDL install: ${String(err)}`);
    } finally {
      setGhdlBusy(false);
    }
  };

  const handleRefreshArm = async () => {
    setArmBusy(true);
    setArmError(null);
    try {
      const st = await invoke<ArmToolchainStatus>("check_arm_toolchain");
      setArmStatus(st);
    } catch (err) {
      setArmError(String(err));
    } finally {
      setArmBusy(false);
    }
  };

  const handleSetArmPath = async (path: string) => {
    setArmBusy(true);
    setArmError(null);
    try {
      const st = await invoke<ArmToolchainStatus>("set_arm_toolchain_path", {
        path: path.trim() || null,
      });
      setArmStatus(st);
      if (st.arm_gcc_path) {
        appendLog(`[ARM] Using arm-none-eabi-g++ at ${st.arm_gcc_path}`);
      }
    } catch (err) {
      setArmError(String(err));
    } finally {
      setArmBusy(false);
    }
  };

  const handleInstallArm = async (source?: string) => {
    setArmBusy(true);
    setArmError(null);
    setBottomTab("tcl");
    try {
      const st = await invoke<ArmToolchainStatus>("install_arm_toolchain", {
        source: source?.trim() || null,
      });
      setArmStatus(st);
      appendLog(
        `[ARM] arm-none-eabi-g++: ${st.arm_gcc_path ?? "missing"} | pyOCD: ${st.pyocd_path ?? "missing"}`
      );
    } catch (err) {
      setArmError(String(err));
      appendLog(`[ERROR] ARM toolchain install: ${String(err)}`);
    } finally {
      setArmBusy(false);
    }
  };

  const handleInstallPyocd = async () => {
    setArmBusy(true);
    setArmError(null);
    setBottomTab("tcl");
    try {
      const st = await invoke<ArmToolchainStatus>("install_pyocd");
      setArmStatus(st);
      appendLog(`[pyOCD] Ready: ${st.pyocd_path ?? "not found"} (mcxa156 pack: ${st.mcxa156_pack_installed ? "yes" : "no"})`);
    } catch (err) {
      setArmError(String(err));
      appendLog(`[ERROR] pyOCD install: ${String(err)}`);
    } finally {
      setArmBusy(false);
    }
  };

  const handleDeleteYosys = async () => {
    setToolchainBusy(true);
    setToolchainError(null);
    try {
      const next = await invoke<ToolchainStatus>("delete_yosys_toolchain");
      setToolchainStatus(next);
      appendLog("[TOOLCHAIN] Deleted managed OSS CAD Suite / Yosys");
    } catch (err) {
      setToolchainError(String(err));
    } finally {
      setToolchainBusy(false);
    }
  };

  const handleDeleteGhdl = async () => {
    setGhdlBusy(true);
    setGhdlError(null);
    try {
      const next = await invoke<string | null>("delete_ghdl_toolchain");
      setGhdlPath(next);
      appendLog("[GHDL] Deleted managed GHDL toolchain");
    } catch (err) {
      setGhdlError(String(err));
    } finally {
      setGhdlBusy(false);
    }
  };

  const handleDeleteArm = async () => {
    setArmBusy(true);
    setArmError(null);
    try {
      const next = await invoke<ArmToolchainStatus>("delete_arm_toolchain");
      setArmStatus(next);
      appendLog("[ARM] Deleted managed ARM GNU Toolchain");
    } catch (err) {
      setArmError(String(err));
    } finally {
      setArmBusy(false);
    }
  };

  const handleDeletePyocd = async () => {
    setArmBusy(true);
    setArmError(null);
    try {
      const next = await invoke<ArmToolchainStatus>("delete_pyocd");
      setArmStatus(next);
      appendLog("[pyOCD] Uninstalled pyOCD");
    } catch (err) {
      setArmError(String(err));
    } finally {
      setArmBusy(false);
    }
  };

  const handleDeletePio = async () => {
    setPioBusy(true);
    setPioError(null);
    try {
      const next = await invoke<PioStatus>("delete_pio_toolchain");
      setPioStatus(next);
      appendLog("[PIO] Deleted isolated PlatformIO toolchain");
    } catch (err) {
      setPioError(String(err));
    } finally {
      setPioBusy(false);
    }
  };

  return (
    <>
      {showStartPage ? (
        <StartPage
          toolchainStatus={toolchainStatus}
          recentProjects={recentProjects}
          onCreateProject={() => {
            setProjectError(null);
            setProjectModalTab("create");
            setProjectModalOpen(true);
          }}
          onOpenProject={() => {
            setProjectError(null);
            setProjectModalTab("open");
            setProjectModalOpen(true);
          }}
          onOpenRecent={(dir) => {
            setProjectError(null);
            handleOpenProject(dir);
          }}
          onOpenExample={handleOpenExample}
          onOpenToolchain={() => setToolchainModalOpen(true)}
          onOpenVirtualBoard={handleOpenVirtualBoard}
          onOpenRealFpga={() => setRealFpgaModalOpen(true)}
        />
      ) : (
        <div
          onContextMenu={(e) => {
            if (
              e.defaultPrevented ||
              (e.target instanceof Element && e.target.closest("[data-waveform-viewer]"))
            ) {
              return;
            }
            e.preventDefault();
            setWorkspaceCtxMenu({ x: e.clientX, y: e.clientY });
          }}
          className="flex h-screen flex-col overflow-hidden bg-[#F0F0F0] text-[#1E1E1E]"
        >
          <TopStatusBar
            projectName={projectName}
            targetMode={targetMode}
            onChangeTargetMode={handleChangeTargetMode}
            layoutPreset={layoutPreset}
            onChangeLayoutPreset={handleChangeLayoutPreset}
            onResetLayout={() => {
              resetAllPersistedLayouts();
              handleChangeLayoutPreset("default");
              appendLog("[LAYOUT] Reset all workspace pane sizes to defaults.");
            }}
            quickCommands={quickCommands}
            toolchainStatus={toolchainStatus}
            onOpenToolchainModal={() => setToolchainModalOpen(true)}
            serialPorts={serialPorts}
            selectedPort={selectedPort}
            onSelectPort={handleSelectPort}
            onRefreshPorts={refreshPorts}
            espModel={espModel}
            onChangeEspModel={setEspModel}
            esp32Detected={esp32Detected}
            mockMode={mockMode}
            onToggleMockMode={setMockMode}
            connected={connected}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onFlashEsp32={handleFlashEsp32}
            flashBusy={flashBusy}
            onOpenVirtualBoard={handleOpenVirtualBoard}
            onNewProject={() => {
              setProjectError(null);
              setProjectModalTab("create");
              setProjectModalOpen(true);
            }}
            onOpenProject={() => {
              setProjectError(null);
              setProjectModalTab("open");
              setProjectModalOpen(true);
            }}
            onCloseProject={handleCloseProject}
            telemetry={telemetry}
            fps={fps}
          />

          {/* Vivado Workspace Banner */}
          <div className="flex h-6 shrink-0 items-center justify-between border-b border-[#B3C8E8] bg-[#D6E4FA] px-3 text-[11px] font-semibold tracking-wide text-[#0B3D91] select-none">
            <span>{workspaceBanner}</span>
            <span className="font-mono text-[10px] font-normal text-[#1E4B8F]">
              {targetMode === "real_fpga"
                ? "Real FPGA (JTAG)"
                : targetMode === "virtual_board"
                  ? "Virtual Board Only"
                  : espModel === "frdm_mcxa156"
                    ? "NXP FRDM-MCXA156 HIL"
                    : espModel === "esp32-s2-devkitm-1"
                      ? "ESP32-S2 HIL"
                      : "ESP32-S3 HIL"}{" "}
              · xc7z020clg400-1
            </span>
          </div>

      {actionError && (
        <div className="border-b border-[#C42B1C]/40 bg-[#FDECEA] px-3 py-1 font-mono text-[11px] text-[#C42B1C]">
          {actionError}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <FlowNavigator
          width={flowWidth}
          activeAction={activeFlow}
          simBusy={simBusy}
          elaborateBusy={elaborateBusy}
          synthBusy={synthBusy}
          flashBusy={flashBusy}
          esp32Detected={esp32Detected}
          selectedPort={selectedPort}
          espModel={espModel}
          onAction={handleFlowAction}
        />

        <ResizeSplitter
          orientation="col"
          onDelta={(d) => setFlowWidth((w) => w + d)}
          title="Resize Flow Navigator"
        />

        <SourcesTree
          width={sourcesWidth}
          projectDir={projectDir}
          designSources={designSources}
          simSources={simSources}
          constraints={constraints}
          topModule={topModule}
          topTb={topTb}
          activeFilePath={activeEditorPath}
          onSelectFile={(relPath, category) => {
            if (category === "design") {
              setActiveDesignFile(relPath);
              setCenterTab("hdl");
              setActiveFlow("hdl");
            } else if (category === "sim") {
              setActiveSimFile(relPath);
              setCenterTab("tb");
              setActiveFlow("tb");
            } else {
              setActiveXdcFile(relPath);
              setCenterTab("xdc");
              setActiveFlow("xdc");
            }
          }}
          onSetTop={handleSetTop}
          onOpenAddSource={() => setAddSourceOpen(true)}
          onRunSim={() => handleFlowAction("sim")}
          onElaborate={() => handleFlowAction("elaborate")}
          onValidateXdc={() => handleFlowAction("validate-xdc")}
        />

        <ResizeSplitter
          orientation="col"
          onDelta={(d) => setSourcesWidth((w) => w + d)}
          title="Resize Sources Panel"
        />

        {/* Center + Bottom Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {/* Center Tab Strip + Quick Actions */}
          <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[#C8CDD2] bg-[#E6E8EB] px-2 py-0.5 select-none">
            <div
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden whitespace-nowrap"
              onWheel={(e) => {
                if (e.deltaY !== 0 && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
            >
              {[
                {
                  id: "hdl" as const,
                  label: activeDesignFile
                    ? `${baseNameOf(activeDesignFile)}${dirtyFiles[activeDesignFile] ? " *" : ""}`
                    : "Design Source",
                },
                {
                  id: "tb" as const,
                  label: activeSimFile
                    ? `${baseNameOf(activeSimFile)}${dirtyFiles[activeSimFile] ? " *" : ""}`
                    : "Testbench",
                },
                {
                  id: "xdc" as const,
                  label: activeXdcFile
                    ? `${baseNameOf(activeXdcFile)}${dirtyFiles[activeXdcFile] ? " *" : ""}`
                    : "Constraints (.xdc)",
                },
                { id: "schematic" as const, label: "RTL Schematic" },
                { id: "waveform" as const, label: "Waveform / ILA" },
                { id: "summary" as const, label: "Project Summary" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCenterTab(t.id)}
                  className={`shrink-0 whitespace-nowrap rounded-t px-2.5 py-1 text-[11px] font-medium ${
                    centerTab === t.id
                      ? "border border-b-0 border-[#C8CDD2] bg-white text-[#1E1E1E]"
                      : "text-[#5A626A] hover:text-[#1E1E1E]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {projectDir &&
                (centerTab === "hdl" ||
                  centerTab === "tb" ||
                  centerTab === "xdc") && (
                  <button
                    type="button"
                    onClick={handleSaveCurrentFile}
                    title="Save file (Ctrl+S)"
                    className="flex items-center gap-1 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E1E1E] hover:bg-[#F0F0F0]"
                  >
                    <Save className="h-3 w-3 text-[#0066B8]" />
                    Save
                  </button>
                )}
              <input
                type="text"
                value={topModule}
                onChange={(e) => setTopModule(e.target.value)}
                title="Top module"
                className="w-24 rounded border border-[#C8CDD2] bg-white px-2 py-0.5 font-mono text-[11px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleValidateXdc()}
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
            {centerTab === "hdl" &&
              (activeDesignFile ? (
                <CodeEditor
                  filePath={activeDesignFile}
                  value={hdlText}
                  onChange={(next) => updateActiveFileContent(activeDesignFile, next)}
                  diagnostics={diagnosticsForFile(activeDesignFile)}
                  jumpRequest={jumpRequest}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#F8F9FA] text-center">
                  <p className="text-xs text-[#5A626A]">
                    No Design Sources in this project yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAddSourceOpen(true)}
                    className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#005599]"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                    Add Sources (+)
                  </button>
                </div>
              ))}

            {centerTab === "tb" &&
              (activeSimFile ? (
                <CodeEditor
                  filePath={activeSimFile}
                  value={tbText}
                  onChange={(next) => updateActiveFileContent(activeSimFile, next)}
                  diagnostics={diagnosticsForFile(activeSimFile)}
                  jumpRequest={jumpRequest}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#F8F9FA] text-center">
                  <p className="text-xs text-[#5A626A]">
                    No Simulation Sources in this project yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAddSourceOpen(true)}
                    className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#005599]"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                    Add Sources (+)
                  </button>
                </div>
              ))}

            {centerTab === "xdc" &&
              (activeXdcFile ? (
                <CodeEditor
                  filePath={activeXdcFile}
                  value={xdcText}
                  onChange={(next) => updateActiveFileContent(activeXdcFile, next)}
                  diagnostics={diagnosticsForFile(activeXdcFile)}
                  jumpRequest={jumpRequest}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#F8F9FA] text-center">
                  <p className="text-xs text-[#5A626A]">
                    No Constraint files in this project yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAddSourceOpen(true)}
                    className="flex items-center gap-1.5 rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#005599]"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                    Add Sources (+)
                  </button>
                </div>
              ))}

            {centerTab === "schematic" && (
              <RtlSchematicView
                graph={rtlGraph}
                busy={elaborateBusy}
                onRefresh={handleElaborate}
                netActivity={schematicNetActivity}
              />
            )}

            {centerTab === "waveform" && (
              <WaveformIlaView
                waveform={waveform}
                waveformSource={waveformSource}
                ilaStatus={ilaStatus}
                ilaProgress={ilaProgress}
                ilaTriggerIdx={ilaTriggerIdx}
                isHlaRunning={isHlaRunning}
                hlaStopped={hlaStopped}
                hlaTriggerMarkers={hlaTriggerMarkers}
                onStopIla={handleStopIla}
                onClearHla={handleClearHla}
                connected={connected}
                esp32Detected={esp32Detected}
                drcBindings={drc?.bindings}
                telemetry={telemetry}
                virtualInputsMask={virtualInputsMask}
                targetMode={targetMode}
                espModel={espModel}
                simConfig={simConfig}
                availableProbes={(() => {
                  const codeProbes = extractHdlProbes(hdlText, activeDesignFile);
                  const map = new Map(codeProbes.map((p) => [p.name, p]));
                  for (const p of rtlGraph?.ports ?? []) {
                    if (!map.has(p.name)) {
                      map.set(p.name, {
                        name: p.name,
                        width: p.width,
                        direction: p.direction === "Input" ? "IN" : "OUT",
                      });
                    }
                  }
                  return Array.from(map.values());
                })()}
                onChangeSimConfig={setSimConfig}
                onArmIla={handleArmIla}
                onRunImmediateIla={handleRunImmediateIla}
                onSimulateForces={handleSimulateForces}
                onResetWaveform={handleResetWaveform}
                onForceVlaInputs={handleForceVlaInputs}
                onRunSim={handleRunSimulation}
                simBusy={simBusy}
                staReport={sta}
                projectDir={projectDir}
                onLog={appendLog}
              />
            )}

            {centerTab === "summary" && (
              <ProjectSummary
                projectName={projectName}
                projectDir={projectDir}
                targetMode={targetMode}
                topModule={topModule}
                topTb={topTb}
                toolchainStatus={toolchainStatus}
                sta={sta}
                drc={drc}
                onRunSynth={() => handleFlowAction("synth")}
                onOpenTiming={() => handleFlowAction("timing")}
                onValidateXdc={() => handleFlowAction("validate-xdc")}
              />
            )}
          </div>

          <ResizeSplitter
            orientation="row"
            onDelta={(d) => setDrawerHeight((h) => h - d)}
            title="Resize Bottom Engineering Drawer"
          />

          <EngineeringDrawer
            activeTab={bottomTab}
            onTabChange={setBottomTab}
            drc={drc}
            diagnostics={allDiagnostics}
            onJumpToDiagnostic={handleJumpToDiagnostic}
            sta={sta}
            logs={logs}
            targetMode={targetMode}
            height={drawerHeight}
            onTclCommand={handleTclCommand}
            showAsmTerminal={
              (/\bimem_we\b/.test(hdlText) && /\bimem_wdata\b/.test(hdlText)) ||
              Object.values(filesMap).some((txt) => /\bimem_we\b/.test(txt) && /\bimem_wdata\b/.test(txt))
            }
            asmArchDefault={
              /imem_wdata\s*\[?\s*15\s*:\s*0\s*\]?|15:0.*imem_wdata/.test(hdlText)
                ? "rv16i_lite"
                : "rv32i"
            }
            connected={connected}
            onLog={appendLog}
          />
        </div>
      </div>
    </div>
      )}

      <RealFpgaModal
        open={realFpgaModalOpen}
        detectResult={fpgaDetectResult}
        detectBusy={fpgaDetectBusy}
        programBusy={fpgaProgramBusy}
        error={fpgaError}
        onClose={() => setRealFpgaModalOpen(false)}
        onDetect={handleDetectRealFpgas}
        onProgram={handleProgramRealFpga}
      />

      {importXdcOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-md rounded border border-[#C8CDD2] bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2">
              <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
                Import Custom XDC Constraint File
              </h2>
              <button
                type="button"
                onClick={() => setImportXdcOpen(false)}
                className="rounded px-1.5 py-0.5 text-xs text-[#5A626A] hover:bg-[#D0D7DE]"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#1E1E1E]">
                  Path to `.xdc` file
                </label>
                <input
                  type="text"
                  value={importXdcPath}
                  onChange={(e) => setImportXdcPath(e.target.value)}
                  placeholder="D:\Boards\Basys3_Master.xdc"
                  className="w-full rounded border border-[#C8CDD2] px-2.5 py-1.5 font-mono text-[11px] focus:border-[#0066B8] focus:outline-none"
                />
              </div>
              {importXdcError && (
                <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2 font-mono text-[11px] text-[#C42B1C]">
                  {importXdcError}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportXdcOpen(false)}
                  className="rounded border border-[#C8CDD2] bg-[#F0F0F0] px-3 py-1 text-[12px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!importXdcPath.trim()}
                  onClick={handleImportCustomXdc}
                  className="rounded border border-[#0066B8] bg-[#0066B8] px-3 py-1 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
                >
                  Import &amp; Validate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ToolchainModal
        open={toolchainModalOpen}
        status={toolchainStatus}
        progress={toolchainProgress}
        busy={toolchainBusy}
        error={toolchainError}
        pioStatus={pioStatus}
        pioBusy={pioBusy}
        pioError={pioError}
        ghdlPath={ghdlPath}
        ghdlBusy={ghdlBusy}
        ghdlError={ghdlError}
        armStatus={armStatus}
        armBusy={armBusy}
        armError={armError}
        onClose={() => setToolchainModalOpen(false)}
        onInstallUrl={handleInstallUrl}
        onImportOffline={handleImportOffline}
        onRefreshPio={handleRefreshPio}
        onInstallPio={handleInstallPio}
        onInstallPythonAndPio={handleInstallPythonAndPio}
        onRefreshGhdl={handleRefreshGhdl}
        onInstallGhdl={handleInstallGhdl}
        onRefreshArm={handleRefreshArm}
        onSetArmPath={handleSetArmPath}
        onInstallArm={handleInstallArm}
        onInstallPyocd={handleInstallPyocd}
        onDeleteYosys={handleDeleteYosys}
        onDeleteGhdl={handleDeleteGhdl}
        onDeleteArm={handleDeleteArm}
        onDeletePyocd={handleDeletePyocd}
        onDeletePio={handleDeletePio}
      />

      <ProjectModal
        open={projectModalOpen}
        initialTab={projectModalTab}
        recentProjects={recentProjects}
        busy={projectBusy}
        error={projectError}
        onClose={() => setProjectModalOpen(false)}
        onCreateProject={handleCreateProject}
        onOpenProject={handleOpenProject}
      />

      <AddSourceModal
        open={addSourceOpen}
        busy={addSourceBusy}
        error={addSourceError}
        defaultEspModel={espModel}
        defaultTargetMode={targetMode}
        onClose={() => setAddSourceOpen(false)}
        onCreateFile={handleAddSourceFile}
      />

      {flashSuccessInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") setFlashSuccessInfo(null);
          }}
        >
          <div className="w-full max-w-sm rounded border border-[#C8CDD2] bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6F4EA] px-4 py-2.5">
              <span className="text-[13px] font-semibold text-[#1A7F37]">
                Flashed Successfully
              </span>
            </div>
            <div className="space-y-2 p-4 text-[12px] text-[#1E1E1E]">
              <div className="flex justify-between border-b border-[#F0F0F0] pb-1">
                <span className="text-[#5A626A]">Top Module</span>
                <span className="font-mono font-semibold">{flashSuccessInfo.topModule}</span>
              </div>
              <div className="flex justify-between border-b border-[#F0F0F0] pb-1">
                <span className="text-[#5A626A]">Target Board</span>
                <span className="font-medium">{flashSuccessInfo.boardLabel}</span>
              </div>
              <div className="flex justify-between border-b border-[#F0F0F0] pb-1">
                <span className="text-[#5A626A]">Port</span>
                <span className="font-mono">{flashSuccessInfo.port}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A626A]">Status</span>
                <span className="font-mono text-[11px] text-[#1A7F37]">
                  {flashSuccessInfo.status}
                </span>
              </div>
            </div>
            <div className="flex justify-end border-t border-[#C8CDD2] bg-[#F5F6F7] px-4 py-2">
              <button
                type="button"
                autoFocus
                onClick={() => setFlashSuccessInfo(null)}
                className="rounded border border-[#0066B8] bg-[#0066B8] px-4 py-1 text-[12px] font-medium text-white hover:bg-[#005599]"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {workspaceCtxMenu && (
        <VivadoContextMenu
          x={workspaceCtxMenu.x}
          y={workspaceCtxMenu.y}
          title={projectName}
          onClose={() => setWorkspaceCtxMenu(null)}
          items={[
            {
              id: "ctx-add",
              label: "Add Sources...",
              onClick: () => setAddSourceOpen(true),
            },
            {
              id: "ctx-save",
              label: "Save Current File",
              shortcut: "Ctrl+S",
              disabled: !projectDir,
              onClick: handleSaveCurrentFile,
            },
            {
              id: "ctx-sim",
              label: "Run Behavioral Simulation",
              dividerBefore: true,
              onClick: () => handleFlowAction("sim"),
            },
            {
              id: "ctx-elab",
              label: "Open Elaborated Design",
              onClick: () => handleFlowAction("elaborate"),
            },
            {
              id: "ctx-synth",
              label: "Run Synthesis",
              onClick: () => handleFlowAction("synth"),
            },
            {
              id: "ctx-xdc",
              label: "Validate XDC / DRC",
              onClick: () => handleFlowAction("validate-xdc"),
            },
            {
              id: "ctx-board",
              label: "Open Virtual Z7-20 Board",
              dividerBefore: true,
              onClick: () => handleFlowAction("board"),
            },
            {
              id: "ctx-jtag",
              label: "Connect Real FPGA (JTAG)",
              onClick: () => handleFlowAction("real-fpga"),
            },
            {
              id: "ctx-close",
              label: "Close Project",
              dividerBefore: true,
              danger: true,
              onClick: handleCloseProject,
            },
          ]}
        />
      )}
    </>
  );
}

export default App;
