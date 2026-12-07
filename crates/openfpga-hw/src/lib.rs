//! COBS USB-CDC protocol, Windows COM port discovery, and 60 FPS HIL transport.

pub mod flash;
pub mod fpga;
pub mod protocol;
pub mod transport;

/// Strict maximum number of samples supported by the ESP32 CXXRTL ring buffer
/// and the HLA/VLA waveform engine.
pub const MAX_ILA_SAMPLES: usize = 1024;

/// Origin of a top-level HDL input bit during ESP32 HIL execution.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HilInputSource {
    /// Bound to an uncommented physical ESP32 GPIO pin in `.xdc`.
    PhysicalGpio(u8),
    /// Unmapped or commented-out (`#`) in `.xdc`: driven purely from IDE Force / USB-CDC virtual mask.
    VirtualForced,
}

/// Resolve a single top-level HDL input bit for CXXRTL `design.step()`.
///
/// - An explicit IDE Force (`forced_override = Some(val)`) always wins.
/// - Physical `.xdc` inputs sample the ESP32 GPIO pin.
/// - Pinless / commented-out inputs read directly from the USB-CDC virtual mask
///   without requiring any physical GPIO connection.
pub fn resolve_hil_input_bit(
    source: HilInputSource,
    physical_gpio_level: bool,
    virtual_bit: bool,
    forced_override: Option<bool>,
) -> bool {
    if let Some(forced) = forced_override {
        return forced;
    }
    match source {
        HilInputSource::PhysicalGpio(_) => physical_gpio_level,
        HilInputSource::VirtualForced => virtual_bit,
    }
}

/// Resolve the full 16-bit effective input word (`eff_in`) before `design.step()`:
/// - Bits with `hw_input_mask == 1` and `virtual_override_mask == 0` read from `physical_in`.
/// - Bits with `hw_input_mask == 0` or `virtual_override_mask == 1` read from `virtual_in`.
pub const fn resolve_mixed_input_word(
    hw_input_mask: u16,
    physical_in: u16,
    virtual_in: u16,
    virtual_override_mask: u16,
) -> u16 {
    let hw_active = hw_input_mask & !virtual_override_mask;
    (physical_in & hw_active) | (virtual_in & !hw_active)
}

/// Clear the specified override bits (`VIRT_REL <bit_mask>`), handing them back to physical GPIO control.
pub const fn release_override_bits(current_override_mask: u16, release_mask: u16) -> u16 {
    current_override_mask & !release_mask
}

/// Clear all override bits (`VIRT_REL_ALL`).
pub const fn release_all_overrides() -> u16 {
    0
}

/// Compute mirrored outputs after `design.step()`:
/// returns `(physical_gpio_out, virtual_and_hla_out)` where physical GPIOs only drive
/// active uncommented bits in `hw_output_mask`, while the full `out_word` is streamed
/// to both the Virtual Board and the 1024-sample HLA ring buffer.
pub const fn compute_mirrored_outputs(out_word: u16, hw_output_mask: u16) -> (u16, u16) {
    (out_word & hw_output_mask, out_word)
}

pub use flash::{
    add_dirs_to_user_path, apply_isolated_python_env, check_pio_toolchain, detect_flash_tool,
    detect_frdm_flash_tool, detect_real_pythons, install_pio_toolchain,
    install_pio_with_python_exe, install_python_from_installer, isolated_pio_core_dir,
    resolve_pio_executable, resolve_system_pio_executable, run_esp32_flash,
    run_frdm_mcxa156_flash, run_frdm_mcxa156_flash_with_paths, EspModel, FlashError, FlashTool,
    FrdmFlashTool, PioStatus,
};
pub use fpga::{
    detect_jtag_devices, parse_openfpgaloader_detect, program_fpga_bitstream, FpgaDetectResult,
    FpgaDeviceInfo, HwError,
};

pub use protocol::{
    apply_input_arbitration, decode_frame, encode_frame, status_flags, ClockControl,
    DeviceTelemetryFrame, FrameDecoder, HostInputFrame, Packet, PacketType, ProtocolError,
    BOARD_ID_Z720_ESP32S3,
};
pub use transport::{
    list_esp32_s3_ports, ByteStream, EspPortInfo, HilSession, TransportError, CH340_VID,
    CP210X_VID, ESPRESSIF_VID,
};

#[cfg(test)]
mod tests {
    use super::*;
    use openfpga_xdc::validate_xdc;
    use std::collections::VecDeque;
    use std::io;
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    #[test]
    fn round_trip_cobs_crc16_packets() {
        let host = Packet::HostInputFrame(HostInputFrame {
            seq: 42,
            virtual_inputs_mask: 0b0010_1101,
            clock_control: ClockControl::Run,
            target_hz: 12_500_000,
        });
        let telem = Packet::DeviceTelemetryFrame(DeviceTelemetryFrame {
            seq: 99,
            outputs_mask: 0b10_0101_1010,
            physical_inputs_mask: 0b0000_0011,
            sim_cycles: 0x0102_0304_0506_0708,
            status_flags: status_flags::RUNNING | status_flags::ILA_ARMED,
        });
        let ping = Packet::Ping { seq: 7 };
        let pong = Packet::Pong {
            seq: 7,
            firmware_version: (0, 1, 0),
            board_id: BOARD_ID_Z720_ESP32S3.to_string(),
        };

        for pkt in [&host, &telem, &ping, &pong] {
            let encoded = encode_frame(pkt);
            assert_eq!(encoded.last(), Some(&0x00));
            let decoded = decode_frame(&encoded[..encoded.len() - 1]).unwrap();
            assert_eq!(&decoded, pkt);
        }
    }

    #[test]
    fn chunked_decoding_and_corrupted_crc_rejection() {
        let valid1 = encode_frame(&Packet::Ping { seq: 1 });
        let mut corrupted = encode_frame(&Packet::Ping { seq: 2 });
        // Flip a byte inside the COBS payload (before the trailing 0x00 delimiter)
        let mid = corrupted.len() / 2;
        corrupted[mid] ^= 0x55;
        let valid3 = encode_frame(&Packet::Ping { seq: 3 });

        let mut combined = Vec::new();
        combined.extend_from_slice(&valid1);
        combined.extend_from_slice(&corrupted);
        combined.extend_from_slice(&valid3);

        let mut decoder = FrameDecoder::new();
        let mut results = Vec::new();
        for chunk in combined.chunks(3) {
            results.extend(decoder.feed(chunk));
        }

        assert_eq!(results.len(), 3);
        assert_eq!(results[0].as_ref().unwrap(), &Packet::Ping { seq: 1 });
        assert!(matches!(
            results[1],
            Err(ProtocolError::CrcMismatch { .. } | ProtocolError::CobsDecodeFailed)
        ));
        assert_eq!(results[2].as_ref().unwrap(), &Packet::Ping { seq: 3 });
    }

    #[test]
    fn input_arbitration_strips_physical_locked_bits() {
        // Bind SW0 (bit 0) and BTN0 (bit 2) physically; leave SW1 (bit 1) and BTN1 (bit 3) unbound.
        let xdc = r#"
set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw0 }]
set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn0 }]
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld0 }]
"#;
        let drc = validate_xdc(xdc).unwrap();
        // User requests bits 0, 1, 2, 3 all active
        let arbitrated = apply_input_arbitration(&drc, 0b0000_1111);
        // Bits 0 (sw0) and 2 (btn0) must be masked out; bits 1 and 3 remain
        assert_eq!(arbitrated, 0b0000_1010);
    }

    struct MockByteStream {
        rx_from_device: Arc<Mutex<VecDeque<u8>>>,
        tx_to_device: Arc<Mutex<Vec<u8>>>,
    }

    impl ByteStream for MockByteStream {
        fn read_chunk(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            let mut q = self.rx_from_device.lock().unwrap();
            if q.is_empty() {
                return Err(io::Error::new(io::ErrorKind::TimedOut, "no data"));
            }
            let mut count = 0;
            while count < buf.len() {
                let Some(b) = q.pop_front() else { break };
                buf[count] = b;
                count += 1;
            }
            Ok(count)
        }

        fn write_all_bytes(&mut self, data: &[u8]) -> io::Result<()> {
            self.tx_to_device.lock().unwrap().extend_from_slice(data);
            Ok(())
        }

        fn flush_bytes(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    #[tokio::test]
    async fn mock_hil_session_exchanges_host_input_and_telemetry() {
        let rx_from_device = Arc::new(Mutex::new(VecDeque::new()));
        let tx_to_device = Arc::new(Mutex::new(Vec::new()));

        let stream = MockByteStream {
            rx_from_device: Arc::clone(&rx_from_device),
            tx_to_device: Arc::clone(&tx_to_device),
        };

        let session = HilSession::start(stream);
        let mut rx = session.subscribe_telemetry();

        session.set_host_input(HostInputFrame {
            seq: 1,
            virtual_inputs_mask: 0b0000_0011,
            clock_control: ClockControl::Run,
            target_hz: 5_000_000,
        });

        let expected_telem = DeviceTelemetryFrame {
            seq: 10,
            outputs_mask: 0b0000_0101,
            physical_inputs_mask: 0b0000_0001,
            sim_cycles: 1234,
            status_flags: status_flags::RUNNING,
        };
        let encoded_telem = encode_frame(&Packet::DeviceTelemetryFrame(expected_telem));
        rx_from_device.lock().unwrap().extend(encoded_telem);

        tokio::time::timeout(Duration::from_secs(2), rx.changed())
            .await
            .expect("timed out waiting for telemetry")
            .unwrap();

        assert_eq!(session.latest_telemetry(), Some(expected_telem));

        // Wait briefly so at least one 60 FPS HostInputFrame is written to tx_to_device
        tokio::time::sleep(Duration::from_millis(35)).await;
        let written = tx_to_device.lock().unwrap().clone();
        let mut decoder = FrameDecoder::new();
        let decoded: Vec<Packet> = decoder
            .feed(&written)
            .into_iter()
            .filter_map(Result::ok)
            .collect();
        assert!(!decoded.is_empty());
        assert!(matches!(
            decoded.last().unwrap(),
            Packet::HostInputFrame(HostInputFrame {
                virtual_inputs_mask: 0b0000_0011,
                clock_control: ClockControl::Run,
                target_hz: 5_000_000,
                ..
            })
        ));

        session.shutdown();
    }

    #[test]
    fn mixed_physical_and_pinless_input_resolution() {
        assert_eq!(MAX_ILA_SAMPLES, 1024);

        // Mapped physical GPIO reads GPIO level when no IDE force is active
        assert!(resolve_hil_input_bit(
            HilInputSource::PhysicalGpio(1),
            true,
            false,
            None
        ));
        assert!(!resolve_hil_input_bit(
            HilInputSource::PhysicalGpio(1),
            false,
            true,
            None
        ));

        // Explicit IDE Force overrides physical GPIO
        assert!(!resolve_hil_input_bit(
            HilInputSource::PhysicalGpio(1),
            true,
            true,
            Some(false)
        ));

        // Unmapped / commented-out (.xdc) input reads purely from virtual/forced mask
        assert!(resolve_hil_input_bit(
            HilInputSource::VirtualForced,
            false,
            true,
            None
        ));
        assert!(!resolve_hil_input_bit(
            HilInputSource::VirtualForced,
            true,
            false,
            None
        ));
    }

    #[test]
    fn mixed_hw_input_mask_override_and_mirrored_outputs() {
        // Bits 0,1 are physical (.xdc uncommented); bits 2,3 are pinless virtual
        let hw_input_mask = 0b0011u16;
        let physical_in = 0b0001u16; // bit0=1, bit1=0
        let virtual_in = 0b1110u16; // bit1=1, bit2=1, bit3=1

        // Override bit 1 to virtual while keeping bit 0 on physical GPIO
        let override_mask = 0b0010u16;
        let eff_in = resolve_mixed_input_word(hw_input_mask, physical_in, virtual_in, override_mask);
        assert_eq!(eff_in, 0b1111u16);

        // Release bit 1 via VIRT_REL -> bit 1 returns to physical_in (0)
        let released = release_override_bits(override_mask, 0b0010);
        assert_eq!(released, 0);
        let eff_after_rel = resolve_mixed_input_word(hw_input_mask, physical_in, virtual_in, released);
        assert_eq!(eff_after_rel, 0b1101u16);

        // VIRT_REL_ALL clears all overrides
        assert_eq!(release_all_overrides(), 0);

        // Mirrored outputs: physical GPIOs only drive HW_OUTPUT_MASK, Virtual+HLA see full out_word
        let out_word = 0b1010_0101u16;
        let hw_output_mask = 0b0000_1111u16;
        let (phys_out, virt_hla_out) = compute_mirrored_outputs(out_word, hw_output_mask);
        assert_eq!(phys_out, 0b0000_0101u16);
        assert_eq!(virt_hla_out, out_word);
    }
}
