use openfpga_hw::{
    decode_frame, encode_frame, status_flags, ByteStream, ClockControl, DeviceTelemetryFrame,
    HostInputFrame, Packet,
};
use openfpga_wave::evaluate_hdl_combinational_point;
use openfpga_xdc::{DrcReport, PinDirection};
use std::collections::{HashMap, VecDeque};
use std::io;
use std::sync::{Arc, Mutex};
use std::time::Instant;

/// Shared context synchronizing [`MockHilDeviceStream`] with the active IDE project & DRC.
#[derive(Debug, Clone, Default)]
pub struct MockProjectContext {
    pub has_design: bool,
    pub top_module: String,
    pub hdl_source: String,
    pub file_ext: String,
    pub input_port_bits: Vec<(String, u8)>,
    pub output_port_bits: Vec<(String, u8)>,
    pub mapped_output_bits: u16,
    pub generation: u64,
}

impl MockProjectContext {
    pub fn from_drc(
        drc: Option<&DrcReport>,
        top_module: &str,
        hdl_source: &str,
        file_ext: &str,
        generation: u64,
    ) -> Self {
        let mut mapped_output_bits = 0u16;
        let mut input_port_bits = Vec::new();
        let mut output_port_bits = Vec::new();
        let has_design = !top_module.trim().is_empty() && drc.is_some();
        if let Some(report) = drc {
            for b in &report.bindings {
                if let Some(bit) = b.bit_index {
                    if bit < 16 {
                        if b.direction == PinDirection::Input {
                            input_port_bits.push((b.port_name.clone(), bit));
                        } else if b.direction == PinDirection::Output {
                            output_port_bits.push((b.port_name.clone(), bit));
                            mapped_output_bits |= 1u16 << bit;
                        }
                    }
                }
            }
            for out in &report.auto_telemetry_outputs {
                if out.bit_index < 16 {
                    mapped_output_bits |= 1u16 << out.bit_index;
                }
            }
        }
        Self {
            has_design,
            top_module: top_module.to_string(),
            hdl_source: hdl_source.to_string(),
            file_ext: file_ext.to_string(),
            input_port_bits,
            output_port_bits,
            mapped_output_bits,
            generation,
        }
    }
}

/// In-memory 60 FPS Virtual Z7-20 hardware simulator implementing [`ByteStream`]
/// so the desktop UI can be exercised end-to-end without physical hardware.
pub struct MockHilDeviceStream {
    rx_buf: Vec<u8>,
    tx_queue: VecDeque<u8>,
    virtual_inputs: u16,
    clock_control: ClockControl,
    sim_cycles: u64,
    chaser_phase: u8,
    telem_seq: u16,
    last_tick: Instant,
    context: Arc<Mutex<MockProjectContext>>,
    seen_generation: u64,
}

impl MockHilDeviceStream {
    pub fn new(context: Arc<Mutex<MockProjectContext>>) -> Self {
        let seen_generation = context.lock().map(|c| c.generation).unwrap_or(0);
        Self {
            rx_buf: Vec::with_capacity(128),
            tx_queue: VecDeque::with_capacity(256),
            virtual_inputs: 0,
            clock_control: ClockControl::Run,
            sim_cycles: 0,
            chaser_phase: 0,
            telem_seq: 0,
            last_tick: Instant::now(),
            context,
            seen_generation,
        }
    }

    fn handle_packet(&mut self, pkt: Packet) {
        match pkt {
            Packet::HostInputFrame(HostInputFrame {
                virtual_inputs_mask,
                clock_control,
                ..
            }) => {
                self.virtual_inputs = virtual_inputs_mask;
                self.clock_control = clock_control;
                if clock_control == ClockControl::Reset {
                    self.sim_cycles = 0;
                    self.chaser_phase = 0;
                } else if clock_control == ClockControl::SingleStep {
                    self.sim_cycles = self.sim_cycles.wrapping_add(1);
                    self.chaser_phase = (self.chaser_phase + 1) & 0x03;
                }
            }
            Packet::Ping { seq } => {
                let pong = encode_frame(&Packet::Pong {
                    seq,
                    firmware_version: (0, 1, 0),
                    board_id: openfpga_hw::BOARD_ID_Z720_ESP32S3.to_string(),
                });
                self.tx_queue.extend(pong);
            }
            _ => {}
        }
    }

    fn step_and_enqueue_telemetry(&mut self) {
        if self.last_tick.elapsed().as_millis() < 16 {
            return;
        }
        self.last_tick = Instant::now();

        let ctx = self
            .context
            .lock()
            .map(|c| c.clone())
            .unwrap_or_default();

        if ctx.generation != self.seen_generation {
            self.seen_generation = ctx.generation;
            self.sim_cycles = 0;
            self.chaser_phase = 0;
            self.virtual_inputs = 0;
        }

        let outputs_mask = if !ctx.has_design || ctx.mapped_output_bits == 0 {
            0u16
        } else {
            if self.clock_control == ClockControl::Run {
                self.sim_cycles = self.sim_cycles.wrapping_add(16_667);
                if (self.telem_seq % 10) == 0 {
                    self.chaser_phase = (self.chaser_phase + 1) & 0x03;
                }
            }

            let btn_bits = (self.virtual_inputs >> 2) & 0x0F;
            let mut raw = if ctx.top_module == "z720_blinky" {
                let chaser_bit = 1u16 << self.chaser_phase;
                let mut m: u16 = chaser_bit | btn_bits;
                if (self.virtual_inputs & (1 << 0)) != 0 {
                    m |= (1 << 5) | (1 << 6);
                } else {
                    m |= 1 << 4;
                }
                if (self.virtual_inputs & (1 << 1)) != 0 {
                    m |= 1 << 8;
                }
                m
            } else if !ctx.hdl_source.trim().is_empty() && !ctx.output_port_bits.is_empty() {
                let mut inputs = HashMap::new();
                for (port_name, bit_idx) in &ctx.input_port_bits {
                    let v = ((self.virtual_inputs >> bit_idx) & 1) as u32;
                    inputs.insert(port_name.clone(), v);
                }
                let evaluated = evaluate_hdl_combinational_point(
                    &ctx.hdl_source,
                    &ctx.file_ext,
                    &inputs,
                );
                let mut hdl_out = 0u16;
                let mut matched_any = false;
                for (port_name, bit_idx) in &ctx.output_port_bits {
                    if let Some(&v) = evaluated
                        .get(port_name)
                        .or_else(|| evaluated.get(&port_name.to_ascii_lowercase()))
                    {
                        matched_any = true;
                        if (v & 1) == 1 {
                            hdl_out |= 1u16 << bit_idx;
                        }
                    }
                }
                if matched_any {
                    hdl_out
                } else {
                    let sw0_bit = self.virtual_inputs & 1;
                    let sw1_bit = (self.virtual_inputs >> 1) & 1;
                    btn_bits | sw0_bit | (sw1_bit << 1) | (sw0_bit << 5) | (sw1_bit << 8)
                }
            } else {
                // Non-blinky fallback when no HDL source is loaded
                let sw0_bit = self.virtual_inputs & 1;
                let sw1_bit = (self.virtual_inputs >> 1) & 1;
                btn_bits | sw0_bit | (sw1_bit << 1) | (sw0_bit << 5) | (sw1_bit << 8)
            };

            raw &= ctx.mapped_output_bits;
            raw
        };

        self.telem_seq = self.telem_seq.wrapping_add(1);
        let frame = DeviceTelemetryFrame {
            seq: self.telem_seq,
            outputs_mask,
            physical_inputs_mask: 0,
            sim_cycles: self.sim_cycles,
            status_flags: if ctx.has_design && self.clock_control == ClockControl::Run {
                status_flags::RUNNING
            } else {
                0
            },
        };
        self.tx_queue
            .extend(encode_frame(&Packet::DeviceTelemetryFrame(frame)));
    }
}

impl ByteStream for MockHilDeviceStream {
    fn read_chunk(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.step_and_enqueue_telemetry();
        if self.tx_queue.is_empty() {
            return Err(io::Error::new(io::ErrorKind::TimedOut, "no mock telemetry"));
        }
        let mut count = 0;
        while count < buf.len() {
            let Some(b) = self.tx_queue.pop_front() else {
                break;
            };
            buf[count] = b;
            count += 1;
        }
        Ok(count)
    }

    fn write_all_bytes(&mut self, data: &[u8]) -> io::Result<()> {
        for &b in data {
            if b == 0x00 {
                if !self.rx_buf.is_empty() {
                    if let Ok(pkt) = decode_frame(&self.rx_buf) {
                        self.handle_packet(pkt);
                    }
                    self.rx_buf.clear();
                }
            } else {
                self.rx_buf.push(b);
            }
        }
        Ok(())
    }

    fn flush_bytes(&mut self) -> io::Result<()> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use openfpga_xdc::validate_xdc;

    #[test]
    fn mock_hil_evaluates_vhdl_and_gate_on_ld0() {
        let xdc = "\
set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { a }];
set_property -dict { PACKAGE_PIN M19 IOSTANDARD LVCMOS33 } [get_ports { b }];
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { c }];
";
        let vhd = "\
library ieee;
use ieee.std_logic_1164.all;
entity my_counter is
    port (a : in std_logic; b : in std_logic; c : out std_logic);
end entity;
architecture rtl of my_counter is
begin
    c <= a and b;
end architecture;
";
        let drc = validate_xdc(xdc).unwrap();
        let ctx = Arc::new(Mutex::new(MockProjectContext::from_drc(
            Some(&drc),
            "my_counter",
            vhd,
            "vhd",
            1,
        )));
        let mut stream = MockHilDeviceStream::new(ctx);

        // a=1, b=0 -> c=0
        stream.handle_packet(Packet::HostInputFrame(HostInputFrame {
            seq: 1,
            virtual_inputs_mask: 0b01,
            clock_control: ClockControl::Run,
            target_hz: 1_000_000,
        }));
        stream.last_tick = Instant::now() - std::time::Duration::from_millis(25);
        stream.step_and_enqueue_telemetry();
        let raw1: Vec<u8> = stream.tx_queue.drain(..).take_while(|&b| b != 0).collect();
        let Packet::DeviceTelemetryFrame(f1) = decode_frame(&raw1).unwrap() else {
            panic!("expected telemetry frame");
        };
        assert_eq!(f1.outputs_mask & 1, 0);

        // a=1, b=1 -> c=1 (LD0 high)
        stream.handle_packet(Packet::HostInputFrame(HostInputFrame {
            seq: 2,
            virtual_inputs_mask: 0b11,
            clock_control: ClockControl::Run,
            target_hz: 1_000_000,
        }));
        stream.last_tick = Instant::now() - std::time::Duration::from_millis(25);
        stream.step_and_enqueue_telemetry();
        let raw2: Vec<u8> = stream.tx_queue.drain(..).take_while(|&b| b != 0).collect();
        let Packet::DeviceTelemetryFrame(f2) = decode_frame(&raw2).unwrap() else {
            panic!("expected telemetry frame");
        };
        assert_eq!(f2.outputs_mask & 1, 1);
    }
}
