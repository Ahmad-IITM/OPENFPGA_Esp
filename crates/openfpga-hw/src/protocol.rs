use crc::{Crc, CRC_16_IBM_3740};
use openfpga_xdc::{DrcReport, PinControlMode, PinDirection};
use serde::{Deserialize, Serialize};
use thiserror::Error;

const CRC16: Crc<u16> = Crc::<u16>::new(&CRC_16_IBM_3740);

/// Expected board identifier returned in `Pong` packets.
pub const BOARD_ID_Z720_ESP32S3: &str = "Z7-20-ESP32S3";

/// Wire packet type discriminants.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum PacketType {
    HostInputFrame = 0x01,
    DeviceTelemetryFrame = 0x02,
    Ping = 0x03,
    Pong = 0x04,
}

impl TryFrom<u8> for PacketType {
    type Error = ProtocolError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0x01 => Ok(Self::HostInputFrame),
            0x02 => Ok(Self::DeviceTelemetryFrame),
            0x03 => Ok(Self::Ping),
            0x04 => Ok(Self::Pong),
            other => Err(ProtocolError::UnknownPacketType(other)),
        }
    }
}

/// Clock control commands sent from PC to ESP32-S3.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum ClockControl {
    Pause = 0,
    Run = 1,
    SingleStep = 2,
    Reset = 3,
}

impl TryFrom<u8> for ClockControl {
    type Error = ProtocolError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::Pause),
            1 => Ok(Self::Run),
            2 => Ok(Self::SingleStep),
            3 => Ok(Self::Reset),
            other => Err(ProtocolError::InvalidClockControl(other)),
        }
    }
}

/// Status bitflags reported by the ESP32-S3 firmware in `DeviceTelemetryFrame`.
pub mod status_flags {
    pub const RUNNING: u8 = 1 << 0;
    pub const ILA_ARMED: u8 = 1 << 1;
    pub const ILA_TRIGGERED: u8 = 1 << 2;
    pub const OVERRUN: u8 = 1 << 3;
}

/// PC -> ESP32-S3 virtual input & clock control frame.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct HostInputFrame {
    pub seq: u16,
    pub virtual_inputs_mask: u16,
    pub clock_control: ClockControl,
    pub target_hz: u32,
}

/// ESP32-S3 -> PC 60 FPS telemetry frame.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeviceTelemetryFrame {
    pub seq: u16,
    pub outputs_mask: u16,
    pub physical_inputs_mask: u16,
    pub sim_cycles: u64,
    pub status_flags: u8,
}

/// Decoded USB-CDC protocol packet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum Packet {
    HostInputFrame(HostInputFrame),
    DeviceTelemetryFrame(DeviceTelemetryFrame),
    Ping {
        seq: u16,
    },
    Pong {
        seq: u16,
        firmware_version: (u8, u8, u8),
        board_id: String,
    },
}

/// Errors returned while decoding COBS + CRC-16 frames.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ProtocolError {
    #[error("COBS decode failed")]
    CobsDecodeFailed,

    #[error("frame too short ({len} bytes)")]
    FrameTooShort { len: usize },

    #[error("CRC-16 mismatch: expected 0x{expected:04X}, got 0x{actual:04X}")]
    CrcMismatch { expected: u16, actual: u16 },

    #[error("unknown packet type 0x{0:02X}")]
    UnknownPacketType(u8),

    #[error("invalid clock control value {0}")]
    InvalidClockControl(u8),

    #[error("invalid payload length {len} for packet {packet_type:?}")]
    InvalidPayloadLength {
        packet_type: PacketType,
        len: usize,
    },

    #[error("invalid UTF-8 board ID in Pong packet")]
    InvalidBoardIdUtf8,
}

/// Encode a [`Packet`] into a COBS-framed byte vector with CRC-16/CCITT-FALSE and
/// a trailing `0x00` delimiter.
pub fn encode_frame(packet: &Packet) -> Vec<u8> {
    let mut payload = Vec::with_capacity(24);
    match packet {
        Packet::HostInputFrame(f) => {
            payload.push(PacketType::HostInputFrame as u8);
            payload.extend_from_slice(&f.seq.to_le_bytes());
            payload.extend_from_slice(&f.virtual_inputs_mask.to_le_bytes());
            payload.push(f.clock_control as u8);
            payload.extend_from_slice(&f.target_hz.to_le_bytes());
        }
        Packet::DeviceTelemetryFrame(f) => {
            payload.push(PacketType::DeviceTelemetryFrame as u8);
            payload.extend_from_slice(&f.seq.to_le_bytes());
            payload.extend_from_slice(&f.outputs_mask.to_le_bytes());
            payload.extend_from_slice(&f.physical_inputs_mask.to_le_bytes());
            payload.extend_from_slice(&f.sim_cycles.to_le_bytes());
            payload.push(f.status_flags);
        }
        Packet::Ping { seq } => {
            payload.push(PacketType::Ping as u8);
            payload.extend_from_slice(&seq.to_le_bytes());
        }
        Packet::Pong {
            seq,
            firmware_version,
            board_id,
        } => {
            payload.push(PacketType::Pong as u8);
            payload.extend_from_slice(&seq.to_le_bytes());
            payload.push(firmware_version.0);
            payload.push(firmware_version.1);
            payload.push(firmware_version.2);
            let id_bytes = board_id.as_bytes();
            let id_len = id_bytes.len().min(u8::MAX as usize) as u8;
            payload.push(id_len);
            payload.extend_from_slice(&id_bytes[..id_len as usize]);
        }
    }

    let crc = CRC16.checksum(&payload);
    payload.extend_from_slice(&crc.to_le_bytes());

    let mut encoded = cobs::encode_vec(&payload);
    encoded.push(0x00);
    encoded
}

/// Decode a single raw COBS frame (without the trailing `0x00` delimiter).
pub fn decode_frame(raw_cobs: &[u8]) -> Result<Packet, ProtocolError> {
    let decoded = cobs::decode_vec(raw_cobs).map_err(|_| ProtocolError::CobsDecodeFailed)?;
    if decoded.len() < 3 {
        return Err(ProtocolError::FrameTooShort { len: decoded.len() });
    }

    let payload_len = decoded.len() - 2;
    let payload = &decoded[..payload_len];
    let actual_crc = u16::from_le_bytes([decoded[payload_len], decoded[payload_len + 1]]);
    let expected_crc = CRC16.checksum(payload);
    if actual_crc != expected_crc {
        return Err(ProtocolError::CrcMismatch {
            expected: expected_crc,
            actual: actual_crc,
        });
    }

    let packet_type = PacketType::try_from(payload[0])?;
    let body = &payload[1..];

    match packet_type {
        PacketType::HostInputFrame => {
            if body.len() != 9 {
                return Err(ProtocolError::InvalidPayloadLength {
                    packet_type,
                    len: body.len(),
                });
            }
            Ok(Packet::HostInputFrame(HostInputFrame {
                seq: u16::from_le_bytes([body[0], body[1]]),
                virtual_inputs_mask: u16::from_le_bytes([body[2], body[3]]),
                clock_control: ClockControl::try_from(body[4])?,
                target_hz: u32::from_le_bytes([body[5], body[6], body[7], body[8]]),
            }))
        }
        PacketType::DeviceTelemetryFrame => {
            if body.len() != 15 {
                return Err(ProtocolError::InvalidPayloadLength {
                    packet_type,
                    len: body.len(),
                });
            }
            Ok(Packet::DeviceTelemetryFrame(DeviceTelemetryFrame {
                seq: u16::from_le_bytes([body[0], body[1]]),
                outputs_mask: u16::from_le_bytes([body[2], body[3]]),
                physical_inputs_mask: u16::from_le_bytes([body[4], body[5]]),
                sim_cycles: u64::from_le_bytes([
                    body[6], body[7], body[8], body[9], body[10], body[11], body[12], body[13],
                ]),
                status_flags: body[14],
            }))
        }
        PacketType::Ping => {
            if body.len() != 2 {
                return Err(ProtocolError::InvalidPayloadLength {
                    packet_type,
                    len: body.len(),
                });
            }
            Ok(Packet::Ping {
                seq: u16::from_le_bytes([body[0], body[1]]),
            })
        }
        PacketType::Pong => {
            if body.len() < 6 {
                return Err(ProtocolError::InvalidPayloadLength {
                    packet_type,
                    len: body.len(),
                });
            }
            let seq = u16::from_le_bytes([body[0], body[1]]);
            let firmware_version = (body[2], body[3], body[4]);
            let id_len = body[5] as usize;
            if body.len() != 6 + id_len {
                return Err(ProtocolError::InvalidPayloadLength {
                    packet_type,
                    len: body.len(),
                });
            }
            let board_id = std::str::from_utf8(&body[6..6 + id_len])
                .map_err(|_| ProtocolError::InvalidBoardIdUtf8)?
                .to_string();
            Ok(Packet::Pong {
                seq,
                firmware_version,
                board_id,
            })
        }
    }
}

/// Streaming COBS frame decoder that ingests arbitrary byte chunks and yields
/// decoded [`Packet`]s on each `0x00` delimiter.
#[derive(Debug, Default)]
pub struct FrameDecoder {
    buffer: Vec<u8>,
}

impl FrameDecoder {
    pub fn new() -> Self {
        Self::default()
    }

    /// Feed an arbitrary slice of incoming bytes and return all completed frames.
    pub fn feed(&mut self, chunk: &[u8]) -> Vec<Result<Packet, ProtocolError>> {
        let mut results = Vec::new();

        for &byte in chunk {
            if byte == 0x00 {
                if !self.buffer.is_empty() {
                    results.push(decode_frame(&self.buffer));
                    self.buffer.clear();
                }
            } else {
                self.buffer.push(byte);
            }
        }

        results
    }
}

/// Strip any input bit marked [`PinControlMode::PhysicalLocked`] in `drc` so
/// Virtual Z7-20 UI clicks can never contend with physical ESP32-S3 GPIOs.
pub fn apply_input_arbitration(drc: &DrcReport, requested_virtual_mask: u16) -> u16 {
    let mut locked_mask = 0u16;

    for binding in &drc.bindings {
        if binding.direction == PinDirection::Input
            && binding.control_mode == PinControlMode::PhysicalLocked
        {
            if let Some(bit_index) = binding.bit_index {
                if bit_index < 16 {
                    locked_mask |= 1u16 << bit_index;
                }
            }
        }
    }

    requested_virtual_mask & !locked_mask
}
