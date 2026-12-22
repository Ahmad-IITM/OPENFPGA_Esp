//! Two-pass RV32I and RV16I-Lite assembler for OpenFPGA-ESP UART (`LOADB`) loading.

pub mod rv32_ref;
pub use rv32_ref::{
    decode_mnemonic, run_lockstep_fuzz, DutBugMode, LockstepFuzzReport, LockstepMismatch,
    MemWriteInfo, RegWriteInfo, Rv32RefState, Rv32StepTrace, DEFAULT_LOCKSTEP_SMOKE_ASM,
    RV32_MEM_WORDS,
};

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AsmArch {
    Rv32i,
    Rv16iLite,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AsmListingLine {
    pub word_addr: u32,
    pub byte_addr: u32,
    pub word: u32,
    pub hex: String,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AsmProgram {
    pub arch: AsmArch,
    pub words: Vec<u32>,
    pub hex_lines: Vec<String>,
    pub labels: BTreeMap<String, u32>,
    pub listing: Vec<AsmListingLine>,
}

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum AsmError {
    #[error("line {line}: {message}")]
    Syntax { line: usize, message: String },
}

fn strip_comment(line: &str) -> &str {
    let mut end = line.len();
    for pat in ["//", "#", ";"] {
        if let Some(idx) = line.find(pat) {
            if idx < end {
                end = idx;
            }
        }
    }
    line[..end].trim()
}

fn parse_reg(tok: &str, line: usize) -> Result<u32, AsmError> {
    let t = tok.trim().to_ascii_lowercase();
    if let Some(num) = t.strip_prefix('x') {
        if let Ok(r) = num.parse::<u32>() {
            if r < 32 {
                return Ok(r);
            }
        }
    }
    if let Some(num) = t.strip_prefix('r') {
        if let Ok(r) = num.parse::<u32>() {
            if r < 32 {
                return Ok(r);
            }
        }
    }
    match t.as_str() {
        "zero" => Ok(0),
        "ra" => Ok(1),
        "sp" => Ok(2),
        "gp" => Ok(3),
        "tp" => Ok(4),
        "t0" => Ok(5),
        "t1" => Ok(6),
        "t2" => Ok(7),
        "s0" | "fp" => Ok(8),
        "s1" => Ok(9),
        "a0" => Ok(10),
        "a1" => Ok(11),
        "a2" => Ok(12),
        "a3" => Ok(13),
        "a4" => Ok(14),
        "a5" => Ok(15),
        "a6" => Ok(16),
        "a7" => Ok(17),
        "s2" => Ok(18),
        "s3" => Ok(19),
        "s4" => Ok(20),
        "s5" => Ok(21),
        "s6" => Ok(22),
        "s7" => Ok(23),
        "s8" => Ok(24),
        "s9" => Ok(25),
        "s10" => Ok(26),
        "s11" => Ok(27),
        "t3" => Ok(28),
        "t4" => Ok(29),
        "t5" => Ok(30),
        "t6" => Ok(31),
        _ => Err(AsmError::Syntax {
            line,
            message: format!("unknown register `{tok}`"),
        }),
    }
}

fn parse_imm(tok: &str, line: usize) -> Result<i32, AsmError> {
    let s = tok.trim();
    if let Some(hex) = s.strip_prefix("0x").or_else(|| s.strip_prefix("0X")) {
        return i64::from_str_radix(hex, 16)
            .map(|v| v as i32)
            .map_err(|_| AsmError::Syntax {
                line,
                message: format!("invalid hex immediate `{tok}`"),
            });
    }
    if let Some(hex) = s.strip_prefix("-0x").or_else(|| s.strip_prefix("-0X")) {
        return i64::from_str_radix(hex, 16)
            .map(|v| -(v as i32))
            .map_err(|_| AsmError::Syntax {
                line,
                message: format!("invalid hex immediate `{tok}`"),
            });
    }
    s.parse::<i32>().map_err(|_| AsmError::Syntax {
        line,
        message: format!("invalid immediate `{tok}`"),
    })
}

fn parse_mem_operand(tok: &str, line: usize) -> Result<(i32, u32), AsmError> {
    let s = tok.trim();
    let Some(open) = s.find('(') else {
        return Err(AsmError::Syntax {
            line,
            message: format!("expected `imm(rs1)` operand, got `{tok}`"),
        });
    };
    let Some(close) = s.rfind(')') else {
        return Err(AsmError::Syntax {
            line,
            message: format!("missing `)` in `{tok}`"),
        });
    };
    let imm_str = s[..open].trim();
    let imm = if imm_str.is_empty() {
        0
    } else {
        parse_imm(imm_str, line)?
    };
    let rs1 = parse_reg(&s[open + 1..close], line)?;
    Ok((imm, rs1))
}

fn parse_target_offset(
    tok: &str,
    pc_bytes: u32,
    labels: &BTreeMap<String, u32>,
    line: usize,
) -> Result<i32, AsmError> {
    let s = tok.trim();
    if let Some(&target_byte_addr) = labels.get(s) {
        return Ok((target_byte_addr as i64 - pc_bytes as i64) as i32);
    }
    parse_imm(s, line)
}

fn split_operands(rest: &str) -> Vec<&str> {
    rest.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect()
}

fn encode_r(funct7: u32, rs2: u32, rs1: u32, funct3: u32, rd: u32, opcode: u32) -> u32 {
    ((funct7 & 0x7F) << 25)
        | ((rs2 & 0x1F) << 20)
        | ((rs1 & 0x1F) << 15)
        | ((funct3 & 0x7) << 12)
        | ((rd & 0x1F) << 7)
        | (opcode & 0x7F)
}

fn encode_i(imm: i32, rs1: u32, funct3: u32, rd: u32, opcode: u32) -> u32 {
    (((imm as u32) & 0xFFF) << 20)
        | ((rs1 & 0x1F) << 15)
        | ((funct3 & 0x7) << 12)
        | ((rd & 0x1F) << 7)
        | (opcode & 0x7F)
}

fn encode_s(imm: i32, rs2: u32, rs1: u32, funct3: u32, opcode: u32) -> u32 {
    let u = imm as u32;
    let imm11_5 = (u >> 5) & 0x7F;
    let imm4_0 = u & 0x1F;
    (imm11_5 << 25)
        | ((rs2 & 0x1F) << 20)
        | ((rs1 & 0x1F) << 15)
        | ((funct3 & 0x7) << 12)
        | (imm4_0 << 7)
        | (opcode & 0x7F)
}

fn encode_b(offset: i32, rs2: u32, rs1: u32, funct3: u32) -> u32 {
    let u = offset as u32;
    let b12 = (u >> 12) & 0x1;
    let b10_5 = (u >> 5) & 0x3F;
    let b4_1 = (u >> 1) & 0xF;
    let b11 = (u >> 11) & 0x1;
    (b12 << 31)
        | (b10_5 << 25)
        | ((rs2 & 0x1F) << 20)
        | ((rs1 & 0x1F) << 15)
        | ((funct3 & 0x7) << 12)
        | (b4_1 << 8)
        | (b11 << 7)
        | 0b1100011
}

fn encode_u(imm20: i32, rd: u32, opcode: u32) -> u32 {
    (((imm20 as u32) & 0xFFFFF) << 12) | ((rd & 0x1F) << 7) | (opcode & 0x7F)
}

fn encode_j(offset: i32, rd: u32) -> u32 {
    let u = offset as u32;
    let b20 = (u >> 20) & 0x1;
    let b10_1 = (u >> 1) & 0x3FF;
    let b11 = (u >> 11) & 0x1;
    let b19_12 = (u >> 12) & 0xFF;
    (b20 << 31)
        | (b10_1 << 21)
        | (b11 << 20)
        | (b19_12 << 12)
        | ((rd & 0x1F) << 7)
        | 0b1101111
}

/// Assemble `source` into machine-code words for `arch`.
pub fn assemble(source: &str, arch: AsmArch) -> Result<AsmProgram, AsmError> {
    let step_bytes: u32 = match arch {
        AsmArch::Rv32i => 4,
        AsmArch::Rv16iLite => 2,
    };

    struct ParsedLine<'a> {
        line_no: usize,
        text: &'a str,
    }

    let mut labels = BTreeMap::new();
    let mut insts: Vec<ParsedLine<'_>> = Vec::new();
    let mut byte_pc: u32 = 0;

    for (idx, raw_line) in source.lines().enumerate() {
        let line_no = idx + 1;
        let mut s = strip_comment(raw_line);
        if s.is_empty() {
            continue;
        }
        while let Some(colon_idx) = s.find(':') {
            let label = s[..colon_idx].trim();
            if label.is_empty() {
                return Err(AsmError::Syntax {
                    line: line_no,
                    message: "empty label".to_string(),
                });
            }
            labels.insert(label.to_string(), byte_pc);
            s = s[colon_idx + 1..].trim();
            if s.is_empty() {
                break;
            }
        }
        if !s.is_empty() {
            insts.push(ParsedLine { line_no, text: s });
            byte_pc += step_bytes;
        }
    }

    let mut words = Vec::with_capacity(insts.len());
    let mut hex_lines = Vec::with_capacity(insts.len());
    let mut listing = Vec::with_capacity(insts.len());

    for (word_idx, item) in insts.iter().enumerate() {
        let word_addr = word_idx as u32;
        let pc_bytes = word_addr * step_bytes;
        let mut parts = item.text.splitn(2, char::is_whitespace);
        let mnem = parts.next().unwrap_or("").trim().to_ascii_uppercase();
        let rest = parts.next().unwrap_or("").trim();
        let ops = split_operands(rest);

        let word = match arch {
            AsmArch::Rv32i => encode_rv32i(&mnem, &ops, pc_bytes, &labels, item.line_no)?,
            AsmArch::Rv16iLite => encode_rv16i_lite(&mnem, &ops, word_addr, &labels, item.line_no)?,
        };

        let hex = match arch {
            AsmArch::Rv32i => format!("{word:08X}"),
            AsmArch::Rv16iLite => format!("{:04X}", word & 0xFFFF),
        };
        words.push(word);
        hex_lines.push(hex.clone());
        listing.push(AsmListingLine {
            word_addr,
            byte_addr: pc_bytes,
            word,
            hex,
            source: item.text.to_string(),
        });
    }

    Ok(AsmProgram {
        arch,
        words,
        hex_lines,
        labels,
        listing,
    })
}

fn require_ops(ops: &[&str], expected: usize, mnem: &str, line: usize) -> Result<(), AsmError> {
    if ops.len() != expected {
        return Err(AsmError::Syntax {
            line,
            message: format!("`{mnem}` expects {expected} operand(s), got {}", ops.len()),
        });
    }
    Ok(())
}

fn encode_rv32i(
    mnem: &str,
    ops: &[&str],
    pc_bytes: u32,
    labels: &BTreeMap<String, u32>,
    line: usize,
) -> Result<u32, AsmError> {
    match mnem {
        "NOP" => Ok(0x0000_0013),
        "EBREAK" | "HALT" => Ok(0x0010_0073),
        "RET" => Ok(encode_i(0, 1, 0b000, 0, 0b1100111)),
        "MV" => {
            require_ops(ops, 2, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let rs = parse_reg(ops[1], line)?;
            Ok(encode_i(0, rs, 0b000, rd, 0b0010011))
        }
        "LI" => {
            require_ops(ops, 2, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let imm = parse_imm(ops[1], line)?;
            Ok(encode_i(imm, 0, 0b000, rd, 0b0010011))
        }
        "J" => {
            require_ops(ops, 1, mnem, line)?;
            let off = parse_target_offset(ops[0], pc_bytes, labels, line)?;
            Ok(encode_j(off, 0))
        }
        "ADD" | "SUB" | "SLL" | "SLT" | "SLTU" | "XOR" | "SRL" | "SRA" | "OR" | "AND" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let rs1 = parse_reg(ops[1], line)?;
            let rs2 = parse_reg(ops[2], line)?;
            let (f7, f3) = match mnem {
                "ADD" => (0b0000000, 0b000),
                "SUB" => (0b0100000, 0b000),
                "SLL" => (0b0000000, 0b001),
                "SLT" => (0b0000000, 0b010),
                "SLTU" => (0b0000000, 0b011),
                "XOR" => (0b0000000, 0b100),
                "SRL" => (0b0000000, 0b101),
                "SRA" => (0b0100000, 0b101),
                "OR" => (0b0000000, 0b110),
                "AND" => (0b0000000, 0b111),
                _ => unreachable!(),
            };
            Ok(encode_r(f7, rs2, rs1, f3, rd, 0b0110011))
        }
        "ADDI" | "SLTI" | "SLTIU" | "XORI" | "ORI" | "ANDI" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let rs1 = parse_reg(ops[1], line)?;
            let imm = parse_imm(ops[2], line)?;
            let f3 = match mnem {
                "ADDI" => 0b000,
                "SLTI" => 0b010,
                "SLTIU" => 0b011,
                "XORI" => 0b100,
                "ORI" => 0b110,
                "ANDI" => 0b111,
                _ => unreachable!(),
            };
            Ok(encode_i(imm, rs1, f3, rd, 0b0010011))
        }
        "SLLI" | "SRLI" | "SRAI" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let rs1 = parse_reg(ops[1], line)?;
            let shamt = parse_imm(ops[2], line)? & 0x1F;
            let (f7, f3) = match mnem {
                "SLLI" => (0b0000000, 0b001),
                "SRLI" => (0b0000000, 0b101),
                "SRAI" => (0b0100000, 0b101),
                _ => unreachable!(),
            };
            Ok(encode_r(f7, shamt as u32, rs1, f3, rd, 0b0010011))
        }
        "LB" | "LH" | "LW" | "LBU" | "LHU" => {
            require_ops(ops, 2, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let (imm, rs1) = parse_mem_operand(ops[1], line)?;
            let f3 = match mnem {
                "LB" => 0b000,
                "LH" => 0b001,
                "LW" => 0b010,
                "LBU" => 0b100,
                "LHU" => 0b101,
                _ => unreachable!(),
            };
            Ok(encode_i(imm, rs1, f3, rd, 0b0000011))
        }
        "SB" | "SH" | "SW" => {
            require_ops(ops, 2, mnem, line)?;
            let rs2 = parse_reg(ops[0], line)?;
            let (imm, rs1) = parse_mem_operand(ops[1], line)?;
            let f3 = match mnem {
                "SB" => 0b000,
                "SH" => 0b001,
                "SW" => 0b010,
                _ => unreachable!(),
            };
            Ok(encode_s(imm, rs2, rs1, f3, 0b0100011))
        }
        "BEQ" | "BNE" | "BLT" | "BGE" | "BLTU" | "BGEU" => {
            require_ops(ops, 3, mnem, line)?;
            let rs1 = parse_reg(ops[0], line)?;
            let rs2 = parse_reg(ops[1], line)?;
            let off = parse_target_offset(ops[2], pc_bytes, labels, line)?;
            let f3 = match mnem {
                "BEQ" => 0b000,
                "BNE" => 0b001,
                "BLT" => 0b100,
                "BGE" => 0b101,
                "BLTU" => 0b110,
                "BGEU" => 0b111,
                _ => unreachable!(),
            };
            Ok(encode_b(off, rs2, rs1, f3))
        }
        "LUI" | "AUIPC" => {
            require_ops(ops, 2, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let imm = parse_imm(ops[1], line)?;
            let op = if mnem == "LUI" { 0b0110111 } else { 0b0010111 };
            Ok(encode_u(imm, rd, op))
        }
        "JAL" => {
            if ops.len() == 1 {
                let off = parse_target_offset(ops[0], pc_bytes, labels, line)?;
                Ok(encode_j(off, 1))
            } else {
                require_ops(ops, 2, mnem, line)?;
                let rd = parse_reg(ops[0], line)?;
                let off = parse_target_offset(ops[1], pc_bytes, labels, line)?;
                Ok(encode_j(off, rd))
            }
        }
        "JALR" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)?;
            let rs1 = parse_reg(ops[1], line)?;
            let imm = parse_imm(ops[2], line)?;
            Ok(encode_i(imm, rs1, 0b000, rd, 0b1100111))
        }
        _ => Err(AsmError::Syntax {
            line,
            message: format!("unsupported RV32I instruction `{mnem}`"),
        }),
    }
}

fn encode_rv16i_lite(
    mnem: &str,
    ops: &[&str],
    word_addr: u32,
    labels: &BTreeMap<String, u32>,
    line: usize,
) -> Result<u32, AsmError> {
    // Compact 16-bit encoding: [15:12]=opcode, [11:9]=rd, [8:6]=rs1, [5:0]=imm6/rs2
    match mnem {
        "NOP" => Ok(0x0000),
        "EBREAK" | "HALT" => Ok(0xF000),
        "ADD" | "SUB" | "AND" | "OR" | "XOR" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)? & 0x7;
            let rs1 = parse_reg(ops[1], line)? & 0x7;
            let rs2 = parse_reg(ops[2], line)? & 0x7;
            let op = match mnem {
                "ADD" => 0x1,
                "SUB" => 0x2,
                "AND" => 0x3,
                "OR" => 0x4,
                "XOR" => 0x5,
                _ => unreachable!(),
            };
            Ok((op << 12) | (rd << 9) | (rs1 << 6) | rs2)
        }
        "ADDI" => {
            require_ops(ops, 3, mnem, line)?;
            let rd = parse_reg(ops[0], line)? & 0x7;
            let rs1 = parse_reg(ops[1], line)? & 0x7;
            let imm = (parse_imm(ops[2], line)? as u32) & 0x3F;
            Ok((0x6 << 12) | (rd << 9) | (rs1 << 6) | imm)
        }
        "BEQ" | "BNE" => {
            require_ops(ops, 3, mnem, line)?;
            let rs1 = parse_reg(ops[0], line)? & 0x7;
            let rs2 = parse_reg(ops[1], line)? & 0x7;
            let off_words = if let Some(&target_bytes) = labels.get(ops[2]) {
                ((target_bytes / 2) as i32) - (word_addr as i32)
            } else {
                parse_imm(ops[2], line)?
            };
            let op = if mnem == "BEQ" { 0x8 } else { 0x9 };
            Ok((op << 12) | (rs1 << 9) | (rs2 << 6) | ((off_words as u32) & 0x3F))
        }
        "JMP" | "J" => {
            require_ops(ops, 1, mnem, line)?;
            let target_word = if let Some(&target_bytes) = labels.get(ops[0]) {
                target_bytes / 2
            } else {
                parse_imm(ops[0], line)? as u32
            };
            Ok((0xA << 12) | (target_word & 0x0FFF))
        }
        _ => Err(AsmError::Syntax {
            line,
            message: format!("unsupported RV16I-Lite instruction `{mnem}`"),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_rv32i_core_instructions_and_labels() {
        let src = r#"
start:
    ADDI x1, x0, 5      # 0x00500093
    ADDI x2, x0, 10     # 0x00A00113
    ADD  x3, x1, x2     # 0x002081B3
    SW   x3, 0(x0)      # 0x00302023
    LW   x4, 0(x0)      # 0x00002203
    BEQ  x3, x4, done   # +8 bytes -> 0x00418463
    JAL  x0, start      # -24 bytes -> 0xFE9FF06F
done:
    EBREAK              # 0x00100073
"#;
        let prog = assemble(src, AsmArch::Rv32i).unwrap();
        assert_eq!(prog.words.len(), 8);
        assert_eq!(prog.words[0], 0x0050_0093); // ADDI x1, x0, 5
        assert_eq!(prog.words[1], 0x00A0_0113); // ADDI x2, x0, 10
        assert_eq!(prog.words[2], 0x0020_81B3); // ADD x3, x1, x2
        assert_eq!(prog.words[3], 0x0030_2023); // SW x3, 0(x0)
        assert_eq!(prog.words[4], 0x0000_2203); // LW x4, 0(x0)
        assert_eq!(prog.words[5], 0x0041_8463); // BEQ x3, x4, +8
        assert_eq!(prog.words[6], 0xFE9F_F06F); // JAL x0, -24
        assert_eq!(prog.words[7], 0x0010_0073); // EBREAK
    }

    #[test]
    fn encodes_rv16i_lite_program() {
        let src = r#"
loop:
    ADDI r1, r0, 1
    ADD  r2, r2, r1
    JMP  loop
    HALT
"#;
        let prog = assemble(src, AsmArch::Rv16iLite).unwrap();
        assert_eq!(prog.words.len(), 4);
        assert_eq!(prog.hex_lines[3], "F000");
    }
}
