export type ProbeDirection = "IN" | "OUT" | "INTERNAL";

export interface ProbeOption {
  name: string;
  width: number;
  direction?: ProbeDirection;
}

function calcRangeWidth(msbStr?: string, lsbStr?: string): number {
  if (!msbStr || !lsbStr) return 1;
  const msb = Number.parseInt(msbStr, 10);
  const lsb = Number.parseInt(lsbStr, 10);
  if (Number.isNaN(msb) || Number.isNaN(lsb)) return 1;
  return Math.max(1, Math.abs(msb - lsb) + 1);
}

/**
 * Parse top-level ports and internal signals (`wire`, `reg`, `logic`, `signal`)
 * from Verilog/SystemVerilog (`.v`/`.sv`) or VHDL (`.vhd`/`.vhdl`) source code
 * so all probes present in the code can be populated in the ILA by default.
 */
export function extractHdlProbes(code: string, filePath: string): ProbeOption[] {
  if (!code.trim()) return [];
  const lowerPath = filePath.toLowerCase();
  const isVhdl = lowerPath.endsWith(".vhd") || lowerPath.endsWith(".vhdl");
  const map = new Map<string, ProbeOption>();

  const addProbe = (rawName: string, width: number, direction: ProbeDirection) => {
    const name = rawName.trim();
    if (!name || /^\d+$/.test(name)) return;
    if (["logic", "wire", "reg", "signed", "unsigned", "std_logic", "std_logic_vector"].includes(name.toLowerCase())) {
      return;
    }
    const existing = map.get(name);
    if (!existing) {
      map.set(name, { name, width, direction });
    } else if (existing.direction === "INTERNAL" && direction !== "INTERNAL") {
      map.set(name, { name, width: Math.max(existing.width, width), direction });
    }
  };

  if (isVhdl) {
    const clean = code.replace(/--.*$/gm, "");
    // Port declarations: `a, b : in std_logic_vector(3 downto 0)` or `clk : in std_logic`
    const portRe = /([A-Za-z_][A-Za-z0-9_,\s]*?)\s*:\s*(in|out|inout|buffer)\s+(std_logic_vector|unsigned|signed|std_logic|integer|boolean)(?:\s*\(\s*(\d+)\s+(?:downto|to)\s+(\d+)\s*\))?/gi;
    for (const m of clean.matchAll(portRe)) {
      const dirRaw = m[2].toLowerCase();
      const dir: ProbeDirection = dirRaw === "in" ? "IN" : "OUT";
      const width = m[3].toLowerCase() === "integer" ? 32 : calcRangeWidth(m[4], m[5]);
      for (const id of m[1].split(",")) {
        addProbe(id, width, dir);
      }
    }

    // Internal signals: `signal cnt : unsigned(7 downto 0)`
    const sigRe = /\bsignal\s+([A-Za-z_][A-Za-z0-9_,\s]*?)\s*:\s*(std_logic_vector|unsigned|signed|std_logic|integer|boolean)(?:\s*\(\s*(\d+)\s+(?:downto|to)\s+(\d+)\s*\))?/gi;
    for (const m of clean.matchAll(sigRe)) {
      const width = m[2].toLowerCase() === "integer" ? 32 : calcRangeWidth(m[3], m[4]);
      for (const id of m[1].split(",")) {
        addProbe(id, width, "INTERNAL");
      }
    }
  } else {
    const clean = code
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");

    // Verilog / SV ports: `input logic [3:0] sw,`
    const portRe = /\b(input|output|inout)\b\s+(?:(?:wire|reg|logic|signed)\s+)*(?:\[\s*(\d+)\s*:\s*(\d+)\s*\]\s*)?([A-Za-z_][A-Za-z0-9_,\s]*?)(?=[;,)\n])/g;
    for (const m of clean.matchAll(portRe)) {
      const dir: ProbeDirection = m[1] === "input" ? "IN" : "OUT";
      const width = calcRangeWidth(m[2], m[3]);
      for (const id of m[4].split(",")) {
        const cleanId = id.replace(/=.*$/, "").trim();
        addProbe(cleanId, width, dir);
      }
    }

    // Internal nets/regs: `logic [7:0] cnt;`
    const netRe = /\b(?:wire|reg|logic)\b\s+(?:signed\s+)?(?:\[\s*(\d+)\s*:\s*(\d+)\s*\]\s*)?([A-Za-z_][A-Za-z0-9_,\s]*?)(?=[;=)\n])/g;
    for (const m of clean.matchAll(netRe)) {
      const width = calcRangeWidth(m[1], m[2]);
      for (const id of m[3].split(",")) {
        const cleanId = id.trim();
        addProbe(cleanId, width, "INTERNAL");
      }
    }
  }

  return Array.from(map.values());
}
