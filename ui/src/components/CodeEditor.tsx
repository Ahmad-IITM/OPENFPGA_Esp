import { useEffect, useMemo, useRef, useState } from "react";
import type { DiagnosticItem } from "../types";

export interface JumpRequest {
  line: number;
  column?: number | null;
  nonce: number;
}

interface CodeEditorProps {
  filePath: string;
  value: string;
  onChange: (next: string) => void;
  diagnostics?: DiagnosticItem[];
  jumpRequest?: JumpRequest | null;
}

type LangMode = "vhdl" | "verilog" | "xdc" | "plain";

const SHARED_FONT_STYLE: React.CSSProperties = {
  fontFamily: "'Cascadia Code', 'Consolas', 'Courier New', monospace",
  fontSize: "12px",
  lineHeight: "20px",
  letterSpacing: "0px",
  fontVariantLigatures: "none",
  tabSize: 4,
};

function detectLang(filePath: string): LangMode {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".vhd") || lower.endsWith(".vhdl")) return "vhdl";
  if (lower.endsWith(".v") || lower.endsWith(".sv")) return "verilog";
  if (lower.endsWith(".xdc")) return "xdc";
  return "plain";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const VHDL_KW = new Set([
  "library", "use", "entity", "port", "generic", "architecture", "of", "is",
  "begin", "end", "signal", "variable", "constant", "process", "if", "then",
  "elsif", "else", "case", "when", "others", "downto", "to", "in", "out",
  "inout", "and", "or", "not", "xor", "nand", "nor", "xnor", "all",
]);

const VHDL_TYPES = new Set([
  "std_logic", "std_logic_vector", "unsigned", "signed", "integer", "boolean", "natural", "positive",
]);

const VERILOG_KW = new Set([
  "module", "endmodule", "input", "output", "inout", "wire", "reg", "logic",
  "always", "always_ff", "always_comb", "posedge", "negedge", "assign",
  "begin", "end", "if", "else", "case", "endcase", "default", "parameter", "localparam",
]);

const XDC_KW = new Set([
  "set_property", "get_ports", "get_nets", "create_clock", "package_pin", "iostandard", "lvcmos33",
]);

function highlightLine(line: string, lang: LangMode): string {
  if (!line) return "";

  if (lang === "vhdl") {
    const tokenRe = /(--.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+\b)/g;
    let out = "";
    let last = 0;
    for (const m of line.matchAll(tokenRe)) {
      const idx = m.index ?? 0;
      if (idx > last) out += escapeHtml(line.slice(last, idx));
      const tok = m[0];
      const lower = tok.toLowerCase();
      if (tok.startsWith("--")) {
        out += `<span style="color:var(--code-comment);font-style:italic">${escapeHtml(tok)}</span>`;
      } else if (tok.startsWith('"') || tok.startsWith("'")) {
        out += `<span style="color:var(--code-str)">${escapeHtml(tok)}</span>`;
      } else if (VHDL_KW.has(lower)) {
        out += `<span style="color:var(--code-kw)">${escapeHtml(tok)}</span>`;
      } else if (VHDL_TYPES.has(lower)) {
        out += `<span style="color:var(--code-type)">${escapeHtml(tok)}</span>`;
      } else if (/^\d+$/.test(tok)) {
        out += `<span style="color:var(--code-num)">${escapeHtml(tok)}</span>`;
      } else {
        out += escapeHtml(tok);
      }
      last = idx + tok.length;
    }
    if (last < line.length) out += escapeHtml(line.slice(last));
    return out;
  }

  if (lang === "verilog") {
    const tokenRe = /(\/\/.*$|\/\*.*?\*\/|\b\d+'[bBhHdDoO][0-9a-fA-FxXzZ_]+\b|"(?:\\.|[^"])*"|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+\b)/g;
    let out = "";
    let last = 0;
    for (const m of line.matchAll(tokenRe)) {
      const idx = m.index ?? 0;
      if (idx > last) out += escapeHtml(line.slice(last, idx));
      const tok = m[0];
      if (tok.startsWith("//") || tok.startsWith("/*")) {
        out += `<span style="color:var(--code-comment);font-style:italic">${escapeHtml(tok)}</span>`;
      } else if (tok.startsWith('"') || /^\d+'[bBhHdDoO]/.test(tok)) {
        out += `<span style="color:var(--code-str)">${escapeHtml(tok)}</span>`;
      } else if (VERILOG_KW.has(tok)) {
        out += `<span style="color:var(--code-kw)">${escapeHtml(tok)}</span>`;
      } else if (/^\d+$/.test(tok)) {
        out += `<span style="color:var(--code-num)">${escapeHtml(tok)}</span>`;
      } else {
        out += escapeHtml(tok);
      }
      last = idx + tok.length;
    }
    if (last < line.length) out += escapeHtml(line.slice(last));
    return out;
  }

  if (lang === "xdc") {
    const tokenRe = /(#.*$|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b)/g;
    let out = "";
    let last = 0;
    for (const m of line.matchAll(tokenRe)) {
      const idx = m.index ?? 0;
      if (idx > last) out += escapeHtml(line.slice(last, idx));
      const tok = m[0];
      if (tok.startsWith("#")) {
        out += `<span style="color:var(--code-comment);font-style:italic">${escapeHtml(tok)}</span>`;
      } else if (XDC_KW.has(tok.toLowerCase())) {
        out += `<span style="color:var(--code-kw)">${escapeHtml(tok)}</span>`;
      } else if (/^\d/.test(tok)) {
        out += `<span style="color:var(--code-num)">${escapeHtml(tok)}</span>`;
      } else {
        out += escapeHtml(tok);
      }
      last = idx + tok.length;
    }
    if (last < line.length) out += escapeHtml(line.slice(last));
    return out;
  }

  return escapeHtml(line);
}

export function CodeEditor({
  filePath,
  value,
  onChange,
  diagnostics = [],
  jumpRequest,
}: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lastJumpNonceRef = useRef<number | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const lang = detectLang(filePath);
  const normalizedValue = useMemo(() => value.replace(/\r\n/g, "\n"), [value]);
  const lines = useMemo(() => normalizedValue.split("\n"), [normalizedValue]);

  const highlightedHtml = useMemo(() => {
    return lines.map((ln) => highlightLine(ln, lang)).join("\n") + "\n";
  }, [lines, lang]);

  const diagByLine = useMemo(() => {
    const map = new Map<number, DiagnosticItem>();
    for (const d of diagnostics) {
      if (!d.line || d.line < 1) continue;
      const existing = map.get(d.line);
      if (!existing || (existing.severity !== "error" && d.severity === "error")) {
        map.set(d.line, d);
      }
    }
    return map;
  }, [diagnostics]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (bgRef.current) {
      bgRef.current.scrollTop = ta.scrollTop;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const updateCursorReadout = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart ?? 0;
    const before = ta.value.slice(0, pos);
    const split = before.split("\n");
    setCursorPos({ line: split.length, col: split[split.length - 1].length + 1 });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const nextVal = ta.value.slice(0, start) + "    " + ta.value.slice(end);
      onChange(nextVal);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 4;
          textareaRef.current.selectionEnd = start + 4;
          updateCursorReadout();
        }
      });
    }
  };

  useEffect(() => {
    if (!jumpRequest || !textareaRef.current) return;
    if (lastJumpNonceRef.current === jumpRequest.nonce) return;
    lastJumpNonceRef.current = jumpRequest.nonce;

    const ta = textareaRef.current;
    const currentLines = ta.value.split("\n");
    const targetLine = Math.max(1, Math.min(currentLines.length, jumpRequest.line));
    const targetCol = Math.max(1, jumpRequest.column ?? 1);

    let offset = 0;
    for (let i = 0; i < targetLine - 1; i++) {
      offset += currentLines[i].length + 1;
    }
    const lineLen = currentLines[targetLine - 1]?.length ?? 0;
    const clampedCol = Math.min(targetCol - 1, lineLen);
    const caret = offset + clampedCol;

    ta.focus();
    ta.setSelectionRange(caret, caret);

    const desiredTop = Math.max(0, (targetLine - 1) * 20 - ta.clientHeight / 2);
    ta.scrollTop = desiredTop;
    syncScroll();
    setCursorPos({ line: targetLine, col: clampedCol + 1 });
  }, [jumpRequest]);

  return (
    <div className="flex h-full flex-col bg-[var(--code-bg)] text-[var(--code-fg)]">
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Line Number & Diagnostic Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 select-none overflow-hidden border-r border-[var(--inst-hairline-soft)] bg-[var(--code-gutter-bg)] py-[10px] text-right font-mono text-[11px] leading-[20px] text-[var(--code-gutter-fg)]"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const diag = diagByLine.get(lineNum);
            const isActive = cursorPos.line === lineNum;
            return (
              <div
                key={idx}
                title={diag?.message}
                className={`flex h-[20px] items-center justify-end gap-1 pr-2 ${
                  isActive
                    ? "bg-[var(--inst-accent-soft)] font-semibold text-[var(--inst-accent-text)]"
                    : ""
                }`}
              >
                {diag && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      diag.severity === "error" ? "bg-[#DC2626]" : "bg-[#D97706]"
                    }`}
                  />
                )}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        {/* Main Code Surface */}
        <div className="relative min-w-0 flex-1 overflow-hidden bg-[var(--code-bg)]">
          {/* Background Line Highlights (Active Line + Errors/Warnings) */}
          <div
            ref={bgRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden py-[10px]"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const diag = diagByLine.get(lineNum);
              const isActive = cursorPos.line === lineNum;
              const bg =
                diag?.severity === "error"
                  ? "rgba(220, 38, 38, 0.16)"
                  : diag?.severity === "warning"
                    ? "rgba(217, 119, 6, 0.16)"
                    : isActive
                      ? "var(--code-active-line)"
                      : "transparent";
              return <div key={idx} className="h-[20px] w-full" style={{ backgroundColor: bg }} />;
            })}
          </div>

          {/* Flat Single-<pre> Syntax Highlight Layer */}
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre bg-transparent px-[12px] py-[10px] text-[var(--code-fg)]"
            style={SHARED_FONT_STYLE}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />

          {/* Native Textarea Input Layer (1:1 identical font & padding) */}
          <textarea
            ref={textareaRef}
            value={normalizedValue}
            onChange={(e) => {
              onChange(e.target.value);
              updateCursorReadout();
            }}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            onClick={updateCursorReadout}
            onKeyUp={updateCursorReadout}
            spellCheck={false}
            wrap="off"
            className="relative z-10 h-full w-full resize-none overflow-auto whitespace-pre border-0 bg-transparent px-[12px] py-[10px] text-transparent caret-[var(--code-caret)] focus:outline-none"
            style={SHARED_FONT_STYLE}
          />
        </div>
      </div>

      {/* Editor Status Footer */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-[var(--inst-hairline-soft)] bg-[var(--code-gutter-bg)] px-3 font-mono text-[10px] text-[var(--inst-muted)]">
        <span className="truncate">{filePath || "untitled"}</span>
        <div className="flex shrink-0 items-center gap-3">
          <span className="uppercase">{lang}</span>
          <span className="tabular-nums">
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
        </div>
      </div>
    </div>
  );
}
