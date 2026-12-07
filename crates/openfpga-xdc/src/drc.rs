use crate::board::{
    classify_esp32_gpio, lookup_z720_pin, parse_direct_gpio, Esp32GpioClass, PinDirection,
    VirtualPeripheral,
};
use crate::parser::{parse_xdc, XdcParseError, XdcStatement};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use thiserror::Error;

/// Arbitration mode between the Virtual Z7-20 UI and physical ESP32-S3 GPIOs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PinControlMode {
    /// Controlled or mirrored via the Virtual Z7-20 UI.
    Virtual,
    /// Input pin bound to a physical ESP32-S3 GPIO; locked in the Virtual Z7-20 UI
    /// to prevent input contention.
    PhysicalLocked,
}

/// A resolved pin binding produced by DRC validation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedBinding {
    pub port_name: String,
    pub package_pin: String,
    pub esp32_gpio: u8,
    pub direction: PinDirection,
    pub virtual_peripheral: Option<VirtualPeripheral>,
    pub control_mode: PinControlMode,
    pub bit_index: Option<u8>,
}

/// An output pin automatically registered for 60 FPS USB-CDC telemetry mirroring.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TelemetryOutput {
    pub port_name: String,
    pub virtual_peripheral: Option<VirtualPeripheral>,
    pub bit_index: u8,
    pub esp32_gpio: u8,
}

/// Extracted clock constraint with period and target frequency.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClockConstraint {
    pub name: String,
    pub port_name: String,
    pub period_ns: f64,
    pub frequency_mhz: f64,
}

/// Hard DRC error codes for ESP32-S3 N16R8 and Virtual Z7-20 validation.
#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum DrcErrorKind {
    #[error("GPIO{gpio} is reserved for Native USB (GPIO19/GPIO20)")]
    NativeUsbPin { gpio: u8 },

    #[error("GPIO{gpio} is reserved for Flash/Octal PSRAM (GPIO26-GPIO37)")]
    FlashOrPsramPin { gpio: u8 },

    #[error("GPIO{gpio} is outside the safe ESP32-S3 N16R8 assignable pool")]
    UnsafeOrReservedGpio { gpio: u8 },

    #[error("unrecognized Z7-20 package pin `{pin}`")]
    UnrecognizedPackagePin { pin: String },

    #[error("duplicate package pin assignment `{pin}`")]
    DuplicatePackagePin { pin: String },

    #[error("duplicate ESP32-S3 GPIO{gpio} assignment")]
    DuplicateGpio { gpio: u8 },

    #[error("duplicate constraint for port `{port}`")]
    DuplicatePort { port: String },
}

/// Non-fatal DRC warning codes.
#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum DrcWarningKind {
    #[error("GPIO{gpio} is an ESP32-S3 strapping pin (GPIO0/3/45/46); boot behavior may be affected")]
    StrappingPin { gpio: u8 },
}

/// A DRC diagnostic message with source line context.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DrcDiagnostic<K> {
    pub line: usize,
    pub port_name: String,
    pub kind: K,
}

/// Single entry in the deterministic USB-CDC virtual I/O bitmask map.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BitmaskEntry {
    pub bit_index: u8,
    pub port_name: String,
    pub esp32_gpio: u8,
    pub virtual_peripheral: Option<VirtualPeripheral>,
}

/// Deterministic bit-index mapping for the USB-CDC virtual I/O packet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UsbCdcBitmaskMap {
    /// Input bitmask entries (`SW0–SW1`, `BTN0–BTN3`).
    pub inputs: Vec<BitmaskEntry>,
    /// Output bitmask entries (`LD0–LD3`, `LD4_RGB`, `LD5_RGB`).
    pub outputs: Vec<BitmaskEntry>,
}

/// Complete Design Rule Check report for an XDC file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DrcReport {
    pub bindings: Vec<ResolvedBinding>,
    pub auto_telemetry_outputs: Vec<TelemetryOutput>,
    pub clocks: Vec<ClockConstraint>,
    pub errors: Vec<DrcDiagnostic<DrcErrorKind>>,
    pub warnings: Vec<DrcDiagnostic<DrcWarningKind>>,
}

impl DrcReport {
    /// Returns `true` if no hard DRC errors were found.
    pub fn is_valid(&self) -> bool {
        self.errors.is_empty()
    }

    /// Build a deterministic bit-index mapping for the USB-CDC virtual I/O packet.
    ///
    /// Entries are sorted by `bit_index` so firmware and the Virtual Z7-20 UI
    /// agree on bit positions regardless of XDC statement ordering.
    pub fn usb_cdc_bitmask_map(&self) -> UsbCdcBitmaskMap {
        let mut inputs_by_bit: BTreeMap<u8, BitmaskEntry> = BTreeMap::new();
        let mut outputs_by_bit: BTreeMap<u8, BitmaskEntry> = BTreeMap::new();

        for binding in &self.bindings {
            let Some(bit_index) = binding.bit_index else {
                continue;
            };
            let entry = BitmaskEntry {
                bit_index,
                port_name: binding.port_name.clone(),
                esp32_gpio: binding.esp32_gpio,
                virtual_peripheral: binding.virtual_peripheral,
            };
            match binding.direction {
                PinDirection::Input => {
                    inputs_by_bit.insert(bit_index, entry);
                }
                PinDirection::Output => {
                    outputs_by_bit.insert(bit_index, entry);
                }
                PinDirection::Clock => {}
            }
        }

        UsbCdcBitmaskMap {
            inputs: inputs_by_bit.into_values().collect(),
            outputs: outputs_by_bit.into_values().collect(),
        }
    }
}

/// Target validation mode for XDC constraints.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum TargetMode {
    /// Validate against the Virtual Z7-20 pin map and ESP32-S3 N16R8 GPIO rules.
    #[default]
    Esp32Hil,
    /// Validate standard FPGA `.xdc` constraints (any valid FPGA package pin,
    /// duplicate pin/port checks, `create_clock`, `IOSTANDARD`, `BITSTREAM.*`).
    RealFpga,
}

/// Parse and validate an XDC string against the Virtual Z7-20 pin map and
/// ESP32-S3 N16R8 DRC rules (`TargetMode::Esp32Hil`).
pub fn validate_xdc(input: &str) -> Result<DrcReport, XdcParseError> {
    validate_xdc_with_mode(input, TargetMode::Esp32Hil)
}

/// Parse and validate an XDC string using the specified [`TargetMode`].
pub fn validate_xdc_with_mode(input: &str, mode: TargetMode) -> Result<DrcReport, XdcParseError> {
    let statements = parse_xdc(input)?;
    Ok(validate_statements_with_mode(&statements, mode))
}

/// Validate already-parsed XDC statements into a [`DrcReport`] (`TargetMode::Esp32Hil`).
pub fn validate_statements(statements: &[XdcStatement]) -> DrcReport {
    validate_statements_with_mode(statements, TargetMode::Esp32Hil)
}

/// Validate already-parsed XDC statements into a [`DrcReport`] using `mode`.
pub fn validate_statements_with_mode(
    statements: &[XdcStatement],
    mode: TargetMode,
) -> DrcReport {
    let mut bindings = Vec::new();
    let mut auto_telemetry_outputs = Vec::new();
    let mut clocks = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    let mut seen_ports: HashSet<String> = HashSet::new();
    let mut seen_package_pins: HashSet<String> = HashSet::new();
    let mut seen_gpios: HashMap<u8, String> = HashMap::new();
    let mut next_custom_out_bit: u8 = 10;

    for stmt in statements {
        match stmt {
            XdcStatement::SetProperty(prop) => {
                let Some(raw_pin) = prop.properties.get("PACKAGE_PIN") else {
                    continue;
                };
                let normalized_pin = raw_pin.trim().to_ascii_uppercase();

                if !seen_ports.insert(prop.port_name.clone()) {
                    errors.push(DrcDiagnostic {
                        line: prop.line,
                        port_name: prop.port_name.clone(),
                        kind: DrcErrorKind::DuplicatePort {
                            port: prop.port_name.clone(),
                        },
                    });
                    continue;
                }

                if !seen_package_pins.insert(normalized_pin.clone()) {
                    errors.push(DrcDiagnostic {
                        line: prop.line,
                        port_name: prop.port_name.clone(),
                        kind: DrcErrorKind::DuplicatePackagePin {
                            pin: normalized_pin,
                        },
                    });
                    continue;
                }

                if mode == TargetMode::RealFpga {
                    let lower_port = prop.port_name.to_ascii_lowercase();
                    let direction = if lower_port.contains("clk") {
                        PinDirection::Clock
                    } else if lower_port.contains("led")
                        || lower_port.starts_with("ld")
                        || lower_port.contains("out")
                    {
                        PinDirection::Output
                    } else {
                        PinDirection::Input
                    };

                    bindings.push(ResolvedBinding {
                        port_name: prop.port_name.clone(),
                        package_pin: normalized_pin,
                        esp32_gpio: 0,
                        direction,
                        virtual_peripheral: None,
                        control_mode: PinControlMode::Virtual,
                        bit_index: None,
                    });
                    continue;
                }

                let (esp32_gpio, direction, virtual_peripheral) =
                    if let Some(entry) = lookup_z720_pin(&normalized_pin) {
                        (
                            entry.esp32_gpio,
                            entry.peripheral.direction(),
                            Some(entry.peripheral),
                        )
                    } else if normalized_pin.eq_ignore_ascii_case("K19") {
                        (43, PinDirection::Input, None)
                    } else if normalized_pin.eq_ignore_ascii_case("K18") {
                        (44, PinDirection::Input, None)
                    } else if let Some(gpio) = parse_direct_gpio(&normalized_pin) {
                        match classify_esp32_gpio(gpio) {
                            Esp32GpioClass::Safe => (gpio, PinDirection::Output, None),
                            Esp32GpioClass::Strapping => {
                                warnings.push(DrcDiagnostic {
                                    line: prop.line,
                                    port_name: prop.port_name.clone(),
                                    kind: DrcWarningKind::StrappingPin { gpio },
                                });
                                (gpio, PinDirection::Output, None)
                            }
                            Esp32GpioClass::NativeUsb => {
                                errors.push(DrcDiagnostic {
                                    line: prop.line,
                                    port_name: prop.port_name.clone(),
                                    kind: DrcErrorKind::NativeUsbPin { gpio },
                                });
                                continue;
                            }
                            Esp32GpioClass::FlashOrPsram => {
                                errors.push(DrcDiagnostic {
                                    line: prop.line,
                                    port_name: prop.port_name.clone(),
                                    kind: DrcErrorKind::FlashOrPsramPin { gpio },
                                });
                                continue;
                            }
                            Esp32GpioClass::ReservedOrInvalid => {
                                errors.push(DrcDiagnostic {
                                    line: prop.line,
                                    port_name: prop.port_name.clone(),
                                    kind: DrcErrorKind::UnsafeOrReservedGpio { gpio },
                                });
                                continue;
                            }
                        }
                    } else {
                        errors.push(DrcDiagnostic {
                            line: prop.line,
                            port_name: prop.port_name.clone(),
                            kind: DrcErrorKind::UnrecognizedPackagePin {
                                pin: normalized_pin,
                            },
                        });
                        continue;
                    };

                if let Some(_existing_port) = seen_gpios.get(&esp32_gpio) {
                    errors.push(DrcDiagnostic {
                        line: prop.line,
                        port_name: prop.port_name.clone(),
                        kind: DrcErrorKind::DuplicateGpio { gpio: esp32_gpio },
                    });
                    continue;
                }
                seen_gpios.insert(esp32_gpio, prop.port_name.clone());

                let control_mode = match direction {
                    PinDirection::Input => PinControlMode::PhysicalLocked,
                    PinDirection::Output | PinDirection::Clock => PinControlMode::Virtual,
                };

                let bit_index = match virtual_peripheral {
                    Some(vp) => vp.bit_index(),
                    None => crate::board::canonical_pin_bit_index(&normalized_pin).or_else(|| {
                        if direction == PinDirection::Output {
                            let bit = next_custom_out_bit;
                            next_custom_out_bit = next_custom_out_bit.saturating_add(1);
                            Some(bit)
                        } else {
                            None
                        }
                    }),
                };

                if direction == PinDirection::Output {
                    if let Some(bit_index) = bit_index {
                        auto_telemetry_outputs.push(TelemetryOutput {
                            port_name: prop.port_name.clone(),
                            virtual_peripheral,
                            bit_index,
                            esp32_gpio,
                        });
                    }
                }

                bindings.push(ResolvedBinding {
                    port_name: prop.port_name.clone(),
                    package_pin: normalized_pin,
                    esp32_gpio,
                    direction,
                    virtual_peripheral,
                    control_mode,
                    bit_index,
                });
            }
            XdcStatement::CreateClock(clk) => {
                clocks.push(ClockConstraint {
                    name: clk.name.clone(),
                    port_name: clk.port_name.clone(),
                    period_ns: clk.period_ns,
                    frequency_mhz: 1000.0 / clk.period_ns,
                });
            }
        }
    }

    DrcReport {
        bindings,
        auto_telemetry_outputs,
        clocks,
        errors,
        warnings,
    }
}
