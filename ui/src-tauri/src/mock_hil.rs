use openfpga_hw::{
    decode_frame, encode_frame, status_flags, ByteStream, ClockControl, DeviceTelemetryFrame,
    HostInputFrame, Packet,
};
use openfpga_xdc::DrcReport;
use std::collections::VecDeque;
use std::io;
use std::sync::{Arc, Mutex};
use std::time::Instant;

/// Shared context synchronizing [`MockHilDeviceStream`] with the active IDE project & DRC.
#[derive(Debug, Clone, Default)]
pub struct MockProjectContext {
    pub has_design: bool,
    pub top_module: String,
    pub mapped_output_bits: u16,
    pub generation: u64,
}

impl MockProjectContext {
    pub fn from_drc(drc: Option<&DrcReport>, top_module: &str, generation: u64) -> Self {
        let mut mapped_output_bits = 0u16;
        let has_design = !top_module.trim().is_empty() && drc.is_some();
        if let Some(report) = drc {
            for out in &report.auto_telemetry_outputs {
                if out.bit_index < 16 {
                    mapped_output_bits |= 1u16 << out.bit_index;
                }
            }
        }
        Self {
            has_design,
            top_module: top_module.to_string(),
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
            } else {
                // Non-blinky custom design: mirror virtual switches & buttons cleanly
                let sw0 = (self.virtual_inputs & 1) << 5;
                let sw1 = ((self.virtual_inputs >> 1) & 1) << 8;
                btn_bits | sw0 | sw1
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
