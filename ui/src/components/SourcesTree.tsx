import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FileText,
  FlaskConical,
  Plus,
  Search,
  Star,
} from "lucide-react";
import { VivadoContextMenu, type ContextMenuItem } from "./VivadoContextMenu";
import { ResizeSplitter, usePersistedSize } from "./ResizeSplitter";

interface SourcesTreeProps {
  width?: number;
  projectDir: string | null;
  designSources: string[];
  simSources: string[];
  constraints: string[];
  topModule: string;
  topTb: string;
  activeFilePath: string;
  onSelectFile: (relPath: string, category: "design" | "sim" | "xdc") => void;
  onSetTop: (moduleName: string, isSim: boolean) => void;
  onOpenAddSource: () => void;
  onRunSim: () => void;
  onElaborate: () => void;
  onValidateXdc: () => void;
}

function baseName(relPath: string): string {
  const parts = relPath.split("/");
  return parts[parts.length - 1] || relPath;
}

function stemName(relPath: string): string {
  const file = baseName(relPath);
  const dot = file.lastIndexOf(".");
  return dot > 0 ? file.slice(0, dot) : file;
}

function fileTypeLabel(relPath: string): string {
  const lower = relPath.toLowerCase();
  if (lower.endsWith(".sv")) return "SystemVerilog";
  if (lower.endsWith(".v")) return "Verilog";
  if (lower.endsWith(".vhd") || lower.endsWith(".vhdl")) return "VHDL";
  if (lower.endsWith(".xdc")) return "XDC Constraints";
  return "Source";
}

export function SourcesTree({
  width = 240,
  projectDir,
  designSources,
  simSources,
  constraints,
  topModule,
  topTb,
  activeFilePath,
  onSelectFile,
  onSetTop,
  onOpenAddSource,
  onRunSim,
  onElaborate,
  onValidateXdc,
}: SourcesTreeProps) {
  const [designOpen, setDesignOpen] = useState(true);
  const [constrOpen, setConstrOpen] = useState(true);
  const [simOpen, setSimOpen] = useState(true);
  const [propsHeight, setPropsHeight] = usePersistedSize("sources_props_h", 140, 80, 320);
  const [filterText, setFilterText] = useState("");
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    relPath: string;
    category: "design" | "sim" | "xdc";
  } | null>(null);

  const filterMatch = (rel: string) => {
    const q = filterText.trim().toLowerCase();
    return !q || rel.toLowerCase().includes(q);
  };

  const filteredDesign = designSources.filter(filterMatch);
  const filteredConstraints = constraints.filter(filterMatch);
  const filteredSim = simSources.filter(filterMatch);

  const selectedCategory: "design" | "sim" | "xdc" | null = designSources.includes(
    activeFilePath
  )
    ? "design"
    : simSources.includes(activeFilePath)
      ? "sim"
      : constraints.includes(activeFilePath)
        ? "xdc"
        : null;

  const selectedStem = activeFilePath ? stemName(activeFilePath) : "";
  const isSelectedTop =
    (selectedCategory === "design" && selectedStem === topModule) ||
    (selectedCategory === "sim" && selectedStem === topTb);

  const fullLocation = activeFilePath
    ? projectDir
      ? `${projectDir}\\${activeFilePath.replace(/\//g, "\\")}`
      : activeFilePath
    : "-";

  const copyPath = (rel: string) => {
    const full = projectDir
      ? `${projectDir}\\${rel.replace(/\//g, "\\")}`
      : rel;
    navigator.clipboard?.writeText(full).catch(() => {});
  };

  return (
    <aside
      onContextMenu={(e) => e.stopPropagation()}
      className="flex shrink-0 flex-col border-r border-[var(--inst-hairline)] bg-[var(--inst-chassis)] text-[var(--inst-ink)] select-none"
      style={{ width: `${width}px` }}
    >
      {/* Top: Sources Tree */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="inst-toolbar flex h-7 shrink-0 items-center justify-between px-2.5">
          <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[var(--inst-ink-body)]">
            Sources
          </span>
          <button
            type="button"
            onClick={onOpenAddSource}
            title="Add Sources (+)"
            className="inst-btn p-0.5"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        {/* Filter box */}
        <div className="border-b border-[var(--inst-hairline-soft)] bg-[var(--inst-surface)] px-2 py-1.5">
          <div className="inst-input flex items-center px-1.5 py-0.5">
            <Search className="mr-1 h-3 w-3 text-[var(--inst-muted)]" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search sources..."
              className="w-full bg-transparent text-[11px] text-[var(--inst-ink)] placeholder-[var(--inst-dim)] focus:outline-none"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--inst-well)] py-1 text-[12px]">
          {/* Design Sources */}
          <div>
            <button
              type="button"
              onClick={() => setDesignOpen((v) => !v)}
              className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
            >
              {designOpen ? (
                <ChevronDown className="h-3 w-3 text-[var(--inst-muted)]" />
              ) : (
                <ChevronRight className="h-3 w-3 text-[var(--inst-muted)]" />
              )}
              <span>Design Sources ({designSources.length})</span>
            </button>

            {designOpen &&
              filteredDesign.map((rel) => {
                const stem = stemName(rel);
                const isTop = stem === topModule;
                const isActive = activeFilePath === rel;
                return (
                  <div
                    key={rel}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        relPath: rel,
                        category: "design",
                      });
                    }}
                    className={`group flex items-center justify-between border-l-2 py-1 pl-4 pr-1.5 font-mono text-[11px] ${
                      isActive
                        ? "border-[var(--inst-accent)] bg-[var(--inst-accent-soft)] font-medium text-[var(--inst-accent-text)]"
                        : "border-transparent text-[var(--inst-ink-body)] hover:bg-[var(--inst-hover)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFile(rel, "design")}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <FileCode className="h-3.5 w-3.5 shrink-0 text-[var(--inst-accent-text)]" />
                      <span className="truncate" title={rel}>
                        {baseName(rel)}
                      </span>
                    </button>
                    {isTop ? (
                      <span
                        title="Top Module"
                        className="ml-1 shrink-0 rounded border border-[var(--inst-accent-border)] bg-[var(--inst-accent-soft)] px-1 text-[9px] font-semibold text-[var(--inst-accent-text)]"
                      >
                        TOP
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetTop(stem, false)}
                        title="Set as Top Module"
                        className="ml-1 hidden shrink-0 rounded p-0.5 text-[var(--inst-muted)] hover:bg-[var(--inst-elevated)] group-hover:block"
                      >
                        <Star className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
          </div>

          {/* Constraints */}
          <div className="mt-1">
            <button
              type="button"
              onClick={() => setConstrOpen((v) => !v)}
              className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
            >
              {constrOpen ? (
                <ChevronDown className="h-3 w-3 text-[var(--inst-muted)]" />
              ) : (
                <ChevronRight className="h-3 w-3 text-[var(--inst-muted)]" />
              )}
              <span>Constraints ({constraints.length})</span>
            </button>

            {constrOpen &&
              filteredConstraints.map((rel) => {
                const isActive = activeFilePath === rel;
                return (
                  <button
                    key={rel}
                    type="button"
                    onClick={() => onSelectFile(rel, "xdc")}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        relPath: rel,
                        category: "xdc",
                      });
                    }}
                    className={`flex w-full items-center gap-1.5 border-l-2 py-1 pl-4 pr-2 text-left font-mono text-[11px] ${
                      isActive
                        ? "border-[var(--inst-accent)] bg-[var(--inst-accent-soft)] font-medium text-[var(--inst-accent-text)]"
                        : "border-transparent text-[var(--inst-ink-body)] hover:bg-[var(--inst-hover)]"
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--inst-ok-text)]" />
                    <span className="truncate" title={rel}>
                      {baseName(rel)}
                    </span>
                  </button>
                );
              })}
          </div>

          {/* Simulation Sources */}
          <div className="mt-1">
            <button
              type="button"
              onClick={() => setSimOpen((v) => !v)}
              className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold text-[var(--inst-ink)] hover:bg-[var(--inst-hover)]"
            >
              {simOpen ? (
                <ChevronDown className="h-3 w-3 text-[var(--inst-muted)]" />
              ) : (
                <ChevronRight className="h-3 w-3 text-[var(--inst-muted)]" />
              )}
              <span>Simulation Sources ({simSources.length})</span>
            </button>

            {simOpen &&
              filteredSim.map((rel) => {
                const stem = stemName(rel);
                const isTop = stem === topTb;
                const isActive = activeFilePath === rel;
                return (
                  <div
                    key={rel}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        relPath: rel,
                        category: "sim",
                      });
                    }}
                    className={`group flex items-center justify-between border-l-2 py-1 pl-4 pr-1.5 font-mono text-[11px] ${
                      isActive
                        ? "border-[var(--inst-accent)] bg-[var(--inst-accent-soft)] font-medium text-[var(--inst-accent-text)]"
                        : "border-transparent text-[var(--inst-ink-body)] hover:bg-[var(--inst-hover)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFile(rel, "sim")}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[var(--inst-warn-text)]" />
                      <span className="truncate" title={rel}>
                        {baseName(rel)}
                      </span>
                    </button>
                    {isTop ? (
                      <span
                        title="Top Testbench"
                        className="ml-1 shrink-0 rounded border border-[var(--inst-warn-border)] bg-[var(--inst-warn-soft)] px-1 text-[9px] font-semibold text-[var(--inst-warn-text)]"
                      >
                        TOP
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetTop(stem, true)}
                        title="Set as Top Testbench"
                        className="ml-1 hidden shrink-0 rounded p-0.5 text-[var(--inst-muted)] hover:bg-[var(--inst-elevated)] group-hover:block"
                      >
                        <Star className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      <ResizeSplitter
        orientation="row"
        onDelta={(d) => setPropsHeight((h) => h - d)}
        title="Resize Sources / Properties"
      />

      {/* Bottom: Source File Properties */}
      <div
        className="flex shrink-0 flex-col border-t border-[var(--inst-hairline)] bg-[var(--inst-chassis)]"
        style={{ height: `${propsHeight}px` }}
      >
        <div className="inst-toolbar flex h-7 shrink-0 items-center justify-between px-2.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--inst-ink-body)]">
          <span>Properties</span>
          {isSelectedTop && (
            <span className="rounded border border-[var(--inst-accent-border)] bg-[var(--inst-accent-soft)] px-1.5 py-0 text-[9px] font-semibold text-[var(--inst-accent-text)]">
              TOP
            </span>
          )}
        </div>

        {!activeFilePath ? (
          <div className="flex flex-1 items-center justify-center p-3 text-center text-[11px] text-[var(--inst-muted)]">
            Select a file in Sources to view properties.
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5 text-[11px]">
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--inst-dim)]">
                Name
              </div>
              <div className="truncate font-mono text-[var(--inst-ink)]">
                {baseName(activeFilePath)}
              </div>
            </div>
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--inst-dim)]">
                Type
              </div>
              <div className="text-[var(--inst-ink-body)]">{fileTypeLabel(activeFilePath)}</div>
            </div>
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--inst-dim)]">
                Location
              </div>
              <div
                className="truncate font-mono text-[10px] text-[var(--inst-muted)]"
                title={fullLocation}
              >
                {fullLocation}
              </div>
            </div>

            {(selectedCategory === "design" || selectedCategory === "sim") &&
              !isSelectedTop && (
                <button
                  type="button"
                  onClick={() =>
                    onSetTop(selectedStem, selectedCategory === "sim")
                  }
                  className="inst-btn inst-btn-cyan mt-1 w-full px-2 py-1 text-[11px] font-medium"
                >
                  <Star className="h-3 w-3" />
                  Set as Top
                </button>
              )}
          </div>
        )}
      </div>

      {/* Right-Click Context Menu */}
      {ctxMenu && (() => {
        const stem = stemName(ctxMenu.relPath);
        const items: ContextMenuItem[] = [
          {
            id: "open",
            label: "Open File",
            onClick: () => onSelectFile(ctxMenu.relPath, ctxMenu.category),
          },
          ...(ctxMenu.category === "design" || ctxMenu.category === "sim"
            ? [
                {
                  id: "set-top",
                  label: "Set as Top",
                  onClick: () => onSetTop(stem, ctxMenu.category === "sim"),
                },
              ]
            : []),
          {
            id: "add-src",
            label: "Add Sources...",
            dividerBefore: true,
            onClick: onOpenAddSource,
          },
          ...(ctxMenu.category === "design"
            ? [
                {
                  id: "elab",
                  label: "Open Elaborated Design",
                  onClick: () => {
                    onSelectFile(ctxMenu.relPath, "design");
                    onElaborate();
                  },
                },
              ]
            : ctxMenu.category === "sim"
              ? [
                  {
                    id: "sim",
                    label: "Run Behavioral Simulation",
                    onClick: () => {
                      onSelectFile(ctxMenu.relPath, "sim");
                      onRunSim();
                    },
                  },
                ]
              : [
                  {
                    id: "xdc",
                    label: "Validate XDC / DRC",
                    onClick: () => {
                      onSelectFile(ctxMenu.relPath, "xdc");
                      onValidateXdc();
                    },
                  },
                ]),
          {
            id: "copy",
            label: "Copy Full Path",
            dividerBefore: true,
            onClick: () => copyPath(ctxMenu.relPath),
          },
        ];

        return (
          <VivadoContextMenu
            x={ctxMenu.x}
            y={ctxMenu.y}
            title={baseName(ctxMenu.relPath)}
            items={items}
            onClose={() => setCtxMenu(null)}
          />
        );
      })()}
    </aside>
  );
}
