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
#include <type_traits>

#if defined(__ZEPHYR__)
#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/uart.h>
#endif

#include "pin_map.h"
#include "design_cxxrtl.cpp"

#if !defined(__ZEPHYR__)
extern "C" {
extern uint32_t _estack;
extern uint32_t _sidata;
extern uint32_t _sdata;
extern uint32_t _edata;
extern uint32_t _sbss;
extern uint32_t _ebss;
void __libc_init_array();
int main();

void Default_Handler() {
    for (;;) {}
}

void Reset_Handler_C() {
    uint32_t* src = &_sidata;
    uint32_t* dst = &_sdata;
    while (dst < &_edata) {
        *dst++ = *src++;
    }
    dst = &_sbss;
    while (dst < &_ebss) {
        *dst++ = 0;
    }
    __libc_init_array();
    main();
    for (;;) {}
}

__attribute__((naked)) void Reset_Handler() {
    __asm volatile(
        // Disable interrupts during early SRAM ECC & FPU init
        "cpsid i\n"
        // Set MSP to _estack
        "ldr r0, =_estack\n"
        "msr msp, r0\n"
        // Enable FPU (CPACR: 0xE000ED88 |= 0x00F00000)
        "ldr r0, =0xE000ED88\n"
        "ldr r1, [r0]\n"
        "orr r1, r1, #0x00F00000\n"
        "str r1, [r0]\n"
        // Set VTOR = 0x00000000 (0xE000ED08)
        "ldr r0, =0xE000ED08\n"
        "movs r1, #0\n"
        "str r1, [r0]\n"
        "dsb\n"
        "isb\n"
        // Initialize MCXA156 SRAM ECC by zeroing 0x20000000.._estack (0x2001E000) using registers only
        "ldr r0, =0x20000000\n"
        "ldr r1, =_estack\n"
        "movs r2, #0\n"
        "1:\n"
        "cmp r0, r1\n"
        "bhs 2f\n"
        "str r2, [r0], #4\n"
        "b 1b\n"
        "2:\n"
        "dsb\n"
        "cpsie i\n"
        "b Reset_Handler_C\n"
    );
}

__attribute__((section(".isr_vector"), used))
void (*const g_pfnVectors[])() = {
    reinterpret_cast<void (*)()>(&_estack),
    Reset_Handler,
    Default_Handler, // NMI
    Default_Handler, // HardFault
    Default_Handler, // MemManage
    Default_Handler, // BusFault
    Default_Handler, // UsageFault
    nullptr, nullptr, nullptr, nullptr,
    Default_Handler, // SVCall
    Default_Handler, // DebugMon
    nullptr,
    Default_Handler, // PendSV
    Default_Handler, // SysTick
};

// 16-byte Flash Configuration Field (FCF) at 0x00000400..0x0000040F
__attribute__((section(".flash_config"), used))
const uint32_t g_flash_config[4] = {
    0xFFFFFFFFu,
    0xFFFFFFFFu,
    0xFFFFFFFFu,
    0xFFFF3DFEu,
};
}
#endif

namespace {

constexpr size_t MAX_ILA_SAMPLES = 1024;

volatile bool g_pending_loadb = false;
uint32_t g_pending_loadb_addr = 0;
uint32_t g_pending_loadb_data = 0;
volatile bool g_pending_reg_read = false;
uint8_t g_pending_reg_idx = 0;

// MCXA156 MRCC0 (Peripheral Clock Control & Reset Release) base address
constexpr uintptr_t MCXA_MRCC0_BASE = 0x40091000u;

inline void mcxa_enable_gpio_clocks() {
#if !defined(__ZEPHYR__)
    // Ensure SYSCON->CLKUNLOCK (0x400913FC) = 0 (updates allowed to MRCC registers)
    *reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x3FCu) = 0u;
    // Release peripheral resets (RST0_SET / RST1_SET) and enable clock gates (CC0_SET / CC1_SET / ACC0 / ACC1)
    // in MRCC0 (0x40091000) for PORT0..PORT4, GPIO0..GPIO4, and LPUART0 before touching PCR/PDDR registers.
    volatile uint32_t* mrcc_rst0_set = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x04u);
    volatile uint32_t* mrcc_rst1_set = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x14u);
    volatile uint32_t* mrcc_cc0_set  = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x44u);
    volatile uint32_t* mrcc_cc1_set  = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x54u);
    volatile uint32_t* mrcc_acc0     = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x80u);
    volatile uint32_t* mrcc_acc1     = reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x84u);
    *mrcc_rst0_set = 0xFFFFFFFFu;
    *mrcc_rst1_set = 0xFFFFFFFFu;
    *mrcc_cc0_set  = 0xFFFFFFFFu;
    *mrcc_cc1_set  = 0xFFFFFFFFu;
    *mrcc_acc0     = 0xFFFFFFFFu;
    *mrcc_acc1     = 0xFFFFFFFFu;
    // Ungate LPUART0 functional clock (MRCC_LPUART0_CLKSEL = 0, MRCC_LPUART0_CLKDIV = 0)
    *reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x100u) = 0u;
    *reinterpret_cast<volatile uint32_t*>(MCXA_MRCC0_BASE + 0x104u) = 0u;
    __asm volatile("dsb sy" ::: "memory");
    __asm volatile("isb" ::: "memory");
#endif
}

// MCXA156 GPIO0..GPIO4 base addresses (verified from NXP MCXA156.xml SVD)
constexpr uintptr_t MCXA_GPIO_BASES[5] = {
    0x40102000u, // GPIO0 (P0_0..P0_3 reserved for SWD & LPUART0 VCOM)
    0x40103000u, // GPIO1
    0x40104000u, // GPIO2
    0x40105000u, // GPIO3
    0x40106000u, // GPIO4
};

// MCXA156 PORT0..PORT4 base addresses (verified from NXP MCXA156.xml SVD)
constexpr uintptr_t MCXA_PORT_BASES[5] = {
    0x400BC000u, // PORT0
    0x400BD000u, // PORT1
    0x400BE000u, // PORT2
    0x400BF000u, // PORT3
    0x400C0000u, // PORT4
};

// MCXA156 LPUART0 base address (verified from NXP MCXA156.xml SVD)
constexpr uintptr_t MCXA_LPUART0_BASE = 0x4009F000u;

// MCXA156 GPIO_Type register map (PDOR starts at offset +0x40 after VERID/PARAM/LOCK/PCNP/ICNP)
struct McxaGpioRegs {
    volatile uint32_t RESERVED0[16]; // 0x00..0x3C
    volatile uint32_t PDOR;          // 0x40
    volatile uint32_t PSOR;          // 0x44
    volatile uint32_t PCOR;          // 0x48
    volatile uint32_t PTOR;          // 0x4C
    volatile uint32_t PDIR;          // 0x50
    volatile uint32_t PDDR;          // 0x54
};

inline volatile uint32_t* mcxa_pcr(uint8_t port, uint8_t pin) {
    // PORT_Type PCR[0..31] starts at offset +0x80
    return reinterpret_cast<volatile uint32_t*>(MCXA_PORT_BASES[port] + 0x80u + static_cast<uint32_t>(pin) * 4u);
}

inline McxaGpioRegs* mcxa_gpio(uint8_t port) {
    return reinterpret_cast<McxaGpioRegs*>(MCXA_GPIO_BASES[port]);
}

inline void mcxa_init_lpuart0_vcom() {
#if !defined(__ZEPHYR__)
    // Preserve MCU-Link VCOM pins (P0_2 RX, P0_3 TX) on ALT2 (MUX=2) + IBE=1
    *mcxa_pcr(0, 2) = 0x00001200u;
    *mcxa_pcr(0, 3) = 0x00001200u;
    // Configure LPUART0 (0x4009F000) for 115200 baud from FRO_12M (12 MHz / (13 * 8) = 115385 baud)
    volatile uint32_t* lpuart_baud = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x10u);
    volatile uint32_t* lpuart_stat = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x14u);
    volatile uint32_t* lpuart_ctrl = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x18u);
    volatile uint32_t* lpuart_fifo = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x28u);
    *lpuart_ctrl = 0u;
    *lpuart_stat = 0x000F0000u; // Clear OR/NF/FE/PF flags
    *lpuart_baud = (12u << 24) | 8u; // OSR=12 (13x), SBR=8
    *lpuart_fifo = (*lpuart_fifo & ~0x0000C000u) | 0x0000C088u; // Enable & flush TX/RX FIFOs
    *lpuart_ctrl = (1u << 19) | (1u << 18); // TE | RE
#endif
}

inline void boot_delay_ms(uint32_t ms) {
    for (uint32_t m = 0; m < ms; ++m) {
        for (volatile uint32_t c = 0; c < 12000u; ++c) {
            __asm volatile("nop");
        }
    }
}

inline void mcxa_init_pin(uint8_t port, uint8_t pin, bool is_output, bool active_low) {
    if (port >= 5 || pin >= 32) return;
    // Exclude P0_0/P0_1 (SWD) and P0_2/P0_3 (LPUART0 MCU-Link VCOM)
    if (port == 0 && pin <= 3) return;
    // MUX = 000 (GPIO); inputs set IBE=1 (0x1000) + pull-up (PE=1, PS=1 -> 0x03) for active-low or pull-down (0x02)
    *mcxa_pcr(port, pin) = is_output
        ? 0x00000000u
        : (active_low ? 0x00001003u : 0x00001002u);
    McxaGpioRegs* g = mcxa_gpio(port);
    if (is_output) {
        // Initialize output to inactive state BEFORE enabling PDDR (active-low LEDs start HIGH = OFF)
        if (active_low) {
            g->PSOR = (1u << pin);
        } else {
            g->PCOR = (1u << pin);
        }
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
    for (uint32_t t = 0; t < 2000u && (*stat & (1u << 23)) == 0; ++t) {} // Bounded TDRE wait
    if ((*stat & (1u << 23)) != 0) {
        *data = b;
    }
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
    uint32_t s = *stat;
    if ((s & 0x000F0000u) != 0) {
        *stat = 0x000F0000u; // Clear OR/NF/FE/PF so RX never stalls
    }
    if ((s & (1u << 21)) != 0) { // RDRF
        out_b = static_cast<uint8_t>(*data & 0xFFu);
        return true;
    }
    return false;
#endif
}

inline void vcom_write_byte_blocking(uint8_t b) {
#if defined(__ZEPHYR__)
    vcom_write_byte(b);
#else
    volatile uint32_t* stat = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x14u);
    volatile uint32_t* data = reinterpret_cast<volatile uint32_t*>(MCXA_LPUART0_BASE + 0x1Cu);
    while ((*stat & (1u << 23)) == 0) {} // Wait for TDRE so zero bytes drop during burst dump
    *data = b;
#endif
}

inline void vcom_write_str(const char* s) {
    while (*s) {
        vcom_write_byte_blocking(static_cast<uint8_t>(*s++));
    }
}

volatile uint16_t virtual_in_word = 0;
volatile uint16_t virtual_override_mask = 0;
volatile uint8_t  g_clock_control = 1; // 1 = Run
volatile uint16_t out_word = 0;
volatile uint16_t eff_in = 0;
volatile uint64_t g_sim_cycles = 0;

// On-chip 1024-sample SRAM ring buffer & non-blocking HLA state machine (in .bss)
enum IlaState : uint8_t {
    ILA_IDLE = 0,
    ILA_FILL_PRE = 1,
    ILA_ARMED = 2,
    ILA_FILL_POST = 3,
    ILA_TRANSMITTING = 4,
};
enum IlaMode : uint8_t {
    ILA_MODE_IMMEDIATE = 0,
    ILA_MODE_TRIGGER = 1,
};
enum IlaOp : uint8_t {
    ILA_OP_RISING = 0,
    ILA_OP_FALLING = 1,
    ILA_OP_EQ1 = 2,
    ILA_OP_EQ0 = 3,
};

uint32_t g_ila_ring[MAX_ILA_SAMPLES] = {};
size_t   g_ila_write_idx = 0;
size_t   g_ila_count = 0;
size_t   g_ila_depth = 256;
size_t   g_ila_pre_samples = 64;
size_t   g_ila_post_rem = 0;
size_t   g_ila_trigger_idx = 0;
uint8_t  g_ila_probe_bit = 0;
uint8_t  g_ila_prev_bit = 0;
IlaState g_ila_state = ILA_IDLE;
IlaMode  g_ila_mode = ILA_MODE_TRIGGER;
IlaOp    g_ila_op = ILA_OP_RISING;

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

size_t cobs_decode(const uint8_t* src, size_t len, uint8_t* dst, size_t max_dst) {
    size_t read_idx = 0, write_idx = 0;
    while (read_idx < len) {
        uint8_t code = src[read_idx++];
        if (code == 0 || read_idx + (code - 1) > len) return 0;
        for (uint8_t i = 1; i < code; ++i) {
            if (write_idx >= max_dst) return 0;
            dst[write_idx++] = src[read_idx++];
        }
        if (code < 0xFF && read_idx < len) {
            if (write_idx >= max_dst) return 0;
            dst[write_idx++] = 0;
        }
    }
    return write_idx;
}

void send_pong_frame(uint16_t seq) {
    static constexpr char kBoardId[] = "FRDM-MCXA156";
    static constexpr uint8_t kBoardIdLen = sizeof(kBoardId) - 1;
    uint8_t raw[32] = {};
    raw[0] = 0x04; // Pong
    raw[1] = static_cast<uint8_t>(seq & 0xFF);
    raw[2] = static_cast<uint8_t>(seq >> 8);
    raw[3] = 1; // major
    raw[4] = 1; // minor
    raw[5] = 0; // patch
    raw[6] = kBoardIdLen;
    for (uint8_t i = 0; i < kBoardIdLen; ++i) {
        raw[7 + i] = static_cast<uint8_t>(kBoardId[i]);
    }
    size_t plen = 7 + kBoardIdLen;
    uint16_t crc = crc16_ccitt_false(raw, plen);
    raw[plen] = static_cast<uint8_t>(crc & 0xFF);
    raw[plen + 1] = static_cast<uint8_t>(crc >> 8);
    uint8_t cobs[40] = {};
    size_t n = cobs_encode(raw, plen + 2, cobs);
    for (size_t i = 0; i < n; ++i) {
        vcom_write_byte(cobs[i]);
    }
}

void handle_cobs_packet(const uint8_t* frame, size_t frame_len) {
    uint8_t dec[48] = {};
    size_t len = cobs_decode(frame, frame_len, dec, sizeof(dec));
    if (len < 3) return;
    size_t plen = len - 2;
    uint16_t actual_crc = static_cast<uint16_t>(dec[plen]) | (static_cast<uint16_t>(dec[plen + 1]) << 8);
    if (actual_crc != crc16_ccitt_false(dec, plen)) return;
    uint8_t ptype = dec[0];
    if (ptype == 0x01 && plen == 10) {
        // HostInputFrame: seq(2), virtual_inputs_mask(2), clock_control(1), target_hz(4)
        virtual_in_word = static_cast<uint16_t>(dec[3]) | (static_cast<uint16_t>(dec[4]) << 8);
        g_clock_control = dec[5];
    } else if (ptype == 0x03 && plen == 3) {
        // Ping: seq(2)
        uint16_t seq = static_cast<uint16_t>(dec[1]) | (static_cast<uint16_t>(dec[2]) << 8);
        send_pong_frame(seq);
    }
}

void dump_ila_samples() {
    char line[48];
    size_t count = (g_ila_depth >= 1 && g_ila_depth <= MAX_ILA_SAMPLES) ? g_ila_depth : MAX_ILA_SAMPLES;
    size_t start_idx = (g_ila_write_idx + MAX_ILA_SAMPLES - count) % MAX_ILA_SAMPLES;
    for (size_t i = 0; i < count; ++i) {
        size_t idx = (start_idx + i) % MAX_ILA_SAMPLES;
        std::snprintf(
            line,
            sizeof(line),
            "ILA_SAMPLE:%u:%08lX\n",
            static_cast<unsigned>(i),
            static_cast<unsigned long>(g_ila_ring[idx]));
        vcom_write_str(line);
    }
    std::snprintf(line, sizeof(line), "ILA_DONE:%u\n", static_cast<unsigned>(g_ila_trigger_idx));
    vcom_write_str(line);
}

void emit_out_frame(uint16_t mask) {
    char line[24];
    std::snprintf(line, sizeof(line), "OUT:%04X\n", static_cast<unsigned>(mask));
    vcom_write_str(line);
}

void emit_phys_in_frame(uint16_t phys_mask) {
    char line[28];
    std::snprintf(line, sizeof(line), "IN_PHYS:%04X\n", static_cast<unsigned>(phys_mask));
    vcom_write_str(line);
}

void handle_control_line(const char* line) {
    if (std::strncmp(line, "IN:", 3) == 0) {
        uint32_t mask = static_cast<uint32_t>(std::strtoul(line + 3, nullptr, 16));
        virtual_in_word = static_cast<uint16_t>(mask & 0xFFFFu);
    } else if (std::strncmp(line, "CLK:", 4) == 0) {
        g_clock_control = static_cast<uint8_t>(std::strtoul(line + 4, nullptr, 10));
    } else if (std::strncmp(line, "ILA_ARM:", 8) == 0) {
        // ILA_ARM:<mode>:<probe_bit>:<op>:<depth>:<pre_samples>
        const char* p = line + 8;
        char mode_str[16] = {};
        char op_str[16] = {};
        unsigned probe_bit = 0;
        unsigned depth = 256;
        unsigned pre = 64;

        const char* c1 = std::strchr(p, ':');
        if (!c1) return;
        size_t mlen = static_cast<size_t>(c1 - p);
        if (mlen >= sizeof(mode_str)) mlen = sizeof(mode_str) - 1;
        std::memcpy(mode_str, p, mlen);

        const char* c2 = std::strchr(c1 + 1, ':');
        if (!c2) return;
        probe_bit = static_cast<unsigned>(std::strtoul(c1 + 1, nullptr, 10));

        const char* c3 = std::strchr(c2 + 1, ':');
        if (!c3) return;
        size_t olen = static_cast<size_t>(c3 - (c2 + 1));
        if (olen >= sizeof(op_str)) olen = sizeof(op_str) - 1;
        std::memcpy(op_str, c2 + 1, olen);

        const char* c4 = std::strchr(c3 + 1, ':');
        if (!c4) return;
        depth = static_cast<unsigned>(std::strtoul(c3 + 1, nullptr, 10));
        pre = static_cast<unsigned>(std::strtoul(c4 + 1, nullptr, 10));

        if (depth == 0) depth = 256;
        if (depth > MAX_ILA_SAMPLES) depth = MAX_ILA_SAMPLES;
        if (pre >= depth) pre = depth - 1;
        if (probe_bit >= 32) probe_bit = 0;

        g_ila_mode = (std::strcmp(mode_str, "IMMEDIATE") == 0) ? ILA_MODE_IMMEDIATE : ILA_MODE_TRIGGER;
        if (std::strcmp(op_str, "FALLING") == 0) g_ila_op = ILA_OP_FALLING;
        else if (std::strcmp(op_str, "EQ1") == 0) g_ila_op = ILA_OP_EQ1;
        else if (std::strcmp(op_str, "EQ0") == 0) g_ila_op = ILA_OP_EQ0;
        else g_ila_op = ILA_OP_RISING;

        g_ila_probe_bit = static_cast<uint8_t>(probe_bit);
        g_ila_depth = depth;
        g_ila_pre_samples = pre;
        g_ila_write_idx = 0;
        g_ila_count = 0;
        g_ila_post_rem = 0;
        g_ila_trigger_idx = pre;
        g_ila_state = ILA_FILL_PRE;
    } else if (std::strcmp(line, "ILA_STOP") == 0) {
        g_ila_state = ILA_IDLE;
    } else if (std::strcmp(line, "VIRT_REL_ALL") == 0) {
        virtual_override_mask = 0;
    } else if (std::strncmp(line, "VIRT_REL ", 9) == 0) {
        uint16_t rel_mask = static_cast<uint16_t>(std::strtoul(line + 9, nullptr, 0));
        virtual_override_mask = static_cast<uint16_t>(virtual_override_mask & ~rel_mask);
    } else if (std::strncmp(line, "LOADB:", 6) == 0) {
        // LOADB:<hex_addr>:<hex_data> (supports 32-bit RV32I and 16-bit RV16I-Lite)
        const char* p = line + 6;
        const char* colon = std::strchr(p, ':');
        if (colon) {
            uint32_t addr = static_cast<uint32_t>(std::strtoul(p, nullptr, 16));
            uint32_t data = static_cast<uint32_t>(std::strtoul(colon + 1, nullptr, 16));
            g_pending_loadb_addr = addr;
            g_pending_loadb_data = data;
            g_pending_loadb = true;
        }
    } else if (std::strncmp(line, "REG:", 4) == 0) {
        g_pending_reg_idx = static_cast<uint8_t>(std::strtoul(line + 4, nullptr, 0) & 0x1Fu);
        g_pending_reg_read = true;
    }
}

// SFINAE detection for optional RV32I / RV16I-Lite IMEM & Register-File CXXRTL ports
template <typename T, typename = void>
struct has_imem_ports : std::false_type {};

template <typename T>
struct has_imem_ports<
    T,
    std::void_t<decltype(std::declval<T&>().p_imem__we),
                decltype(std::declval<T&>().p_imem__waddr),
                decltype(std::declval<T&>().p_imem__wdata),
                decltype(std::declval<T&>().p_sysclk)>> : std::true_type {};

template <typename T, typename = void>
struct has_reg_ports : std::false_type {};

template <typename T>
struct has_reg_ports<
    T,
    std::void_t<decltype(std::declval<T&>().p_reg__sel),
                decltype(std::declval<T&>().p_reg__out)>> : std::true_type {};

template <typename T, typename = void>
struct has_pc_instr_ports : std::false_type {};

template <typename T>
struct has_pc_instr_ports<
    T,
    std::void_t<decltype(std::declval<T&>().p_pc__out),
                decltype(std::declval<T&>().p_instr__out),
                decltype(std::declval<T&>().p_alu__out)>> : std::true_type {};

template <typename Top>
void sfinae_loadb_write(Top& top, uint32_t addr, uint32_t data) {
    if constexpr (has_imem_ports<Top>::value) {
        top.p_imem__we.set(1u);
        top.p_imem__waddr.set(addr);
        // Truncates cleanly to 16 bits for RV16I-Lite or full 32 bits for RV32I
        top.p_imem__wdata.set(data);
        top.p_sysclk.set(0u);
        top.step();
        top.p_sysclk.set(1u);
        top.step();
        top.p_imem__we.set(0u);
        top.p_sysclk.set(0u);
        top.step();
        char resp[48];
        std::snprintf(resp, sizeof(resp), "LOADB_OK:%02lX:%08lX\n",
                      static_cast<unsigned long>(addr & 0xFFu),
                      static_cast<unsigned long>(data));
        vcom_write_str(resp);
    } else {
        (void)top;
        (void)addr;
        (void)data;
        vcom_write_str("LOADB_ERR:NO_IMEM_PORTS\n");
    }
}

template <typename Top>
void sfinae_read_reg(Top& top, uint8_t reg_idx) {
    if constexpr (has_reg_ports<Top>::value) {
        top.p_reg__sel.set(static_cast<uint32_t>(reg_idx & 0x1Fu));
        top.eval();
        uint32_t reg_val = top.p_reg__out.template get<uint32_t>();
        if constexpr (has_pc_instr_ports<Top>::value) {
            uint32_t pc_val = top.p_pc__out.template get<uint32_t>();
            uint32_t instr_val = top.p_instr__out.template get<uint32_t>();
            uint32_t alu_val = top.p_alu__out.template get<uint32_t>();
            char resp[96];
            std::snprintf(resp, sizeof(resp), "REG:%u:%08lX:PC=%08lX:IR=%08lX:ALU=%08lX\n",
                          static_cast<unsigned>(reg_idx),
                          static_cast<unsigned long>(reg_val),
                          static_cast<unsigned long>(pc_val),
                          static_cast<unsigned long>(instr_val),
                          static_cast<unsigned long>(alu_val));
            vcom_write_str(resp);
        } else {
            char resp[40];
            std::snprintf(resp, sizeof(resp), "REG:%u:%08lX\n",
                          static_cast<unsigned>(reg_idx),
                          static_cast<unsigned long>(reg_val));
            vcom_write_str(resp);
        }
    } else {
        (void)top;
        (void)reg_idx;
        vcom_write_str("REG_ERR:NO_REG_PORTS\n");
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
    mcxa_enable_gpio_clocks();
    mcxa_init_lpuart0_vcom();

    // Always enable internal pull-up + IBE on physical SW2 (P1_7) and SW3 (P0_6 & P3_29)
    // after MRCC0 un-gates PORT0/1/3 and GPIO0/1/3.
    *mcxa_pcr(0, 6) = 0x00001003u;  // SW3 on FRDM-MCXA156 (ISPMODE_N, active-low external pull-up)
    mcxa_gpio(0)->PDDR &= ~(1u << 6);
    *mcxa_pcr(1, 7) = 0x00001003u;  // SW2 on FRDM-MCXA156 (P1_7, MUX=0, IBE=1, PE=1, PS=1)
    mcxa_gpio(1)->PDDR &= ~(1u << 7);
    *mcxa_pcr(3, 29) = 0x00001003u; // P3_29 (expansion / A153 SW3, MUX=0, IBE=1, PE=1, PS=1)
    mcxa_gpio(3)->PDDR &= ~(1u << 29);

    // Initialize FRDM-MCXA156 on-board RGB LED D12 (P3_12 Red, P3_13 Green, P3_0 Blue)
    // to HIGH (active-low OFF) at startup, then run a 150ms Red -> Green -> Blue boot sanity blink.
    mcxa_init_pin(3, 12, true, true);
    mcxa_init_pin(3, 13, true, true);
    mcxa_init_pin(3, 0, true, true);

    mcxa_write_pin(3, 12, true, true);  // Red ON
    boot_delay_ms(200);
    mcxa_write_pin(3, 12, true, false); // Red OFF
    mcxa_write_pin(3, 13, true, true);  // Green ON
    boot_delay_ms(200);
    mcxa_write_pin(3, 13, true, false); // Green OFF
    mcxa_write_pin(3, 0, true, true);   // Blue ON
    boot_delay_ms(200);
    mcxa_write_pin(3, 0, true, false);  // Blue OFF

    cxxrtl_design::OPENFPGA_CXXRTL_CLASS top;
    cxxrtl::debug_items dbg_items;
    top.debug_info(&dbg_items, nullptr, "");

    auto find_dbg_item = [&](const char* name, uint32_t& bit_out) -> const decltype(dbg_items.table)::mapped_type* {
        bit_out = 0;
        auto it = dbg_items.table.find(name);
        if (it != dbg_items.table.end()) return &it->second;
        const char* br = std::strchr(name, '[');
        if (br && br > name) {
            char base[64] = {};
            size_t len = static_cast<size_t>(br - name);
            if (len >= sizeof(base)) len = sizeof(base) - 1;
            std::memcpy(base, name, len);
            bit_out = static_cast<uint32_t>(std::strtoul(br + 1, nullptr, 10));
            auto it2 = dbg_items.table.find(base);
            if (it2 != dbg_items.table.end()) return &it2->second;
        }
        return nullptr;
    };

    auto set_rtl_port = [&](const char* name, bool val) {
        uint32_t bit = 0;
        const auto* vec = find_dbg_item(name, bit);
        if (!vec) return;
        const uint32_t mask = (bit < 32) ? (1u << bit) : 1u;
        for (auto& item : *vec) {
            if (item.next) {
                if (val) *item.next |= mask;
                else *item.next &= ~mask;
            }
            if (item.curr) {
                if (val) *item.curr |= mask;
                else *item.curr &= ~mask;
            }
        }
    };

    auto get_rtl_port = [&](const char* name) -> bool {
        uint32_t bit = 0;
        const auto* vec = find_dbg_item(name, bit);
        if (!vec) return false;
        const uint32_t mask = (bit < 32) ? (1u << bit) : 1u;
        for (const auto& item : *vec) {
            if (item.curr) return (*item.curr & mask) != 0;
        }
        return false;
    };

    // Configure ONLY active (uncommented in .xdc) FRDM-MCXA156 physical pins
    for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
        const auto& b = OPENFPGA_PIN_BINDINGS[i];
        if (b.mcxa_port >= 5 || b.mcxa_pin >= 32) continue;
        mcxa_init_pin(b.mcxa_port, b.mcxa_pin, b.is_output, b.mcxa_active_low);
    }

    char cmd_buf[96] = {};
    size_t cmd_len = 0;
    uint16_t last_out_word = 0xFFFFu;
    uint16_t last_phys_word = 0xFFFFu;
    uint32_t tick_div = 0;

    auto pack_probe_word = [&]() -> uint32_t {
        uint32_t w = 0;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT && i < 32; ++i) {
            if (get_rtl_port(OPENFPGA_PIN_BINDINGS[i].port_name)) {
                w |= (1u << i);
            }
        }
        return w;
    };

    auto collect_out_word = [&]() -> uint16_t {
        uint16_t next_out = 0;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (b.is_output && b.bit_index >= 0 && b.bit_index < 16) {
                if (get_rtl_port(b.port_name)) {
                    next_out |= (1u << b.bit_index);
                }
            }
        }
        return next_out;
    };

    auto advance_ila_sample = [&]() {
        if (g_ila_state == ILA_FILL_PRE) {
            uint32_t pw = pack_probe_word();
            g_ila_ring[g_ila_write_idx] = pw;
            g_ila_write_idx = (g_ila_write_idx + 1) % MAX_ILA_SAMPLES;
            g_ila_count++;
            g_ila_prev_bit = static_cast<uint8_t>((pw >> g_ila_probe_bit) & 1u);
            if (g_ila_count >= g_ila_pre_samples) {
                if (g_ila_mode == ILA_MODE_IMMEDIATE) {
                    g_ila_trigger_idx = (g_ila_count > 0) ? (g_ila_count - 1) : 0;
                    g_ila_post_rem = (g_ila_depth > g_ila_count) ? (g_ila_depth - g_ila_count) : 0;
                    g_ila_state = (g_ila_post_rem == 0) ? ILA_TRANSMITTING : ILA_FILL_POST;
                } else {
                    g_ila_state = ILA_ARMED;
                }
            }
        } else if (g_ila_state == ILA_ARMED) {
            uint32_t pw = pack_probe_word();
            g_ila_ring[g_ila_write_idx] = pw;
            g_ila_write_idx = (g_ila_write_idx + 1) % MAX_ILA_SAMPLES;
            if (g_ila_count < MAX_ILA_SAMPLES) g_ila_count++;
            uint8_t curr_bit = static_cast<uint8_t>((pw >> g_ila_probe_bit) & 1u);
            bool matched = false;
            switch (g_ila_op) {
                case ILA_OP_RISING:  matched = (g_ila_prev_bit == 0 && curr_bit == 1); break;
                case ILA_OP_FALLING: matched = (g_ila_prev_bit == 1 && curr_bit == 0); break;
                case ILA_OP_EQ1:     matched = (curr_bit == 1); break;
                case ILA_OP_EQ0:     matched = (curr_bit == 0); break;
            }
            g_ila_prev_bit = curr_bit;
            if (matched) {
                g_ila_trigger_idx = g_ila_pre_samples;
                g_ila_post_rem = (g_ila_depth > g_ila_pre_samples + 1)
                    ? (g_ila_depth - g_ila_pre_samples - 1)
                    : 0;
                g_ila_state = (g_ila_post_rem == 0) ? ILA_TRANSMITTING : ILA_FILL_POST;
            }
        } else if (g_ila_state == ILA_FILL_POST) {
            uint32_t pw = pack_probe_word();
            g_ila_ring[g_ila_write_idx] = pw;
            g_ila_write_idx = (g_ila_write_idx + 1) % MAX_ILA_SAMPLES;
            if (g_ila_post_rem > 0) g_ila_post_rem--;
            if (g_ila_post_rem == 0) {
                g_ila_state = ILA_TRANSMITTING;
            }
        }
    };

    auto drive_all_inputs = [&](uint16_t effective_in) {
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (!b.is_output && std::strcmp(b.package_pin, "H16") != 0) {
                bool rtl_val = false;
                if (b.bit_index >= 0 && b.bit_index < 16) {
                    rtl_val = ((effective_in >> b.bit_index) & 1u) != 0;
                } else if (b.mcxa_port < 5 && b.mcxa_pin < 32) {
                    rtl_val = mcxa_read_pin(b.mcxa_port, b.mcxa_pin, b.mcxa_active_low);
                }
                set_rtl_port(b.port_name, rtl_val);
            }
        }
    };

    for (;;) {
        uint8_t rx = 0;
        while (vcom_read_byte(rx)) {
            if (rx == '\n' || rx == '\r') {
                if (cmd_len > 0) {
                    cmd_buf[cmd_len] = '\0';
                    handle_control_line(cmd_buf);
                    cmd_len = 0;
                }
            } else if (rx == 0x00) {
                if (cmd_len > 0) {
                    handle_cobs_packet(reinterpret_cast<const uint8_t*>(cmd_buf), cmd_len);
                    cmd_len = 0;
                }
            } else if (cmd_len + 1 < sizeof(cmd_buf)) {
                cmd_buf[cmd_len++] = static_cast<char>(rx);
            } else {
                cmd_len = 0;
            }
        }

        if (g_pending_loadb) {
            g_pending_loadb = false;
            sfinae_loadb_write(top, g_pending_loadb_addr, g_pending_loadb_data);
        }
        if (g_pending_reg_read) {
            g_pending_reg_read = false;
            sfinae_read_reg(top, g_pending_reg_idx);
        }

        uint16_t phys = 0;
        // Canonical bit 0 = SW2 (P1_7 active-low), bit 1 = SW3 (P0_6 on MCXA156 / P3_29 fallback, active-low)
        if (((mcxa_gpio(1)->PDIR >> 7) & 1u) == 0u) phys |= (1u << 0);
        if (((mcxa_gpio(0)->PDIR >> 6) & 1u) == 0u || ((mcxa_gpio(3)->PDIR >> 29) & 1u) == 0u) {
            phys |= (1u << 1);
        }
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (!b.is_output && b.bit_index >= 0 && b.bit_index < 16 && b.mcxa_port < 5 && b.mcxa_pin < 32) {
                if (mcxa_read_pin(b.mcxa_port, b.mcxa_pin, b.mcxa_active_low)) {
                    phys |= (1u << b.bit_index);
                }
            }
        }

        if (g_clock_control == 1 || g_clock_control == 2) {
            // OR physical active-low buttons (SW2/SW3) with Virtual Board IN:<hex> overrides
            eff_in = static_cast<uint16_t>(phys | virtual_in_word);

            // Half-cycle 0: sysclk = 0 -> step -> sample g_ila_ring so sysclk toggles 0 -> 1 -> 0 -> 1
            drive_all_inputs(eff_in);
            set_rtl_port("sysclk", false);
            top.step();
            out_word = collect_out_word();
            advance_ila_sample();

            // Half-cycle 1: sysclk = 1 -> step (posedge) -> sample g_ila_ring
            drive_all_inputs(eff_in);
            set_rtl_port("sysclk", true);
            top.step();
            g_sim_cycles++;
            out_word = collect_out_word();
            advance_ila_sample();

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

        if (g_ila_state == ILA_TRANSMITTING) {
            dump_ila_samples();
            g_ila_state = ILA_IDLE;
        } else {
            // ILA_IDLE: emit OUT:<hex_mask> and IN_PHYS:<hex_mask> on change or every ~20ms
            if (phys != last_phys_word) {
                last_phys_word = phys;
                emit_phys_in_frame(phys);
            }
            if (out_word != last_out_word || ++tick_div >= 400) {
                tick_div = 0;
                last_out_word = out_word;
                last_phys_word = phys;
                emit_out_frame(out_word);
                emit_phys_in_frame(phys);
            }
        }
    }

    return 0;
}
