//! Lightweight golden RV32I reference interpreter and differential lockstep fuzzer.

use serde::{Deserialize, Serialize};

/// Number of 32-bit words in reference instruction and data memories.
pub const RV32_MEM_WORDS: usize = 256;

/// Architectural state of the golden RV32I reference model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rv32RefState {
    pub pc: u32,
    pub regs: [u32; 32],
    pub dmem: [u32; RV32_MEM_WORDS],
    pub imem: [u32; RV32_MEM_WORDS],
    pub halted: bool,
}

/// Register write observed during a single retired instruction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct RegWriteInfo {
    pub rd: u8,
    pub value: u32,
}

/// Data-memory write observed during a single retired instruction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemWriteInfo {
    pub word_addr: u32,
    pub byte_addr: u32,
    pub value: u32,
    pub width_bytes: u8,
}

/// Trace record produced by stepping one instruction.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rv32StepTrace {
    pub pc_before: u32,
    pub pc_after: u32,
    pub insn: u32,
    pub mnemonic: String,
    pub reg_write: Option<RegWriteInfo>,
    pub mem_write: Option<MemWriteInfo>,
    pub halted: bool,
}

/// Optional fault-injection mode for testing the DUT comparator and mismatch reporting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum DutBugMode {
    #[default]
    None,
    /// Flip bit 0 of an ALU result on `bug_cycle` (or first ALU instruction).
    FlipAluLsb,
    /// Ignore a taken conditional branch on `bug_cycle` (or first taken branch).
    SkipBranch,
    /// Corrupt a store word address by +4 bytes on `bug_cycle` (or first store).
    WrongStoreOffset,
    /// Advance PC by +8 instead of +4 on `bug_cycle` (or cycle 0).
    CorruptPcStep,
}

/// Exact mismatch report emitted by [`run_lockstep_fuzz`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LockstepMismatch {
    pub cycle: u64,
    pub pc: u32,
    pub insn_word: u32,
    pub insn_hex: String,
    pub mnemonic: String,
    pub field: String,
    pub expected_hex: String,
    pub actual_hex: String,
    pub expected_pc: u32,
    pub actual_pc: u32,
    pub expected_reg_write: Option<RegWriteInfo>,
    pub actual_reg_write: Option<RegWriteInfo>,
    pub expected_mem_write: Option<MemWriteInfo>,
    pub actual_mem_write: Option<MemWriteInfo>,
    pub expected_regs: [u32; 32],
    pub actual_regs: [u32; 32],
    pub message: String,
}

/// Summary report returned by [`run_lockstep_fuzz`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LockstepFuzzReport {
    pub passed: bool,
    pub cycles_run: u64,
    pub max_cycles: u64,
    pub halted: bool,
    pub final_pc: u32,
    pub final_regs: [u32; 32],
    pub bug_mode: DutBugMode,
    pub mismatch: Option<LockstepMismatch>,
    pub summary: String,
}

impl Default for Rv32RefState {
    fn default() -> Self {
        Self {
            pc: 0,
            regs: [0; 32],
            dmem: [0; RV32_MEM_WORDS],
            imem: [0; RV32_MEM_WORDS],
            halted: false,
        }
    }
}

#[inline]
fn sign_extend(val: u32, bits: u32) -> i32 {
    let shift = 32 - bits;
    ((val << shift) as i32) >> shift
}

#[inline]
fn imm_i(insn: u32) -> i32 {
    sign_extend(insn >> 20, 12)
}

#[inline]
fn imm_s(insn: u32) -> i32 {
    let raw = (((insn >> 25) & 0x7F) << 5) | ((insn >> 7) & 0x1F);
    sign_extend(raw, 12)
}

#[inline]
fn imm_b(insn: u32) -> i32 {
    let raw = (((insn >> 31) & 0x1) << 12)
        | (((insn >> 7) & 0x1) << 11)
        | (((insn >> 25) & 0x3F) << 5)
        | (((insn >> 8) & 0xF) << 1);
    sign_extend(raw, 13)
}

#[inline]
fn imm_u(insn: u32) -> i32 {
    (insn & 0xFFFF_F000) as i32
}

#[inline]
fn imm_j(insn: u32) -> i32 {
    let raw = (((insn >> 31) & 0x1) << 20)
        | (((insn >> 12) & 0xFF) << 12)
        | (((insn >> 20) & 0x1) << 11)
        | (((insn >> 21) & 0x3FF) << 1);
    sign_extend(raw, 21)
}

fn reg_name(r: u32) -> &'static str {
    match r & 0x1F {
        0 => "x0",
        1 => "x1",
        2 => "x2",
        3 => "x3",
        4 => "x4",
        5 => "x5",
        6 => "x6",
        7 => "x7",
        8 => "x8",
        9 => "x9",
        10 => "x10",
        11 => "x11",
        12 => "x12",
        13 => "x13",
        14 => "x14",
        15 => "x15",
        16 => "x16",
        17 => "x17",
        18 => "x18",
        19 => "x19",
        20 => "x20",
        21 => "x21",
        22 => "x22",
        23 => "x23",
        24 => "x24",
        25 => "x25",
        26 => "x26",
        27 => "x27",
        28 => "x28",
        29 => "x29",
        30 => "x30",
        _ => "x31",
    }
}

/// Produce a concise mnemonic disassembly for an RV32I instruction word.
pub fn decode_mnemonic(insn: u32) -> String {
    if insn == 0x0000_0013 {
        return "NOP".to_string();
    }
    if insn == 0x0010_0073 {
        return "EBREAK".to_string();
    }
    if insn == 0x0000_0073 {
        return "ECALL".to_string();
    }

    let opcode = insn & 0x7F;
    let rd = (insn >> 7) & 0x1F;
    let funct3 = (insn >> 12) & 0x7;
    let rs1 = (insn >> 15) & 0x1F;
    let rs2 = (insn >> 20) & 0x1F;
    let funct7 = (insn >> 25) & 0x7F;

    match opcode {
        0b0110111 => format!("LUI {}, 0x{:X}", reg_name(rd), insn >> 12),
        0b0010111 => format!("AUIPC {}, 0x{:X}", reg_name(rd), insn >> 12),
        0b1101111 => format!("JAL {}, {:+}", reg_name(rd), imm_j(insn)),
        0b1100111 => format!("JALR {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
        0b1100011 => {
            let op = match funct3 {
                0b000 => "BEQ",
                0b001 => "BNE",
                0b100 => "BLT",
                0b101 => "BGE",
                0b110 => "BLTU",
                0b111 => "BGEU",
                _ => "B?",
            };
            format!("{op} {}, {}, {:+}", reg_name(rs1), reg_name(rs2), imm_b(insn))
        }
        0b0000011 => {
            let op = match funct3 {
                0b000 => "LB",
                0b001 => "LH",
                0b010 => "LW",
                0b100 => "LBU",
                0b101 => "LHU",
                _ => "L?",
            };
            format!("{op} {}, {}({})", reg_name(rd), imm_i(insn), reg_name(rs1))
        }
        0b0100011 => {
            let op = match funct3 {
                0b000 => "SB",
                0b001 => "SH",
                0b010 => "SW",
                _ => "S?",
            };
            format!("{op} {}, {}({})", reg_name(rs2), imm_s(insn), reg_name(rs1))
        }
        0b0010011 => {
            let shamt = (insn >> 20) & 0x1F;
            match (funct3, funct7) {
                (0b000, _) => format!("ADDI {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b010, _) => format!("SLTI {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b011, _) => format!("SLTIU {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b100, _) => format!("XORI {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b110, _) => format!("ORI {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b111, _) => format!("ANDI {}, {}, {}", reg_name(rd), reg_name(rs1), imm_i(insn)),
                (0b001, 0b0000000) => format!("SLLI {}, {}, {}", reg_name(rd), reg_name(rs1), shamt),
                (0b101, 0b0000000) => format!("SRLI {}, {}, {}", reg_name(rd), reg_name(rs1), shamt),
                (0b101, 0b0100000) => format!("SRAI {}, {}, {}", reg_name(rd), reg_name(rs1), shamt),
                _ => format!("OP-IMM 0x{insn:08X}"),
            }
        }
        0b0110011 => {
            let op = match (funct3, funct7) {
                (0b000, 0b0000000) => "ADD",
                (0b000, 0b0100000) => "SUB",
                (0b001, 0b0000000) => "SLL",
                (0b010, 0b0000000) => "SLT",
                (0b011, 0b0000000) => "SLTU",
                (0b100, 0b0000000) => "XOR",
                (0b101, 0b0000000) => "SRL",
                (0b101, 0b0100000) => "SRA",
                (0b110, 0b0000000) => "OR",
                (0b111, 0b0000000) => "AND",
                _ => "R?",
            };
            format!("{op} {}, {}, {}", reg_name(rd), reg_name(rs1), reg_name(rs2))
        }
        0b0001111 => "FENCE".to_string(),
        0b1110011 => format!("SYSTEM 0x{insn:08X}"),
        _ => format!("UNKNOWN 0x{insn:08X}"),
    }
}

impl Rv32RefState {
    /// Construct a fresh reference state loaded with `program` starting at word 0.
    pub fn from_program(program: &[u32]) -> Self {
        let mut state = Self::default();
        let len = program.len().min(RV32_MEM_WORDS);
        state.imem[..len].copy_from_slice(&program[..len]);
        state
    }

    /// Reset PC, registers, data memory, and halted flag while preserving `imem`.
    pub fn reset(&mut self) {
        self.pc = 0;
        self.regs = [0; 32];
        self.dmem = [0; RV32_MEM_WORDS];
        self.halted = false;
    }

    fn read_dmem_word(&self, byte_addr: u32) -> u32 {
        let idx = ((byte_addr >> 2) as usize) % RV32_MEM_WORDS;
        self.dmem[idx]
    }

    fn write_dmem_byte(&mut self, byte_addr: u32, byte: u8) -> (u32, u32) {
        let idx = ((byte_addr >> 2) as usize) % RV32_MEM_WORDS;
        let lane = (byte_addr & 0x3) * 8;
        let mask = !(0xFFu32 << lane);
        self.dmem[idx] = (self.dmem[idx] & mask) | (u32::from(byte) << lane);
        (idx as u32, self.dmem[idx])
    }

    /// Execute exactly one RV32I instruction at `self.pc`.
    pub fn step_one(&mut self) -> Rv32StepTrace {
        let pc_before = self.pc;
        if self.halted {
            return Rv32StepTrace {
                pc_before,
                pc_after: pc_before,
                insn: 0,
                mnemonic: "HALTED".to_string(),
                reg_write: None,
                mem_write: None,
                halted: true,
            };
        }

        let word_idx = ((pc_before >> 2) as usize) % RV32_MEM_WORDS;
        let insn = self.imem[word_idx];
        let mnemonic = decode_mnemonic(insn);

        let opcode = insn & 0x7F;
        let rd = ((insn >> 7) & 0x1F) as usize;
        let funct3 = (insn >> 12) & 0x7;
        let rs1 = ((insn >> 15) & 0x1F) as usize;
        let rs2 = ((insn >> 20) & 0x1F) as usize;
        let funct7 = (insn >> 25) & 0x7F;

        let rs1_val = self.regs[rs1];
        let rs2_val = self.regs[rs2];

        let mut next_pc = pc_before.wrapping_add(4);
        let mut reg_write = None;
        let mut mem_write = None;

        let write_reg = |regs: &mut [u32; 32], reg_write: &mut Option<RegWriteInfo>, r: usize, v: u32| {
            if r != 0 {
                regs[r] = v;
                *reg_write = Some(RegWriteInfo { rd: r as u8, value: v });
            }
        };

        match opcode {
            0b0110111 => {
                // LUI
                write_reg(&mut self.regs, &mut reg_write, rd, imm_u(insn) as u32);
            }
            0b0010111 => {
                // AUIPC
                let val = pc_before.wrapping_add(imm_u(insn) as u32);
                write_reg(&mut self.regs, &mut reg_write, rd, val);
            }
            0b1101111 => {
                // JAL
                let ret = pc_before.wrapping_add(4);
                next_pc = pc_before.wrapping_add(imm_j(insn) as u32);
                write_reg(&mut self.regs, &mut reg_write, rd, ret);
            }
            0b1100111 => {
                // JALR
                let ret = pc_before.wrapping_add(4);
                next_pc = rs1_val.wrapping_add(imm_i(insn) as u32) & !1;
                write_reg(&mut self.regs, &mut reg_write, rd, ret);
            }
            0b1100011 => {
                // BRANCH
                let taken = match funct3 {
                    0b000 => rs1_val == rs2_val,
                    0b001 => rs1_val != rs2_val,
                    0b100 => (rs1_val as i32) < (rs2_val as i32),
                    0b101 => (rs1_val as i32) >= (rs2_val as i32),
                    0b110 => rs1_val < rs2_val,
                    0b111 => rs1_val >= rs2_val,
                    _ => false,
                };
                if taken {
                    next_pc = pc_before.wrapping_add(imm_b(insn) as u32);
                }
            }
            0b0000011 => {
                // LOAD
                let addr = rs1_val.wrapping_add(imm_i(insn) as u32);
                let word = self.read_dmem_word(addr);
                let lane = (addr & 0x3) * 8;
                let val = match funct3 {
                    0b000 => sign_extend((word >> lane) & 0xFF, 8) as u32, // LB
                    0b001 => {
                        let hw = if (addr & 0x2) != 0 { word >> 16 } else { word } & 0xFFFF;
                        sign_extend(hw, 16) as u32 // LH
                    }
                    0b010 => word, // LW
                    0b100 => (word >> lane) & 0xFF, // LBU
                    0b101 => (if (addr & 0x2) != 0 { word >> 16 } else { word }) & 0xFFFF, // LHU
                    _ => word,
                };
                write_reg(&mut self.regs, &mut reg_write, rd, val);
            }
            0b0100011 => {
                // STORE
                let addr = rs1_val.wrapping_add(imm_s(insn) as u32);
                match funct3 {
                    0b000 => {
                        let (word_addr, val) = self.write_dmem_byte(addr, rs2_val as u8);
                        mem_write = Some(MemWriteInfo {
                            word_addr,
                            byte_addr: addr,
                            value: val,
                            width_bytes: 1,
                        });
                    }
                    0b001 => {
                        let aligned = addr & !1;
                        self.write_dmem_byte(aligned, rs2_val as u8);
                        let (word_addr, val) =
                            self.write_dmem_byte(aligned.wrapping_add(1), (rs2_val >> 8) as u8);
                        mem_write = Some(MemWriteInfo {
                            word_addr,
                            byte_addr: addr,
                            value: val,
                            width_bytes: 2,
                        });
                    }
                    0b010 => {
                        let word_idx = ((addr >> 2) as usize) % RV32_MEM_WORDS;
                        self.dmem[word_idx] = rs2_val;
                        mem_write = Some(MemWriteInfo {
                            word_addr: word_idx as u32,
                            byte_addr: addr,
                            value: rs2_val,
                            width_bytes: 4,
                        });
                    }
                    _ => {}
                }
            }
            0b0010011 => {
                // OP-IMM
                let imm = imm_i(insn);
                let shamt = (insn >> 20) & 0x1F;
                let res = match (funct3, funct7) {
                    (0b000, _) => rs1_val.wrapping_add(imm as u32),
                    (0b010, _) => u32::from((rs1_val as i32) < imm),
                    (0b011, _) => u32::from(rs1_val < (imm as u32)),
                    (0b100, _) => rs1_val ^ (imm as u32),
                    (0b110, _) => rs1_val | (imm as u32),
                    (0b111, _) => rs1_val & (imm as u32),
                    (0b001, 0b0000000) => rs1_val << shamt,
                    (0b101, 0b0000000) => rs1_val >> shamt,
                    (0b101, 0b0100000) => ((rs1_val as i32) >> shamt) as u32,
                    _ => 0,
                };
                write_reg(&mut self.regs, &mut reg_write, rd, res);
            }
            0b0110011 => {
                // OP
                let shamt = rs2_val & 0x1F;
                let res = match (funct3, funct7) {
                    (0b000, 0b0000000) => rs1_val.wrapping_add(rs2_val),
                    (0b000, 0b0100000) => rs1_val.wrapping_sub(rs2_val),
                    (0b001, 0b0000000) => rs1_val << shamt,
                    (0b010, 0b0000000) => u32::from((rs1_val as i32) < (rs2_val as i32)),
                    (0b011, 0b0000000) => u32::from(rs1_val < rs2_val),
                    (0b100, 0b0000000) => rs1_val ^ rs2_val,
                    (0b101, 0b0000000) => rs1_val >> shamt,
                    (0b101, 0b0100000) => ((rs1_val as i32) >> shamt) as u32,
                    (0b110, 0b0000000) => rs1_val | rs2_val,
                    (0b111, 0b0000000) => rs1_val & rs2_val,
                    _ => 0,
                };
                write_reg(&mut self.regs, &mut reg_write, rd, res);
            }
            0b0001111 => {
                // FENCE -> NOP
            }
            0b1110011 => {
                // EBREAK / ECALL halt the reference model
                self.halted = true;
                next_pc = pc_before;
            }
            _ => {
                self.halted = true;
                next_pc = pc_before;
            }
        }

        self.regs[0] = 0;
        self.pc = next_pc;

        Rv32StepTrace {
            pc_before,
            pc_after: self.pc,
            insn,
            mnemonic,
            reg_write,
            mem_write,
            halted: self.halted,
        }
    }
}

fn step_dut_with_bug(
    dut: &mut Rv32RefState,
    cycle: u64,
    bug_mode: DutBugMode,
    bug_cycle: Option<u64>,
    bug_fired: &mut bool,
) -> Rv32StepTrace {
    let mut trace = dut.step_one();
    if *bug_fired || bug_mode == DutBugMode::None {
        return trace;
    }

    let should_fire_here = match bug_cycle {
        Some(target) => cycle == target,
        None => true,
    };
    if !should_fire_here {
        return trace;
    }

    let opcode = trace.insn & 0x7F;
    match bug_mode {
        DutBugMode::None => {}
        DutBugMode::FlipAluLsb => {
            if matches!(opcode, 0b0010011 | 0b0110011) {
                if let Some(ref mut rw) = trace.reg_write {
                    rw.value ^= 1;
                    dut.regs[rw.rd as usize] = rw.value;
                    *bug_fired = true;
                }
            }
        }
        DutBugMode::SkipBranch => {
            if opcode == 0b1100011 && trace.pc_after != trace.pc_before.wrapping_add(4) {
                dut.pc = trace.pc_before.wrapping_add(4);
                trace.pc_after = dut.pc;
                *bug_fired = true;
            }
        }
        DutBugMode::WrongStoreOffset => {
            if opcode == 0b0100011 {
                if let Some(ref mut mw) = trace.mem_write {
                    mw.byte_addr = mw.byte_addr.wrapping_add(4);
                    mw.word_addr = ((mw.byte_addr >> 2) as usize % RV32_MEM_WORDS) as u32;
                    *bug_fired = true;
                }
            }
        }
        DutBugMode::CorruptPcStep => {
            if !trace.halted {
                dut.pc = trace.pc_after.wrapping_add(4);
                trace.pc_after = dut.pc;
                *bug_fired = true;
            }
        }
    }
    trace
}

/// Compare golden RV32I reference model against a DUT execution model cycle-by-cycle.
///
/// Pass `bug_mode != DutBugMode::None` to verify differential mismatch detection reports
/// the exact cycle, offending instruction hex/mnemonic, and expected vs actual state.
pub fn run_lockstep_fuzz(
    program: &[u32],
    max_cycles: u64,
    bug_mode: DutBugMode,
    bug_cycle: Option<u64>,
) -> LockstepFuzzReport {
    let mut golden = Rv32RefState::from_program(program);
    let mut dut = Rv32RefState::from_program(program);
    let mut bug_fired = false;
    let limit = max_cycles.max(1);

    for cycle in 0..limit {
        let g = golden.step_one();
        let d = step_dut_with_bug(&mut dut, cycle, bug_mode, bug_cycle, &mut bug_fired);

        let mismatch_detail = if g.reg_write != d.reg_write {
            let field = match (g.reg_write, d.reg_write) {
                (Some(gr), _) => format!("reg[x{}]", gr.rd),
                (_, Some(dr)) => format!("reg[x{}]", dr.rd),
                _ => "reg".to_string(),
            };
            let exp = g
                .reg_write
                .map(|r| format!("x{}=0x{:08X}", r.rd, r.value))
                .unwrap_or_else(|| "none".to_string());
            let act = d
                .reg_write
                .map(|r| format!("x{}=0x{:08X}", r.rd, r.value))
                .unwrap_or_else(|| "none".to_string());
            Some((field, exp, act))
        } else if g.mem_write != d.mem_write {
            let addr = g
                .mem_write
                .or(d.mem_write)
                .map(|m| m.byte_addr)
                .unwrap_or(0);
            let exp = g
                .mem_write
                .map(|m| format!("@0x{:04X}=0x{:08X}", m.byte_addr, m.value))
                .unwrap_or_else(|| "none".to_string());
            let act = d
                .mem_write
                .map(|m| format!("@0x{:04X}=0x{:08X}", m.byte_addr, m.value))
                .unwrap_or_else(|| "none".to_string());
            Some((format!("dmem[0x{addr:04X}]"), exp, act))
        } else if g.pc_after != d.pc_after {
            Some((
                "pc".to_string(),
                format!("0x{:08X}", g.pc_after),
                format!("0x{:08X}", d.pc_after),
            ))
        } else if g.halted != d.halted {
            Some((
                "halted".to_string(),
                g.halted.to_string(),
                d.halted.to_string(),
            ))
        } else {
            None
        };

        if let Some((field, expected_hex, actual_hex)) = mismatch_detail {
            let insn_hex = format!("0x{:08X}", g.insn);
            let message = format!(
                "FAIL @ cycle {cycle} (PC=0x{:08X}, {insn_hex} {}): {field} expected {expected_hex}, got {actual_hex}",
                g.pc_before, g.mnemonic
            );
            return LockstepFuzzReport {
                passed: false,
                cycles_run: cycle + 1,
                max_cycles: limit,
                halted: g.halted,
                final_pc: golden.pc,
                final_regs: golden.regs,
                bug_mode,
                mismatch: Some(LockstepMismatch {
                    cycle,
                    pc: g.pc_before,
                    insn_word: g.insn,
                    insn_hex,
                    mnemonic: g.mnemonic,
                    field,
                    expected_hex,
                    actual_hex,
                    expected_pc: g.pc_after,
                    actual_pc: d.pc_after,
                    expected_reg_write: g.reg_write,
                    actual_reg_write: d.reg_write,
                    expected_mem_write: g.mem_write,
                    actual_mem_write: d.mem_write,
                    expected_regs: golden.regs,
                    actual_regs: dut.regs,
                    message: message.clone(),
                }),
                summary: message,
            };
        }

        if golden.halted {
            let summary = format!(
                "PASS: {} cycles retired cleanly (halted @ PC=0x{:08X})",
                cycle + 1,
                golden.pc
            );
            return LockstepFuzzReport {
                passed: true,
                cycles_run: cycle + 1,
                max_cycles: limit,
                halted: true,
                final_pc: golden.pc,
                final_regs: golden.regs,
                bug_mode,
                mismatch: None,
                summary,
            };
        }
    }

    let summary = format!(
        "PASS: {limit} cycles retired cleanly (PC=0x{:08X})",
        golden.pc
    );
    LockstepFuzzReport {
        passed: true,
        cycles_run: limit,
        max_cycles: limit,
        halted: golden.halted,
        final_pc: golden.pc,
        final_regs: golden.regs,
        bug_mode,
        mismatch: None,
        summary,
    }
}

/// Built-in default RV32I verification program covering ALU, memory, branches, jumps, and EBREAK.
pub const DEFAULT_LOCKSTEP_SMOKE_ASM: &str = r#"
    LUI   x10, 0x1
    AUIPC x11, 0x0
    ADDI  x1, x0, 15
    ADDI  x2, x0, 7
    ADD   x3, x1, x2
    SUB   x4, x1, x2
    SW    x3, 0(x0)
    LW    x5, 0(x0)
    BEQ   x3, x5, eq_ok
    ADDI  x9, x0, 99
eq_ok:
    BNE   x1, x2, call_fn
    ADDI  x9, x0, 88
call_fn:
    JAL   x1, helper
    JAL   x0, done
helper:
    ADDI  x6, x4, 4
    JALR  x0, x1, 0
done:
    EBREAK
"#;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{assemble, AsmArch};

    #[test]
    fn golden_ref_executes_full_rv32i_program() {
        let prog = assemble(DEFAULT_LOCKSTEP_SMOKE_ASM, AsmArch::Rv32i).unwrap();
        let report = run_lockstep_fuzz(&prog.words, 64, DutBugMode::None, None);
        assert!(report.passed, "unexpected failure: {}", report.summary);
        assert!(report.halted);
        assert_eq!(report.final_regs[0], 0);
        assert_eq!(report.final_regs[10], 0x1000); // LUI x10, 1
        assert_eq!(report.final_regs[11], 0x0004); // AUIPC x11, 0 at PC=4
        assert_eq!(report.final_regs[3], 22); // 15 + 7
        assert_eq!(report.final_regs[4], 8); // 15 - 7
        assert_eq!(report.final_regs[5], 22); // LW from SW
        assert_eq!(report.final_regs[6], 12); // helper: x4 + 4
        assert_eq!(report.final_regs[9], 0); // skipped both error pads via BEQ & BNE
        assert_eq!(report.cycles_run, 15);
    }

    #[test]
    fn lockstep_fuzzer_detects_alu_bug_with_exact_cycle_and_insn() {
        let src = r#"
            ADDI x1, x0, 5
            ADDI x2, x0, 10
            ADD  x3, x1, x2
            EBREAK
        "#;
        let prog = assemble(src, AsmArch::Rv32i).unwrap();
        let report = run_lockstep_fuzz(&prog.words, 32, DutBugMode::FlipAluLsb, Some(2));
        assert!(!report.passed);
        let mm = report.mismatch.expect("expected mismatch details");
        assert_eq!(mm.cycle, 2);
        assert_eq!(mm.pc, 8);
        assert_eq!(mm.insn_word, prog.words[2]);
        assert_eq!(mm.insn_hex, "0x002081B3");
        assert!(mm.mnemonic.starts_with("ADD"));
        assert_eq!(mm.field, "reg[x3]");
        assert_eq!(mm.expected_hex, "x3=0x0000000F");
        assert_eq!(mm.actual_hex, "x3=0x0000000E");
        assert_eq!(mm.expected_regs[3], 15);
        assert_eq!(mm.actual_regs[3], 14);
    }

    #[test]
    fn lockstep_fuzzer_detects_branch_store_and_pc_bugs() {
        let prog = assemble(DEFAULT_LOCKSTEP_SMOKE_ASM, AsmArch::Rv32i).unwrap();

        let branch_rep = run_lockstep_fuzz(&prog.words, 64, DutBugMode::SkipBranch, None);
        assert!(!branch_rep.passed);
        let bmm = branch_rep.mismatch.unwrap();
        assert_eq!(bmm.field, "pc");
        assert!(bmm.mnemonic.starts_with("BEQ"));

        let store_rep = run_lockstep_fuzz(&prog.words, 64, DutBugMode::WrongStoreOffset, None);
        assert!(!store_rep.passed);
        let smm = store_rep.mismatch.unwrap();
        assert!(smm.field.starts_with("dmem["));
        assert!(smm.mnemonic.starts_with("SW"));

        let pc_rep = run_lockstep_fuzz(&prog.words, 64, DutBugMode::CorruptPcStep, Some(1));
        assert!(!pc_rep.passed);
        let pmm = pc_rep.mismatch.unwrap();
        assert_eq!(pmm.cycle, 1);
        assert_eq!(pmm.field, "pc");
    }

    #[test]
    fn decode_mnemonic_handles_rv32i_formats() {
        let prog = assemble(
            "LUI x1, 0x12\nADDI x2, x1, -4\nSW x2, 8(x0)\nLW x3, 8(x0)\nJAL x0, 0\nEBREAK",
            AsmArch::Rv32i,
        )
        .unwrap();
        assert_eq!(decode_mnemonic(prog.words[0]), "LUI x1, 0x12");
        assert_eq!(decode_mnemonic(prog.words[1]), "ADDI x2, x1, -4");
        assert_eq!(decode_mnemonic(prog.words[2]), "SW x2, 8(x0)");
        assert_eq!(decode_mnemonic(prog.words[3]), "LW x3, 8(x0)");
        assert_eq!(decode_mnemonic(prog.words[4]), "JAL x0, +0");
        assert_eq!(decode_mnemonic(prog.words[5]), "EBREAK");
    }
}
