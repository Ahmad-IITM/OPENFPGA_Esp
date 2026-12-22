use crate::protocol::{
    encode_frame, ClockControl, DeviceTelemetryFrame, FrameDecoder, HostInputFrame, Packet,
};
use serde::{Deserialize, Serialize};
use serialport::{SerialPort, SerialPortType};
use std::io;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use thiserror::Error;
use tokio::sync::watch;

/// Espressif Systems USB VID (Native USB-JTAG/CDC on ESP32-S3).
pub const ESPRESSIF_VID: u16 = 0x303A;
/// Silicon Labs CP210x USB-UART bridge VID.
pub const CP210X_VID: u16 = 0x10C4;
/// WCH CH340/CH341 USB-UART bridge VID.
pub const CH340_VID: u16 = 0x1A86;

/// Metadata for a discovered serial/COM port.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EspPortInfo {
    pub port_name: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub is_esp32_s3: bool,
    pub is_usb_uart_bridge: bool,
    pub is_recommended: bool,
}

/// Errors returned by [`HilSession`] and COM port transport.
#[derive(Debug, Error)]
pub enum TransportError {
    #[error("failed to open serial port `{port}`: {source}")]
    OpenPort {
        port: String,
        #[source]
        source: serialport::Error,
    },

    #[error("serial I/O error: {0}")]
    Io(#[from] io::Error),
}

/// Discover available serial/COM ports, flagging ESP32-S3 Native USB (`0x303A`)
/// and common USB-UART bridges (`CP210x`, `CH340`) for auto-selection.
pub fn list_esp32_s3_ports() -> Vec<EspPortInfo> {
    let Ok(ports) = serialport::available_ports() else {
        return Vec::new();
    };

    let mut result: Vec<EspPortInfo> = ports
        .into_iter()
        .map(|p| match p.port_type {
            SerialPortType::UsbPort(usb) => {
                let is_esp32_s3 = usb.vid == ESPRESSIF_VID;
                let is_usb_uart_bridge = matches!(usb.vid, CP210X_VID | CH340_VID);
                EspPortInfo {
                    port_name: p.port_name,
                    vid: Some(usb.vid),
                    pid: Some(usb.pid),
                    manufacturer: usb.manufacturer,
                    product: usb.product,
                    is_esp32_s3,
                    is_usb_uart_bridge,
                    is_recommended: is_esp32_s3 || is_usb_uart_bridge,
                }
            }
            _ => EspPortInfo {
                port_name: p.port_name,
                vid: None,
                pid: None,
                manufacturer: None,
                product: None,
                is_esp32_s3: false,
                is_usb_uart_bridge: false,
                is_recommended: false,
            },
        })
        .collect();

    result.sort_by(|a, b| {
        b.is_esp32_s3
            .cmp(&a.is_esp32_s3)
            .then_with(|| b.is_recommended.cmp(&a.is_recommended))
            .then_with(|| a.port_name.cmp(&b.port_name))
    });

    result
}

/// Abstraction over a bidirectional byte stream (physical COM port or in-memory mock).
pub trait ByteStream: Send + 'static {
    fn read_chunk(&mut self, buf: &mut [u8]) -> io::Result<usize>;
    fn write_all_bytes(&mut self, data: &[u8]) -> io::Result<()>;
    fn flush_bytes(&mut self) -> io::Result<()>;
}

impl ByteStream for Box<dyn SerialPort> {
    fn read_chunk(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        std::io::Read::read(self.as_mut(), buf)
    }

    fn write_all_bytes(&mut self, data: &[u8]) -> io::Result<()> {
        std::io::Write::write_all(self.as_mut(), data)
    }

    fn flush_bytes(&mut self) -> io::Result<()> {
        std::io::Write::flush(self.as_mut())
    }
}

/// Events emitted by the FRDM-MCXA156 newline-delimited ASCII HIL protocol.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AsciiHilEvent {
    OutMask(u16),
    InPhysMask(u16),
    IlaSample { idx: usize, probe_word: u32 },
    IlaDone { trigger_idx: usize },
    LoadbAck { ok: bool, detail: String },
    RegResponse(String),
}

/// Background 60 FPS HIL transport session over USB-CDC or a mock [`ByteStream`].
pub struct HilSession {
    input_tx: watch::Sender<HostInputFrame>,
    telemetry_rx: watch::Receiver<Option<DeviceTelemetryFrame>>,
    ascii_cmd_tx: Option<std::sync::mpsc::Sender<String>>,
    running: Arc<AtomicBool>,
    worker_handle: Option<std::thread::JoinHandle<()>>,
}

impl HilSession {
    /// Open a physical COM port at `baud_rate` and start the 60 FPS HIL session.
    pub fn connect_serial(port_name: &str, baud_rate: u32) -> Result<Self, TransportError> {
        let port = serialport::new(port_name, baud_rate)
            .timeout(Duration::from_millis(8))
            .open()
            .map_err(|source| TransportError::OpenPort {
                port: port_name.to_string(),
                source,
            })?;
        Ok(Self::start(port))
    }

    /// Start a background 60 FPS reader/writer session over any [`ByteStream`].
    pub fn start<S: ByteStream>(mut stream: S) -> Self {
        let initial_input = HostInputFrame {
            seq: 0,
            virtual_inputs_mask: 0,
            clock_control: ClockControl::Pause,
            target_hz: 1_000_000,
        };
        let (input_tx, input_rx) = watch::channel(initial_input);
        let (telemetry_tx, telemetry_rx) = watch::channel(None);
        let running = Arc::new(AtomicBool::new(true));
        let running_worker = Arc::clone(&running);

        let worker_handle = std::thread::spawn(move || {
            let mut decoder = FrameDecoder::new();
            let mut read_buf = [0u8; 512];
            let frame_period = Duration::from_micros(16_667); // ~60 FPS
            let mut last_tx = std::time::Instant::now() - frame_period;
            let mut seq: u16 = 0;

            while running_worker.load(Ordering::Relaxed) {
                match stream.read_chunk(&mut read_buf) {
                    Ok(n) if n > 0 => {
                        for item in decoder.feed(&read_buf[..n]) {
                            if let Ok(Packet::DeviceTelemetryFrame(frame)) = item {
                                let _ = telemetry_tx.send(Some(frame));
                            }
                        }
                    }
                    Ok(_) => {}
                    Err(e) if e.kind() == io::ErrorKind::TimedOut || e.kind() == io::ErrorKind::WouldBlock => {}
                    Err(_) => break,
                }

                if last_tx.elapsed() >= frame_period {
                    let mut frame = *input_rx.borrow();
                    seq = seq.wrapping_add(1);
                    frame.seq = seq;
                    let encoded = encode_frame(&Packet::HostInputFrame(frame));
                    if stream.write_all_bytes(&encoded).is_err() || stream.flush_bytes().is_err() {
                        break;
                    }
                    last_tx = std::time::Instant::now();
                }

                std::thread::sleep(Duration::from_millis(1));
            }
        });

        Self {
            input_tx,
            telemetry_rx,
            ascii_cmd_tx: None,
            running,
            worker_handle: Some(worker_handle),
        }
    }

    /// Open a physical COM port at `baud_rate` using the FRDM-MCXA156 ASCII protocol.
    pub fn connect_serial_ascii(
        port_name: &str,
        baud_rate: u32,
    ) -> Result<(Self, tokio::sync::mpsc::UnboundedReceiver<AsciiHilEvent>), TransportError> {
        let port = serialport::new(port_name, baud_rate)
            .timeout(Duration::from_millis(8))
            .open()
            .map_err(|source| TransportError::OpenPort {
                port: port_name.to_string(),
                source,
            })?;
        Ok(Self::start_ascii(port))
    }

    /// Start a background ASCII reader/writer session over any [`ByteStream`].
    pub fn start_ascii<S: ByteStream>(
        mut stream: S,
    ) -> (Self, tokio::sync::mpsc::UnboundedReceiver<AsciiHilEvent>) {
        let initial_input = HostInputFrame {
            seq: 0,
            virtual_inputs_mask: 0,
            clock_control: ClockControl::Run,
            target_hz: 1_000_000,
        };
        let (input_tx, _input_rx) = watch::channel(initial_input);
        let (telemetry_tx, telemetry_rx) = watch::channel(None);
        let (ascii_cmd_tx, ascii_cmd_rx) = std::sync::mpsc::channel::<String>();
        let (event_tx, event_rx) = tokio::sync::mpsc::unbounded_channel::<AsciiHilEvent>();
        let running = Arc::new(AtomicBool::new(true));
        let running_worker = Arc::clone(&running);

        let worker_handle = std::thread::spawn(move || {
            let mut line_buf = Vec::<u8>::with_capacity(128);
            let mut read_buf = [0u8; 1024];
            let mut seq: u16 = 0;
            let mut sim_cycles: u64 = 0;

            while running_worker.load(Ordering::Relaxed) {
                match stream.read_chunk(&mut read_buf) {
                    Ok(n) if n > 0 => {
                        for &b in &read_buf[..n] {
                            if b == b'\n' || b == b'\r' {
                                if !line_buf.is_empty() {
                                    if let Ok(line) = std::str::from_utf8(&line_buf) {
                                        let trimmed = line.trim();
                                        if let Some(hex) = trimmed.strip_prefix("OUT:") {
                                            if let Ok(mask) = u16::from_str_radix(hex.trim(), 16) {
                                                seq = seq.wrapping_add(1);
                                                sim_cycles = sim_cycles.wrapping_add(1);
                                                let _ = telemetry_tx.send(Some(DeviceTelemetryFrame {
                                                    seq,
                                                    outputs_mask: mask,
                                                    physical_inputs_mask: 0,
                                                    sim_cycles,
                                                    status_flags: 1,
                                                }));
                                                let _ = event_tx.send(AsciiHilEvent::OutMask(mask));
                                            }
                                        } else if let Some(hex) = trimmed.strip_prefix("IN_PHYS:") {
                                            if let Ok(phys) = u16::from_str_radix(hex.trim(), 16) {
                                                let _ = event_tx.send(AsciiHilEvent::InPhysMask(phys));
                                            }
                                        } else if let Some(rest) = trimmed.strip_prefix("ILA_SAMPLE:") {
                                            if let Some((idx_s, hex_s)) = rest.split_once(':') {
                                                if let (Ok(idx), Ok(probe_word)) = (
                                                    idx_s.trim().parse::<usize>(),
                                                    u32::from_str_radix(hex_s.trim(), 16),
                                                ) {
                                                    let _ = event_tx.send(AsciiHilEvent::IlaSample {
                                                        idx,
                                                        probe_word,
                                                    });
                                                }
                                            }
                                        } else if let Some(trig_s) = trimmed.strip_prefix("ILA_DONE:") {
                                            if let Ok(trigger_idx) = trig_s.trim().parse::<usize>() {
                                                let _ = event_tx.send(AsciiHilEvent::IlaDone { trigger_idx });
                                            }
                                        } else if trimmed.starts_with("LOADB_OK") {
                                            let _ = event_tx.send(AsciiHilEvent::LoadbAck {
                                                ok: true,
                                                detail: trimmed.to_string(),
                                            });
                                        } else if trimmed.starts_with("LOADB_ERR") {
                                            let _ = event_tx.send(AsciiHilEvent::LoadbAck {
                                                ok: false,
                                                detail: trimmed.to_string(),
                                            });
                                        } else if trimmed.starts_with("REG:")
                                            || trimmed.starts_with("REG_ERR:")
                                        {
                                            let _ = event_tx
                                                .send(AsciiHilEvent::RegResponse(trimmed.to_string()));
                                        }
                                    }
                                    line_buf.clear();
                                }
                            } else if line_buf.len() < 120 {
                                line_buf.push(b);
                            } else {
                                line_buf.clear();
                            }
                        }
                    }
                    Ok(_) => {}
                    Err(e) if e.kind() == io::ErrorKind::TimedOut || e.kind() == io::ErrorKind::WouldBlock => {}
                    Err(_) => break,
                }

                let mut wrote = false;
                while let Ok(cmd) = ascii_cmd_rx.try_recv() {
                    if stream.write_all_bytes(cmd.as_bytes()).is_err() {
                        break;
                    }
                    wrote = true;
                }
                if wrote && stream.flush_bytes().is_err() {
                    break;
                }

                std::thread::sleep(Duration::from_millis(1));
            }
        });

        (
            Self {
                input_tx,
                telemetry_rx,
                ascii_cmd_tx: Some(ascii_cmd_tx),
                running,
                worker_handle: Some(worker_handle),
            },
            event_rx,
        )
    }

    /// Return true if this session uses the FRDM-MCXA156 ASCII protocol.
    pub fn is_ascii_mode(&self) -> bool {
        self.ascii_cmd_tx.is_some()
    }

    /// Enqueue a raw newline-delimited ASCII command for transmission to the MCU.
    pub fn send_ascii_command(&self, cmd: String) {
        if let Some(tx) = &self.ascii_cmd_tx {
            let line = if cmd.ends_with('\n') { cmd } else { format!("{cmd}\n") };
            let _ = tx.send(line);
        }
    }

    /// Update the virtual inputs and clock control sent to the ESP32-S3 at 60 FPS.
    pub fn set_host_input(&self, frame: HostInputFrame) {
        let _ = self.input_tx.send(frame);
        if let Some(tx) = &self.ascii_cmd_tx {
            let _ = tx.send(format!("IN:{:04X}\n", frame.virtual_inputs_mask));
        }
    }

    /// Subscribe to live [`DeviceTelemetryFrame`] updates via `tokio::sync::watch`.
    pub fn subscribe_telemetry(&self) -> watch::Receiver<Option<DeviceTelemetryFrame>> {
        self.telemetry_rx.clone()
    }

    /// Return the most recently received [`DeviceTelemetryFrame`], if any.
    pub fn latest_telemetry(&self) -> Option<DeviceTelemetryFrame> {
        *self.telemetry_rx.borrow()
    }

    /// Stop the background transport thread cleanly.
    pub fn shutdown(mut self) {
        self.stop_internal();
    }

    fn stop_internal(&mut self) {
        self.running.store(false, Ordering::Relaxed);
        if let Some(handle) = self.worker_handle.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for HilSession {
    fn drop(&mut self) {
        self.stop_internal();
    }
}
