use openfpga_hw::{
    decode_frame, encode_frame, status_flags, ByteStream, ClockControl, DeviceTelemetryFrame,
    HostInputFrame, Packet,
};
use std::collections::VecDeque;
use std::io;
use std::time::Instant;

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
}

impl MockHilDeviceStream {
    pub fn new() -> Self {
        Self {
            rx_buf: Vec::with_capacity(128),
            tx_queue: VecDeque::with_capacity(256),
            virtual_inputs: 0,
            clock_control: ClockControl::Run,
            sim_cycles: 0,
            chaser_phase: 0,
            telem_seq: 0,
            last_tick: Instant::now(),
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

        if self.clock_control == ClockControl::Run {
            self.sim_cycles = self.sim_cycles.wrapping_add(16_667);
            if (self.telem_seq % 10) == 0 {
                self.chaser_phase = (self.chaser_phase + 1) & 0x03;
            }
        }

        // Mirror SW0/SW1 (bits 0..1) and BTN0..BTN3 (bits 2..5) onto LEDs:
        // LD0..LD3: chaser when running, or direct BTN0..BTN3 OR'd in
        let btn_bits = (self.virtual_inputs >> 2) & 0x0F;
        let chaser_bit = 1u16 << self.chaser_phase;
        let mut outputs_mask: u16 = chaser_bit | btn_bits;

        // SW0 (bit 0) -> LD4_G (bit 5) + LD4_B (bit 6)
        if (self.virtual_inputs & (1 << 0)) != 0 {
            outputs_mask |= (1 << 5) | (1 << 6);
        } else {
            outputs_mask |= 1 << 4; // LD4_R standby
        }

        // SW1 (bit 1) -> LD5_G (bit 8)
        if (self.virtual_inputs & (1 << 1)) != 0 {
            outputs_mask |= 1 << 8;
        }

        self.telem_seq = self.telem_seq.wrapping_add(1);
        let frame = DeviceTelemetryFrame {
            seq: self.telem_seq,
            outputs_mask,
            physical_inputs_mask: 0,
            sim_cycles: self.sim_cycles,
            status_flags: if self.clock_control == ClockControl::Run {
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
