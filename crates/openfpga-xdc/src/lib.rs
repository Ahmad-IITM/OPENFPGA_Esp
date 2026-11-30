//! XDC constraint parsing, Virtual Z7-20 pin mapping, and ESP32-S3 N16R8 DRC.

pub mod board;
pub mod drc;
pub mod parser;

pub use board::{
    classify_esp32_gpio, lookup_z720_pin, parse_direct_gpio, Esp32GpioClass, PinDirection,
    VirtualPeripheral, Z720PinEntry, Z720_PIN_MAP,
};
pub use drc::{
    validate_statements, validate_statements_with_mode, validate_xdc, validate_xdc_with_mode,
    BitmaskEntry, ClockConstraint, DrcDiagnostic, DrcErrorKind, DrcReport, DrcWarningKind,
    PinControlMode, ResolvedBinding, TargetMode, TelemetryOutput, UsbCdcBitmaskMap,
};
pub use parser::{
    parse_xdc, CreateClockStmt, SetPropertyStmt, XdcParseError, XdcStatement,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valid_z720_xdc_and_clock_parsing() {
        let xdc = r#"
# Virtual Z7-20 System Clock
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }];

# Switches (single-property and dict variants)
set_property PACKAGE_PIN M20 [get_ports sw0]
set_property -dict { PACKAGE_PIN M19 IOSTANDARD LVCMOS33 } [get_ports { sw1 }]

# Pushbuttons
set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn0 }]
set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports { btn1 }]
set_property -dict { PACKAGE_PIN L20 IOSTANDARD LVCMOS33 } [get_ports { btn2 }]
set_property -dict { PACKAGE_PIN L19 IOSTANDARD LVCMOS33 } [get_ports { btn3 }]

# Green LEDs
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld0 }]
set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports { ld1 }]
set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports { ld2 }]
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports { ld3 }]

# RGB LEDs
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }]
set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }]
set_property -dict { PACKAGE_PIN L15 IOSTANDARD LVCMOS33 } [get_ports { ld4_b }]
set_property -dict { PACKAGE_PIN M15 IOSTANDARD LVCMOS33 } [get_ports { ld5_r }]
set_property -dict { PACKAGE_PIN L14 IOSTANDARD LVCMOS33 } [get_ports { ld5_g }]
set_property -dict { PACKAGE_PIN G14 IOSTANDARD LVCMOS33 } [get_ports { ld5_b }]
"#;

        let report = validate_xdc(xdc).expect("XDC should parse cleanly");
        assert!(report.is_valid(), "expected no DRC errors: {:?}", report.errors);
        assert!(report.warnings.is_empty());
        assert_eq!(report.bindings.len(), 17);
        assert_eq!(report.clocks.len(), 1);
        assert_eq!(report.clocks[0].name, "sys_clk_pin");
        assert_eq!(report.clocks[0].port_name, "sysclk");
        assert!((report.clocks[0].period_ns - 8.0).abs() < 1e-6);
        assert!((report.clocks[0].frequency_mhz - 125.0).abs() < 1e-6);
    }

    #[test]
    fn physical_locked_input_arbitration_and_auto_telemetry() {
        let xdc = r#"
set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw0 }]
set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn0 }]
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld0 }]
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }]
"#;
        let report = validate_xdc(xdc).expect("XDC should parse");
        assert!(report.is_valid());

        let sw0 = report.bindings.iter().find(|b| b.port_name == "sw0").unwrap();
        assert_eq!(sw0.control_mode, PinControlMode::PhysicalLocked);
        assert_eq!(sw0.virtual_peripheral, Some(VirtualPeripheral::Sw0));
        assert_eq!(sw0.bit_index, Some(0));

        let btn0 = report.bindings.iter().find(|b| b.port_name == "btn0").unwrap();
        assert_eq!(btn0.control_mode, PinControlMode::PhysicalLocked);
        assert_eq!(btn0.virtual_peripheral, Some(VirtualPeripheral::Btn0));
        assert_eq!(btn0.bit_index, Some(2));

        let ld0 = report.bindings.iter().find(|b| b.port_name == "ld0").unwrap();
        assert_eq!(ld0.control_mode, PinControlMode::Virtual);
        assert_eq!(ld0.virtual_peripheral, Some(VirtualPeripheral::Ld0));

        assert_eq!(report.auto_telemetry_outputs.len(), 2);
        assert_eq!(report.auto_telemetry_outputs[0].port_name, "ld0");
        assert_eq!(report.auto_telemetry_outputs[0].bit_index, 0);
        assert_eq!(report.auto_telemetry_outputs[0].esp32_gpio, 8);
        assert_eq!(report.auto_telemetry_outputs[1].port_name, "ld4_r");
        assert_eq!(report.auto_telemetry_outputs[1].bit_index, 4);
        assert_eq!(report.auto_telemetry_outputs[1].esp32_gpio, 12);

        let bitmask = report.usb_cdc_bitmask_map();
        assert_eq!(bitmask.inputs.len(), 2);
        assert_eq!(bitmask.inputs[0].bit_index, 0);
        assert_eq!(bitmask.inputs[1].bit_index, 2);
        assert_eq!(bitmask.outputs.len(), 2);
        assert_eq!(bitmask.outputs[0].bit_index, 0);
        assert_eq!(bitmask.outputs[1].bit_index, 4);
    }

    #[test]
    fn duplicate_pin_produces_hard_error() {
        let xdc = r#"
set_property PACKAGE_PIN M20 [get_ports sw0]
set_property PACKAGE_PIN M20 [get_ports sw1]
"#;
        let report = validate_xdc(xdc).expect("XDC should parse");
        assert!(!report.is_valid());
        assert_eq!(report.errors.len(), 1);
        assert_eq!(
            report.errors[0].kind,
            DrcErrorKind::DuplicatePackagePin {
                pin: "M20".to_string()
            }
        );
    }

    #[test]
    fn blocked_usb_psram_and_unrecognized_pins_produce_hard_errors() {
        let xdc = r#"
set_property PACKAGE_PIN GPIO19 [get_ports usb_dm]
set_property PACKAGE_PIN GPIO20 [get_ports usb_dp]
set_property PACKAGE_PIN GPIO26 [get_ports psram_cs]
set_property PACKAGE_PIN GPIO37 [get_ports psram_d7]
set_property PACKAGE_PIN Z99 [get_ports bad_pin]
"#;
        let report = validate_xdc(xdc).expect("XDC should parse");
        assert!(!report.is_valid());
        assert_eq!(report.errors.len(), 5);
        assert_eq!(report.errors[0].kind, DrcErrorKind::NativeUsbPin { gpio: 19 });
        assert_eq!(report.errors[1].kind, DrcErrorKind::NativeUsbPin { gpio: 20 });
        assert_eq!(report.errors[2].kind, DrcErrorKind::FlashOrPsramPin { gpio: 26 });
        assert_eq!(report.errors[3].kind, DrcErrorKind::FlashOrPsramPin { gpio: 37 });
        assert_eq!(
            report.errors[4].kind,
            DrcErrorKind::UnrecognizedPackagePin {
                pin: "Z99".to_string()
            }
        );
    }

    #[test]
    fn strapping_pins_produce_warnings_without_failing_drc() {
        let xdc = r#"
set_property PACKAGE_PIN GPIO0 [get_ports strap0]
set_property PACKAGE_PIN GPIO3 [get_ports strap3]
set_property PACKAGE_PIN GPIO45 [get_ports strap45]
set_property PACKAGE_PIN GPIO46 [get_ports strap46]
"#;
        let report = validate_xdc(xdc).expect("XDC should parse");
        assert!(report.is_valid(), "strapping pins should warn, not error");
        assert_eq!(report.warnings.len(), 4);
        assert_eq!(report.warnings[0].kind, DrcWarningKind::StrappingPin { gpio: 0 });
        assert_eq!(report.warnings[1].kind, DrcWarningKind::StrappingPin { gpio: 3 });
        assert_eq!(report.warnings[2].kind, DrcWarningKind::StrappingPin { gpio: 45 });
        assert_eq!(report.warnings[3].kind, DrcWarningKind::StrappingPin { gpio: 46 });
    }

    #[test]
    fn real_fpga_mode_accepts_custom_pins_and_catches_duplicates() {
        let xdc = r#"
set_property BITSTREAM.GENERAL.COMPRESS TRUE [current_design]
set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports { clk }]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports { clk }]
set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports { led0 }]
set_property -dict { PACKAGE_PIN E3 IOSTANDARD LVCMOS33 } [get_ports { sw0 }]
"#;
        let report = validate_xdc_with_mode(xdc, TargetMode::RealFpga).unwrap();
        assert!(report.is_valid(), "unexpected errors: {:?}", report.errors);
        assert_eq!(report.bindings.len(), 3);
        assert_eq!(report.clocks.len(), 1);
        assert_eq!(report.bindings[0].package_pin, "W5");
        assert_eq!(report.bindings[1].package_pin, "U16");
        assert_eq!(report.bindings[2].package_pin, "E3");

        let dup_xdc = r#"
set_property PACKAGE_PIN W5 [get_ports clk_a]
set_property PACKAGE_PIN W5 [get_ports clk_b]
"#;
        let dup_report = validate_xdc_with_mode(dup_xdc, TargetMode::RealFpga).unwrap();
        assert!(!dup_report.is_valid());
        assert_eq!(
            dup_report.errors[0].kind,
            DrcErrorKind::DuplicatePackagePin {
                pin: "W5".to_string()
            }
        );
    }

    #[test]
    fn z720_pin_map_has_unique_safe_non_multimedia_gpios() {
        use std::collections::HashSet;
        let mut pins = HashSet::new();
        let mut gpios = HashSet::new();

        for entry in Z720_PIN_MAP {
            assert!(
                pins.insert(entry.package_pin),
                "duplicate package_pin {}",
                entry.package_pin
            );
            assert!(
                gpios.insert(entry.esp32_gpio),
                "duplicate esp32_gpio {}",
                entry.esp32_gpio
            );
            assert_eq!(
                classify_esp32_gpio(entry.esp32_gpio),
                Esp32GpioClass::Safe,
                "GPIO{} must be in the safe assignable pool",
                entry.esp32_gpio
            );
        }
        assert_eq!(Z720_PIN_MAP.len(), 23);
    }

    #[test]
    fn commented_xdc_lines_are_inactive_and_skip_led_gpio_drive() {
        let commented = r#"
# LD0 | Z7-20 Pin: R14 | ESP32-S3 GPIO: GPIO08 | Optional LED-to-GPIO drive
# set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
# JA0 | Z7-20 Pin: Y18 | ESP32-S3 GPIO: GPIO21 | Extra Pmod Header
# set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports { ja[0] }];
"#;
        let inactive = validate_xdc(commented).unwrap();
        assert!(inactive.is_valid());
        assert!(inactive.bindings.is_empty());
        assert!(inactive.auto_telemetry_outputs.is_empty());

        let uncommented = r#"
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports { ja[0] }];
"#;
        let active = validate_xdc(uncommented).unwrap();
        assert!(active.is_valid());
        assert_eq!(active.bindings.len(), 2);
        assert_eq!(active.auto_telemetry_outputs.len(), 2);
        assert_eq!(active.auto_telemetry_outputs[0].esp32_gpio, 8);
        assert_eq!(active.auto_telemetry_outputs[1].esp32_gpio, 21);
    }
}
