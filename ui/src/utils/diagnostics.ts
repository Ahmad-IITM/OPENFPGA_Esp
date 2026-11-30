import type { DiagnosticItem, DrcReport } from "../types";

function parseFileLineCol(token: string): { file: string; line: number; col?: number } | null {
  const trimmed = token.trim().replace(/^[("']+|[)"']+$/g, "");
  const parts = trimmed.split(":");
  if (parts.length >= 3) {
    const maybeCol = Number.parseInt(parts[parts.length - 1], 10);
    const maybeLine = Number.parseInt(parts[parts.length - 2], 10);
    if (!Number.isNaN(maybeCol) && !Number.isNaN(maybeLine) && maybeLine > 0) {
      return { file: parts.slice(0, -2).join(":"), line: maybeLine, col: maybeCol };
    }
  }
  if (parts.length >= 2) {
    const maybeLine = Number.parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(maybeLine) && maybeLine > 0) {
      return { file: parts.slice(0, -1).join(":"), line: maybeLine };
    }
  }
  return null;
}

export function parseToolDiagnostics(output: string, defaultFile?: string): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    // GHDL: `<file>:<line>:<col>: <message>`
    const ghdlIdx = line.indexOf(": ");
    if (ghdlIdx > 0) {
      const prefix = line.slice(0, ghdlIdx);
      const rest = line.slice(ghdlIdx + 2);
      const loc = prefix.includes(":") ? parseFileLineCol(prefix) : null;
      if (loc && (loc.file.includes(".") || loc.file.includes("/") || loc.file.includes("\\"))) {
        items.push({
          severity: rest.toLowerCase().startsWith("warning:") ? "warning" : "error",
          message: rest.trim(),
          file_path: loc.file,
          line: loc.line,
          column: loc.col ?? null,
          code: "GHDL",
        });
        continue;
      }
    }

    // Yosys: `ERROR: ...` or `Warning: ...`
    if (line.startsWith("ERROR:") || line.startsWith("Warning:")) {
      const isErr = line.startsWith("ERROR:");
      let filePath = defaultFile ?? null;
      let ln: number | null = null;
      let col: number | null = null;
      for (const word of line.split(/\s+/)) {
        const loc = parseFileLineCol(word);
        if (loc && (loc.file.includes(".") || loc.file.includes("/") || loc.file.includes("\\"))) {
          filePath = loc.file;
          ln = loc.line;
          col = loc.col ?? null;
          break;
        }
      }
      items.push({
        severity: isErr ? "error" : "warning",
        message: line,
        file_path: filePath,
        line: ln,
        column: col,
        code: "YOSYS",
      });
    }
  }
  return items;
}

export function drcToDiagnostics(drc: DrcReport | null, activeXdcFile: string): DiagnosticItem[] {
  if (!drc) return [];
  const items: DiagnosticItem[] = [];
  for (const err of drc.errors) {
    items.push({
      severity: "error",
      message: `[${err.port_name}] ${JSON.stringify(err.kind)}`,
      file_path: activeXdcFile || null,
      line: err.line,
      column: 1,
      code: "XDC-DRC",
    });
  }
  for (const warn of drc.warnings) {
    items.push({
      severity: "warning",
      message: `[${warn.port_name}] ${JSON.stringify(warn.kind)}`,
      file_path: activeXdcFile || null,
      line: warn.line,
      column: 1,
      code: "XDC-DRC",
    });
  }
  return items;
}
