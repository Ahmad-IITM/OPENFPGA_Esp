import type {
  DrcReport,
  StaReport,
  TargetMode,
  ToolchainStatus,
} from "../types";

interface ProjectSummaryProps {
  projectName: string;
  projectDir: string | null;
  targetMode: TargetMode;
  topModule: string;
  topTb: string;
  toolchainStatus: ToolchainStatus;
  sta: StaReport | null;
  drc: DrcReport | null;
  onRunSynth: () => void;
  onOpenTiming: () => void;
  onValidateXdc: () => void;
}

export function ProjectSummary({
  projectName,
  projectDir,
  targetMode,
  topModule,
  topTb,
  toolchainStatus,
  sta,
  drc,
  onRunSynth,
  onOpenTiming,
  onValidateXdc,
}: ProjectSummaryProps) {
  return (
    <div className="h-full overflow-auto bg-[#F8F9FA] p-4">
      <div className="grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
        {/* 1. Settings */}
        <section className="rounded border border-[#C8CDD2] bg-white">
          <div className="border-b border-[#C8CDD2] bg-[#E6E8EB] px-3 py-1.5 text-[12px] font-semibold text-[#1E1E1E]">
            Settings
          </div>
          <dl className="space-y-1.5 p-3 font-mono text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Project Name:</dt>
              <dd className="font-semibold text-[#1E1E1E]">{projectName}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Location:</dt>
              <dd className="truncate">{projectDir ?? "In-Memory Workspace"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Target Mode:</dt>
              <dd>
                {targetMode === "real_fpga"
                  ? "Real FPGA (JTAG)"
                  : "ESP32-S3 HIL"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Target Part:</dt>
              <dd>xc7z020clg400-1</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Top Module:</dt>
              <dd>{topModule || "(none)"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Top Testbench:</dt>
              <dd>{topTb || "(none)"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5A626A]">Toolchain:</dt>
              <dd>
                {toolchainStatus === "NotInstalled"
                  ? "Not Installed"
                  : "OSS CAD Suite (Yosys)"}
              </dd>
            </div>
          </dl>
        </section>

        {/* 2. Synthesis */}
        <section className="flex flex-col justify-between rounded border border-[#C8CDD2] bg-white">
          <div>
            <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-3 py-1.5">
              <span className="text-[12px] font-semibold text-[#1E1E1E]">
                Synthesis
              </span>
              <button
                type="button"
                onClick={onRunSynth}
                className="text-[11px] font-medium text-[#0066B8] hover:underline"
              >
                Run Synthesis
              </button>
            </div>
            <div className="p-3 font-mono text-[11px]">
              {sta ? (
                <dl className="space-y-1.5">
                  <div className="flex justify-between">
                    <dt className="text-[#5A626A]">Run Status:</dt>
                    <dd className="font-semibold text-[#1A7F37]">
                      synth_1 Complete
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#5A626A]">Slice LUTs:</dt>
                    <dd>
                      {sta.utilization.total_luts} (
                      {sta.utilization.lut_pct.toFixed(2)}%)
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#5A626A]">Slice Registers (FF):</dt>
                    <dd>
                      {sta.utilization.ffs} ({sta.utilization.ff_pct.toFixed(2)}
                      %)
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#5A626A]">BRAM36 / DSP48:</dt>
                    <dd>
                      {sta.utilization.bram36_equiv} / {sta.utilization.dsp48e1}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-[#5A626A]">
                  Synthesis has not been run yet.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 3. Timing */}
        <section className="rounded border border-[#C8CDD2] bg-white">
          <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-3 py-1.5">
            <span className="text-[12px] font-semibold text-[#1E1E1E]">
              Timing
            </span>
            <button
              type="button"
              onClick={onOpenTiming}
              className="text-[11px] font-medium text-[#0066B8] hover:underline"
            >
              Report Timing
            </button>
          </div>
          <div className="p-3 font-mono text-[11px]">
            {sta ? (
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-[#5A626A]">Worst Negative Slack (WNS):</dt>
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
                  <dt className="text-[#5A626A]">Total Negative Slack (TNS):</dt>
                  <dd
                    className={
                      sta.tns_ns >= 0
                        ? "font-semibold text-[#1A7F37]"
                        : "font-semibold text-[#C42B1C]"
                    }
                  >
                    {sta.tns_ns.toFixed(3)} ns
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5A626A]">Target / Est. Fmax:</dt>
                  <dd>
                    {sta.target_fmax_mhz.toFixed(1)} /{" "}
                    {sta.achieved_fmax_mhz.toFixed(1)} MHz
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[#5A626A]">
                No timing summary available. Run Synthesis first.
              </p>
            )}
          </div>
        </section>

        {/* 4. DRC & Pin Map */}
        <section className="rounded border border-[#C8CDD2] bg-white">
          <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-3 py-1.5">
            <span className="text-[12px] font-semibold text-[#1E1E1E]">
              DRC &amp; Pin Map
            </span>
            <button
              type="button"
              onClick={onValidateXdc}
              className="text-[11px] font-medium text-[#0066B8] hover:underline"
            >
              Validate XDC
            </button>
          </div>
          <div className="p-3 font-mono text-[11px]">
            {drc ? (
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-[#5A626A]">Bound Pins:</dt>
                  <dd>{drc.bindings.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5A626A]">Clocks:</dt>
                  <dd>{drc.clocks.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5A626A]">DRC Status:</dt>
                  <dd
                    className={
                      drc.errors.length === 0
                        ? "font-semibold text-[#1A7F37]"
                        : "font-semibold text-[#C42B1C]"
                    }
                  >
                    {drc.errors.length === 0
                      ? "Clean"
                      : `${drc.errors.length} Error(s)`}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[#5A626A]">
                No XDC validated yet.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
