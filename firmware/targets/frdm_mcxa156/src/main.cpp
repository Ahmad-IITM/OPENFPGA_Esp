// OpenFPGA-ESP NXP FRDM-MCXA156 (MCXA156VLL, Cortex-M33 @ 96 MHz, 1 MB Flash, 128 KB SRAM)
// Unified CXXRTL HIL Firmware HAL:
// - Uses generated `pin_map.h` and `design_cxxrtl.cpp` in `include/`
// - LPUART0 MCU-Link VCOM (P0_2 / P0_3) COBS + CRC16-CCITT-FALSE telemetry & control
// - Per-bit mixed input muxing (HW_INPUT_MASK + virtual_override_mask + VIRT_REL / VIRT_REL_ALL)
// - Dual mirrored outputs (HW_OUTPUT_MASK physical GPIOs + Virtual Z7-20 Board + 1024-sample HLA)
// - Zero-pin 1024-sample in-SRAM HLA/VLA (ILA_PROBES, ILA_CFG, ILA_ARM, ILA_IMM, ILA_DUMP)

#include <cstdint>
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#if defined(__ZEPHYR__)
#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/uart.h>
#endif

#include "pin_map.h"
#include "design_cxxrtl.cpp"

namespace {

constexpr size_t MAX_ILA_SAMPLES = 1024;

// MCXA156 GPIO0..GPIO4 base addresses (NXP MCXA156 Reference Manual)
constexpr uintptr_t MCXA_GPIO_BASES[5] = {
    0x40094000u, // GPIO0 (P0_0..P0_3 reserved for SWD & LPUART0 VCOM)
    0x40095000u, // GPIO1
    0x40096000u, // GPIO2
    0x40097000u, // GPIO3
    0x40098000u, // GPIO4
};

// MCXA156 PORT0..PORT4 PCR base addresses
constexpr uintptr_t MCXA_PORT_BASES[5] = {
    0x400B0000u, // PORT0
    0x400B1000u, // PORT1
    0x400B2000u, // PORT2
    0x400B3000u, // PORT3
    0x400B4000u, // PORT4
};

// LPUART0 base address (P0_2 RX, P0_3 TX -> MCU-Link VCOM)
constexpr uintptr_t MCXA_LPUART0_BASE = 0x4009A000u;

struct McxaGpioRegs {
    volatile uint32_t PDOR;
    volatile uint32_t PSOR;
    volatile uint32_t PCOR;
    volatile uint32_t PTOR;
    volatile uint32_t PDIR;
    volatile uint32_t PDDR;
};

inline volatile uint32_t* mcxa_pcr(uint8_t port, uint8_t pin) {
    return reinterpret_cast<volatile uint32_t*>(MCXA_PORT_BASES[port] + static_cast<uint32_t>(pin) * 4u);
}

inline McxaGpioRegs* mcxa_gpio(uint8_t port) {
    return reinterpret_cast<McxaGpioRegs*>(MCXA_GPIO_BASES[port]);
}

inline void mcxa_init_pin(uint8_t port, uint8_t pin, bool is_output) {
    if (port >= 5 || pin >= 32) return;
    // Exclude P0_0/P0_1 (SWD) and P0_2/P0_3 (LPUART0 MCU-Link VCOM)
    if (port == 0 && pin <= 3) return;
    // MUX = 000 (GPIO), IBE = 1 for input buffer
    *mcxa_pcr(port, pin) = is_output ? 0x00000000u : 0x00001003u; // PE=1, PS=1 pull-up for active-low / idle
    McxaGpioRegs* g = mcxa_gpio(port);
    if (is_output) {
        g->PDDR |= (1u << pin);
    } else {
        g->PDDR &= ~(1u << pin);
    }
}

inline bool mcxa_read_pin(uint8_t port, uint8_t pin, bool active_low) {
    if (port >= 5 || pin >= 32) return false;
    bool raw = (mcxa_gpio(port)->PDIR & (1u << pin)) != 0;
    return active_low ? !raw : raw;
}

inline void mcxa_write_pin(uint8_t port, uint8_t pin, bool active_low, bool logical_high) {
    if (port >= 5 || pin >= 32) return;
    if (port == 0 && pin <= 3) return;
    bool phys_high = active_low ? !logical_high : logical_high;
    if (phys_high) {
        mcxa_gpio(port)->PSOR = (1u << pin);
    } else {
        mcxa_gpio(port)->PCOR = (1u << pin);
    }
}

inline void vcom_write_byte(uint8_t b) {
#if defined(__ZEPHYR__)
    const struct device* uart = DEVICE_DT_GET(DT_CHOSEN(zephyr_console));
    if (device_is_ready(uart)) {
        uart_poll_out(uart, b);
    }
#else
    volatile uint32_t* stat = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x14u);
    volatile uint32_t* data = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x1Cu);
    while ((*stat & (1u << 23)) == 0) {} // TDRE
    *data = b;
#endif
}

inline bool vcom_read_byte(uint8_t& out_b) {
#if defined(__ZEPHYR__)
    const struct device* uart = DEVICE_DT_GET(DT_CHOSEN(zephyr_console));
    unsigned char ch = 0;
    if (device_is_ready(uart) && uart_poll_in(uart, &ch) == 0) {
        out_b = static_cast<uint8_t>(ch);
        return true;
    }
    return false;
#else
    volatile uint32_t* stat = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x14u);
    volatile uint32_t* data = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x1Cu);
    if ((*stat & (1u << 21)) != 0) { // RDRF
        out_b = static_cast<uint8_t>(*data & 0xFFu);
        return true;
    }
    return false;
#endif
}

inline void vcom_write_str(const char* s) {
    while (*s) {
        vcom_write_byte(static_cast<uint8_t>(*s++));
    }
}

volatile uint16_t virtual_in_word = 0;
volatile uint16_t virtual_override_mask = 0;
volatile uint8_t  g_clock_control = 1; // 1 = Run
volatile uint16_t out_word = 0;
volatile uint16_t eff_in = 0;
volatile uint64_t g_sim_cycles = 0;

// Zero-pin 1024-sample in-SRAM HLA/VLA ring buffer (128 KB SRAM on MCXA156VLL)
uint16_t g_ila_ring_outputs[MAX_ILA_SAMPLES] = {};
uint16_t g_ila_ring_inputs[MAX_ILA_SAMPLES] = {};
size_t   g_ila_write_idx = 0;
size_t   g_ila_depth = MAX_ILA_SAMPLES;
bool     g_ila_armed = false;
bool     g_ila_triggered = false;

inline uint16_t resolve_hil_inputs(
    uint16_t physical_mask,
    uint16_t virtual_mask,
    uint16_t override_mask) {
    uint16_t hw_active = static_cast<uint16_t>(HW_INPUT_MASK & static_cast<uint16_t>(~override_mask));
    return (physical_mask & hw_active) |
           (virtual_mask & static_cast<uint16_t>(~hw_active));
}

uint16_t crc16_ccitt_false(const uint8_t* data, size_t len) {
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint16_t>(data[i]) << 8;
        for (int b = 0; b < 8; ++b) {
            crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
        }
    }
    return crc;
}

size_t cobs_encode(const uint8_t* src, size_t len, uint8_t* dst) {
    size_t read_idx = 0, write_idx = 1, code_idx = 0;
    uint8_t code = 1;
    while (read_idx < len) {
        if (src[read_idx] == 0) {
            dst[code_idx] = code;
            code = 1;
            code_idx = write_idx++;
            read_idx++;
        } else {
            dst[write_idx++] = src[read_idx++];
            if (++code == 0xFF) {
                dst[code_idx] = code;
                code = 1;
                code_idx = write_idx++;
            }
        }
    }
    dst[code_idx] = code;
    dst[write_idx++] = 0x00;
    return write_idx;
}

void dump_ila_samples() {
    char line[64];
    size_t count = (g_ila_depth <= MAX_ILA_SAMPLES) ? g_ila_depth : MAX_ILA_SAMPLES;
    vcom_write_str("ILA_DUMP_BEGIN\n");
    for (size_t i = 0; i < count; ++i) {
        size_t idx = (g_ila_write_idx + MAX_ILA_SAMPLES - count + i) % MAX_ILA_SAMPLES;
        std::snprintf(
            line,
            sizeof(line),
            "%u,%04X,%04X\n",
            static_cast<unsigned>(i),
            static_cast<unsigned>(g_ila_ring_inputs[idx]),
            static_cast<unsigned>(g_ila_ring_outputs[idx]));
        vcom_write_str(line);
    }
    vcom_write_str("ILA_DUMP_END\n");
}

void handle_control_line(const char* line) {
    if (std::strcmp(line, "VIRT_REL_ALL") == 0) {
        virtual_override_mask = 0;
    } else if (std::strncmp(line, "VIRT_REL ", 9) == 0) {
        uint16_t rel_mask = static_cast<uint16_t>(std::strtoul(line + 9, nullptr, 0));
        virtual_override_mask = static_cast<uint16_t>(virtual_override_mask & ~rel_mask);
    } else if (std::strcmp(line, "ILA_PROBES") == 0) {
        char buf[96];
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            std::snprintf(buf, sizeof(buf), "PROBE %s %s %d\n", b.port_name, b.is_output ? "OUT" : "IN", b.bit_index);
            vcom_write_str(buf);
        }
        vcom_write_str("ILA_PROBES_END\n");
    } else if (std::strncmp(line, "ILA_CFG ", 8) == 0) {
        unsigned depth = static_cast<unsigned>(std::strtoul(line + 8, nullptr, 0));
        g_ila_depth = (depth == 0 || depth > MAX_ILA_SAMPLES) ? MAX_ILA_SAMPLES : depth;
    } else if (std::strcmp(line, "ILA_ARM") == 0) {
        g_ila_armed = true;
        g_ila_triggered = false;
    } else if (std::strcmp(line, "ILA_IMM") == 0) {
        g_ila_armed = false;
        g_ila_triggered = true;
        dump_ila_samples();
    } else if (std::strcmp(line, "ILA_DUMP") == 0) {
        dump_ila_samples();
    }
}

void send_telemetry_frame(uint16_t seq, uint16_t physical_inputs_mask) {
    uint8_t raw[19] = {};
    raw[0] = 0x02; // DeviceTelemetryFrame
    raw[1] = static_cast<uint8_t>(seq & 0xFF);
    raw[2] = static_cast<uint8_t>(seq >> 8);
    raw[3] = static_cast<uint8_t>(out_word & 0xFF);
    raw[4] = static_cast<uint8_t>(out_word >> 8);
    raw[5] = static_cast<uint8_t>(physical_inputs_mask & 0xFF);
    raw[6] = static_cast<uint8_t>(physical_inputs_mask >> 8);
    uint64_t cyc = g_sim_cycles;
    for (int i = 0; i < 8; ++i) {
        raw[7 + i] = static_cast<uint8_t>((cyc >> (i * 8)) & 0xFF);
    }
    raw[15] = (g_clock_control == 1) ? 0x01 : 0x00;
    uint16_t crc = crc16_ccitt_false(raw, 16);
    raw[16] = static_cast<uint8_t>(crc & 0xFF);
    raw[17] = static_cast<uint8_t>(crc >> 8);

    uint8_t cobs[24] = {};
    size_t n = cobs_encode(raw, 18, cobs);
    for (size_t i = 0; i < n; ++i) {
        vcom_write_byte(cobs[i]);
    }
}

} // namespace

int main() {
    cxxrtl_design::OPENFPGA_CXXRTL_CLASS top;

    // Configure ONLY active (uncommented in .xdc) FRDM-MCXA156 physical pins
    for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
        const auto& b = OPENFPGA_PIN_BINDINGS[i];
        if (b.mcxa_port >= 5 || b.mcxa_pin >= 32) continue;
        mcxa_init_pin(b.mcxa_port, b.mcxa_pin, b.is_output);
    }

    char cmd_buf[64] = {};
    size_t cmd_len = 0;
    uint16_t telem_seq = 0;
    uint32_t tick_div = 0;

    for (;;) {
        uint8_t rx = 0;
        while (vcom_read_byte(rx)) {
            if (rx == '\n' || rx == '\r') {
                if (cmd_len > 0) {
                    cmd_buf[cmd_len] = '\0';
                    handle_control_line(cmd_buf);
                    cmd_len = 0;
                }
            } else if (cmd_len + 1 < sizeof(cmd_buf)) {
                cmd_buf[cmd_len++] = static_cast<char>(rx);
            }
        }

        uint16_t phys = 0;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (!b.is_output && b.is_physical_locked && b.bit_index >= 0 && b.bit_index < 16) {
                if (mcxa_read_pin(b.mcxa_port, b.mcxa_pin, b.mcxa_active_low)) {
                    phys |= (1u << b.bit_index);
                }
            }
        }

        if (g_clock_control == 1 || g_clock_control == 2) {
            eff_in = resolve_hil_inputs(phys, virtual_in_word, virtual_override_mask);
            top.step();
            g_sim_cycles++;
            g_ila_ring_inputs[g_ila_write_idx] = eff_in;
            g_ila_ring_outputs[g_ila_write_idx] = out_word;
            g_ila_write_idx = (g_ila_write_idx + 1) % MAX_ILA_SAMPLES;
            if (g_clock_control == 2) g_clock_control = 0;
        }

        // Mirrored outputs: drive active physical FRDM-MCXA156 pins in HW_OUTPUT_MASK
        uint16_t hw_out = out_word & HW_OUTPUT_MASK;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (b.is_output && b.bit_index >= 0 && b.bit_index < 16) {
                bool bit_val = ((hw_out >> b.bit_index) & 1u) != 0;
                mcxa_write_pin(b.mcxa_port, b.mcxa_pin, b.mcxa_active_low, bit_val);
            }
        }

        // Stream ~60 FPS telemetry to Virtual Z7-20 Board & HLA
        if (++tick_div >= 1000) {
            tick_div = 0;
            send_telemetry_frame(++telem_seq, phys);
        }
    }

    return 0;
}
