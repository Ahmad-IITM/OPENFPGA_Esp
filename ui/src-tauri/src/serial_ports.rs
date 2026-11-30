use openfpga_hw::EspModel;
use serde::{Deserialize, Serialize};
use std::process::Command;

/// A Windows serial COM port discovered via PnP/CIM with ESP32/ESP32-S2/S3 heuristic matching.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DetectedSerialPort {
    pub port_name: String,
    pub description: String,
    pub vid: Option<String>,
    pub pid: Option<String>,
    pub is_esp32: bool,
    pub detected_esp_model: Option<EspModel>,
}

fn extract_com_port(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        if bytes[i..].starts_with(b"(COM") {
            let start = i + 1;
            let mut end = start + 3;
            while end < bytes.len() && bytes[end].is_ascii_digit() {
                end += 1;
            }
            if end > start + 3 && end < bytes.len() && bytes[end] == b')' {
                return Some(text[start..end].to_string());
            }
        }
        i += 1;
    }
    None
}

fn extract_hex_tag(pnp_id: &str, prefix: &str) -> Option<String> {
    let upper = pnp_id.to_ascii_uppercase();
    let idx = upper.find(prefix)?;
    let start = idx + prefix.len();
    let rest = &upper[start..];
    if rest.len() >= 4 && rest[..4].chars().all(|c| c.is_ascii_hexdigit()) {
        Some(rest[..4].to_string())
    } else {
        None
    }
}

/// Return `true` when the VID/PID or description matches a supported HIL target:
/// ESP32 / ESP32-S3 / ESP32-S2 (native USB JTAG-serial, CP210x, CH340, FTDI) or
/// NXP FRDM-MCXA156 MCU-Link Virtual COM (`VID 0x1FC9`, MCU-Link, CMSIS-DAP).
pub fn is_esp32_match(description: &str, vid: Option<&str>, pid: Option<&str>) -> bool {
    let _ = pid;
    if let Some(v) = vid {
        let upper = v.to_ascii_uppercase();
        if matches!(upper.as_str(), "303A" | "10C4" | "1A86" | "0403" | "1FC9") {
            return true;
        }
    }

    let lower = description.to_ascii_lowercase();
    lower.contains("esp32")
        || lower.contains("usb jtag")
        || lower.contains("cp210")
        || lower.contains("ch340")
        || lower.contains("ch9102")
        || lower.contains("ftdi")
        || lower.contains("usb-serial")
        || lower.contains("mcu-link")
        || lower.contains("cmsis-dap")
        || lower.contains("mcxa156")
}

/// Infer a specific [`EspModel`] hint from USB VID/PID or device description.
/// Generic USB-UART bridges (CP210x, CH340, FTDI) return `None` so the user can choose.
pub fn infer_esp_model(
    description: &str,
    vid: Option<&str>,
    pid: Option<&str>,
) -> Option<EspModel> {
    let lower = description.to_ascii_lowercase();
    if lower.contains("mcu-link") || lower.contains("cmsis-dap") || lower.contains("mcxa156") {
        return Some(EspModel::FrdmMcxa156);
    }
    if lower.contains("esp32-s2") || lower.contains("esp32s2") {
        return Some(EspModel::Esp32S2DevKit);
    }
    if lower.contains("esp32-s3") || lower.contains("esp32s3") || lower.contains("usb jtag") {
        return Some(EspModel::Esp32S3DevKit);
    }

    if let Some(v) = vid {
        let vu = v.to_ascii_uppercase();
        if vu == "1FC9" {
            return Some(EspModel::FrdmMcxa156);
        }
        if vu == "303A" {
            if let Some(p) = pid {
                let pu = p.to_ascii_uppercase();
                return match pu.as_str() {
                    "0002" => Some(EspModel::Esp32S2DevKit),
                    "1001" | "1002" => Some(EspModel::Esp32S3DevKit),
                    _ => None,
                };
            }
        }
    }

    None
}

/// Parse a pipe-delimited `Name|PNPDeviceID` line into a [`DetectedSerialPort`].
pub fn parse_pnp_serial_line(line: &str) -> Option<DetectedSerialPort> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }

    let mut parts = trimmed.splitn(2, '|');
    let name = parts.next()?.trim();
    let pnp_id = parts.next().unwrap_or("").trim();

    let port_name = extract_com_port(name)?;
    let vid = extract_hex_tag(pnp_id, "VID_");
    let pid = extract_hex_tag(pnp_id, "PID_");
    let is_esp32 = is_esp32_match(name, vid.as_deref(), pid.as_deref());
    let detected_esp_model = if is_esp32 {
        infer_esp_model(name, vid.as_deref(), pid.as_deref())
    } else {
        None
    };

    Some(DetectedSerialPort {
        port_name,
        description: name.to_string(),
        vid,
        pid,
        is_esp32,
        detected_esp_model,
    })
}

/// Query Windows PnP / CIM for serial COM ports.
pub fn scan_serial_ports_windows() -> Result<Vec<DetectedSerialPort>, String> {
    let ps_cmd = "Get-CimInstance Win32_PnPEntity -Filter \"PNPClass='Ports'\" | ForEach-Object { \"$($_.Name)|$($_.PNPDeviceID)\" }";
    let output = Command::new("powershell")
        .args(["-NoProfile", "-Command", ps_cmd])
        .output()
        .map_err(|e| format!("Failed to query Windows PnP ports: {e}"))?;

    let mut ports = Vec::new();
    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        if let Some(p) = parse_pnp_serial_line(line) {
            if !ports.iter().any(|existing: &DetectedSerialPort| existing.port_name == p.port_name) {
                ports.push(p);
            }
        }
    }

    if ports.is_empty() {
        let fallback_cmd = "Get-CimInstance Win32_SerialPort | ForEach-Object { \"$($_.Name)|$($_.PNPDeviceID)\" }";
        if let Ok(fb_out) = Command::new("powershell")
            .args(["-NoProfile", "-Command", fallback_cmd])
            .output()
        {
            let fb_text = String::from_utf8_lossy(&fb_out.stdout);
            for line in fb_text.lines() {
                if let Some(p) = parse_pnp_serial_line(line) {
                    if !ports
                        .iter()
                        .any(|existing: &DetectedSerialPort| existing.port_name == p.port_name)
                    {
                        ports.push(p);
                    }
                }
            }
        }
    }

    ports.sort_by(|a, b| b.is_esp32.cmp(&a.is_esp32).then_with(|| a.port_name.cmp(&b.port_name)));
    Ok(ports)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_pnp_serial_line_detects_esp32_and_non_esp32() {
        let esp_jtag = parse_pnp_serial_line(
            "USB JTAG/serial debug unit (COM5)|USB\\VID_303A&PID_1001&MI_00\\6&1A2B3C",
        )
        .unwrap();
        assert_eq!(esp_jtag.port_name, "COM5");
        assert_eq!(esp_jtag.vid.as_deref(), Some("303A"));
        assert_eq!(esp_jtag.pid.as_deref(), Some("1001"));
        assert!(esp_jtag.is_esp32);
        assert_eq!(esp_jtag.detected_esp_model, Some(EspModel::Esp32S3DevKit));

        let esp_s2 = parse_pnp_serial_line(
            "USB Serial Device (COM6)|USB\\VID_303A&PID_0002\\0001",
        )
        .unwrap();
        assert_eq!(esp_s2.port_name, "COM6");
        assert!(esp_s2.is_esp32);
        assert_eq!(esp_s2.detected_esp_model, Some(EspModel::Esp32S2DevKit));

        let cp210x = parse_pnp_serial_line(
            "Silicon Labs CP210x USB to UART Bridge (COM4)|USB\\VID_10C4&PID_EA60\\0001",
        )
        .unwrap();
        assert_eq!(cp210x.port_name, "COM4");
        assert_eq!(cp210x.vid.as_deref(), Some("10C4"));
        assert!(cp210x.is_esp32);
        assert_eq!(cp210x.detected_esp_model, None);

        let ch340 = parse_pnp_serial_line(
            "USB-SERIAL CH340 (COM9)|USB\\VID_1A86&PID_7523\\5&1234",
        )
        .unwrap();
        assert_eq!(ch340.port_name, "COM9");
        assert!(ch340.is_esp32);

        let com1 = parse_pnp_serial_line("Communications Port (COM1)|ACPI\\PNP0501\\0").unwrap();
        assert_eq!(com1.port_name, "COM1");
        assert_eq!(com1.vid, None);
        assert!(!com1.is_esp32);

        let bt = parse_pnp_serial_line(
            "Standard Serial over Bluetooth link (COM7)|BTHENUM\\{00001101}\\1",
        )
        .unwrap();
        assert_eq!(bt.port_name, "COM7");
        assert!(!bt.is_esp32);

        let mculink = parse_pnp_serial_line(
            "MCU-Link VCom Port (COM12)|USB\\VID_1FC9&PID_0143&MI_02\\7&ABCD",
        )
        .unwrap();
        assert_eq!(mculink.port_name, "COM12");
        assert_eq!(mculink.vid.as_deref(), Some("1FC9"));
        assert!(mculink.is_esp32);
        assert_eq!(mculink.detected_esp_model, Some(EspModel::FrdmMcxa156));
    }
}
