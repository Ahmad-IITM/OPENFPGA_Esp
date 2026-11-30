use serde::{Deserialize, Serialize};

/// Signal direction on the Virtual Z7-20 / ESP32-S3 target.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PinDirection {
    Input,
    Output,
    Clock,
}

/// Interactive peripherals available on the Virtual Z7-20 board.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum VirtualPeripheral {
    Sw0,
    Sw1,
    Btn0,
    Btn1,
    Btn2,
    Btn3,
    Ld0,
    Ld1,
    Ld2,
    Ld3,
    Ld4R,
    Ld4G,
    Ld4B,
    Ld5R,
    Ld5G,
    Ld5B,
    SysClk,
    PmodJa0,
    PmodJa1,
    PmodJa2,
    PmodJa3,
    PmodJb0,
    PmodJb1,
}

impl VirtualPeripheral {
    /// Return the signal direction for this peripheral.
    pub const fn direction(self) -> PinDirection {
        match self {
            Self::Sw0
            | Self::Sw1
            | Self::Btn0
            | Self::Btn1
            | Self::Btn2
            | Self::Btn3 => PinDirection::Input,
            Self::Ld0
            | Self::Ld1
            | Self::Ld2
            | Self::Ld3
            | Self::Ld4R
            | Self::Ld4G
            | Self::Ld4B
            | Self::Ld5R
            | Self::Ld5G
            | Self::Ld5B
            | Self::PmodJa0
            | Self::PmodJa1
            | Self::PmodJa2
            | Self::PmodJa3
            | Self::PmodJb0
            | Self::PmodJb1 => PinDirection::Output,
            Self::SysClk => PinDirection::Clock,
        }
    }

    /// Deterministic bit index in the USB-CDC virtual I/O packet.
    ///
    /// - Inputs (`SW0–SW1`, `BTN0–BTN3`) occupy bits `0..=5` of the input bitmask.
    /// - Outputs (`LD0–LD3`, `LD4_RGB`, `LD5_RGB`, `PMOD_JA/JB`) occupy bits `0..=15` of the output bitmask.
    /// - `SysClk` does not occupy a user I/O bitmask slot.
    pub const fn bit_index(self) -> Option<u8> {
        match self {
            Self::Sw0 => Some(0),
            Self::Sw1 => Some(1),
            Self::Btn0 => Some(2),
            Self::Btn1 => Some(3),
            Self::Btn2 => Some(4),
            Self::Btn3 => Some(5),
            Self::Ld0 => Some(0),
            Self::Ld1 => Some(1),
            Self::Ld2 => Some(2),
            Self::Ld3 => Some(3),
            Self::Ld4R => Some(4),
            Self::Ld4G => Some(5),
            Self::Ld4B => Some(6),
            Self::Ld5R => Some(7),
            Self::Ld5G => Some(8),
            Self::Ld5B => Some(9),
            Self::PmodJa0 => Some(10),
            Self::PmodJa1 => Some(11),
            Self::PmodJa2 => Some(12),
            Self::PmodJa3 => Some(13),
            Self::PmodJb0 => Some(14),
            Self::PmodJb1 => Some(15),
            Self::SysClk => None,
        }
    }
}

/// Static pin mapping entry from a Z7-20 package pin to an ESP32-S3 N16R8 GPIO.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Z720PinEntry {
    pub package_pin: &'static str,
    pub peripheral: VirtualPeripheral,
    pub esp32_gpio: u8,
}

/// Complete Virtual Z7-20 package-pin to safe ESP32-S3 N16R8 GPIO mapping table.
pub const Z720_PIN_MAP: &[Z720PinEntry] = &[
    // Slide switches (Input)
    Z720PinEntry {
        package_pin: "M20",
        peripheral: VirtualPeripheral::Sw0,
        esp32_gpio: 1,
    },
    Z720PinEntry {
        package_pin: "M19",
        peripheral: VirtualPeripheral::Sw1,
        esp32_gpio: 2,
    },
    // Pushbuttons (Input)
    Z720PinEntry {
        package_pin: "D19",
        peripheral: VirtualPeripheral::Btn0,
        esp32_gpio: 4,
    },
    Z720PinEntry {
        package_pin: "D20",
        peripheral: VirtualPeripheral::Btn1,
        esp32_gpio: 5,
    },
    Z720PinEntry {
        package_pin: "L20",
        peripheral: VirtualPeripheral::Btn2,
        esp32_gpio: 6,
    },
    Z720PinEntry {
        package_pin: "L19",
        peripheral: VirtualPeripheral::Btn3,
        esp32_gpio: 7,
    },
    // Green LEDs (Output)
    Z720PinEntry {
        package_pin: "R14",
        peripheral: VirtualPeripheral::Ld0,
        esp32_gpio: 8,
    },
    Z720PinEntry {
        package_pin: "P14",
        peripheral: VirtualPeripheral::Ld1,
        esp32_gpio: 9,
    },
    Z720PinEntry {
        package_pin: "N16",
        peripheral: VirtualPeripheral::Ld2,
        esp32_gpio: 10,
    },
    Z720PinEntry {
        package_pin: "M14",
        peripheral: VirtualPeripheral::Ld3,
        esp32_gpio: 11,
    },
    // RGB LED 4 (Output)
    Z720PinEntry {
        package_pin: "N15",
        peripheral: VirtualPeripheral::Ld4R,
        esp32_gpio: 12,
    },
    Z720PinEntry {
        package_pin: "G17",
        peripheral: VirtualPeripheral::Ld4G,
        esp32_gpio: 13,
    },
    Z720PinEntry {
        package_pin: "L15",
        peripheral: VirtualPeripheral::Ld4B,
        esp32_gpio: 14,
    },
    // RGB LED 5 (Output)
    Z720PinEntry {
        package_pin: "M15",
        peripheral: VirtualPeripheral::Ld5R,
        esp32_gpio: 15,
    },
    Z720PinEntry {
        package_pin: "L14",
        peripheral: VirtualPeripheral::Ld5G,
        esp32_gpio: 16,
    },
    Z720PinEntry {
        package_pin: "G14",
        peripheral: VirtualPeripheral::Ld5B,
        esp32_gpio: 17,
    },
    // System Clock
    Z720PinEntry {
        package_pin: "H16",
        peripheral: VirtualPeripheral::SysClk,
        esp32_gpio: 18,
    },
    // Extra Pmod Header Pins (non-multimedia; HDMI/Audio/Ethernet/USB/SD excluded)
    Z720PinEntry {
        package_pin: "Y18",
        peripheral: VirtualPeripheral::PmodJa0,
        esp32_gpio: 21,
    },
    Z720PinEntry {
        package_pin: "Y19",
        peripheral: VirtualPeripheral::PmodJa1,
        esp32_gpio: 38,
    },
    Z720PinEntry {
        package_pin: "Y16",
        peripheral: VirtualPeripheral::PmodJa2,
        esp32_gpio: 39,
    },
    Z720PinEntry {
        package_pin: "Y17",
        peripheral: VirtualPeripheral::PmodJa3,
        esp32_gpio: 40,
    },
    Z720PinEntry {
        package_pin: "W14",
        peripheral: VirtualPeripheral::PmodJb0,
        esp32_gpio: 41,
    },
    Z720PinEntry {
        package_pin: "Y14",
        peripheral: VirtualPeripheral::PmodJb1,
        esp32_gpio: 42,
    },
];

/// Look up a Z7-20 package pin (case-insensitive) in [`Z720_PIN_MAP`].
pub fn lookup_z720_pin(package_pin: &str) -> Option<Z720PinEntry> {
    Z720_PIN_MAP
        .iter()
        .copied()
        .find(|entry| entry.package_pin.eq_ignore_ascii_case(package_pin))
}

/// Classification of an ESP32-S3 N16R8 GPIO under DRC rules.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Esp32GpioClass {
    /// Safe assignable GPIO (`GPIO1–2`, `GPIO4–18`, `GPIO21`, `GPIO38–42`).
    Safe,
    /// Strapping pin (`GPIO0`, `GPIO3`, `GPIO45`, `GPIO46`) — emits a DRC warning.
    Strapping,
    /// Native USB D-/D+ (`GPIO19`, `GPIO20`) — emits a DRC hard error.
    NativeUsb,
    /// Embedded Flash / Octal PSRAM (`GPIO26–GPIO37`) — emits a DRC hard error.
    FlashOrPsram,
    /// Reserved, UART0, or out-of-range GPIO — emits a DRC hard error.
    ReservedOrInvalid,
}

/// Classify an ESP32-S3 N16R8 GPIO number.
pub const fn classify_esp32_gpio(gpio: u8) -> Esp32GpioClass {
    match gpio {
        1..=2 | 4..=18 | 21 | 38..=42 => Esp32GpioClass::Safe,
        0 | 3 | 45 | 46 => Esp32GpioClass::Strapping,
        19 | 20 => Esp32GpioClass::NativeUsb,
        26..=37 => Esp32GpioClass::FlashOrPsram,
        _ => Esp32GpioClass::ReservedOrInvalid,
    }
}

/// Parse a direct `GPIO<N>` identifier (e.g., `"GPIO19"` or `"gpio4"`).
pub fn parse_direct_gpio(pin: &str) -> Option<u8> {
    let upper = pin.trim().to_ascii_uppercase();
    let num_str = upper.strip_prefix("GPIO")?;
    num_str.parse::<u8>().ok()
}
