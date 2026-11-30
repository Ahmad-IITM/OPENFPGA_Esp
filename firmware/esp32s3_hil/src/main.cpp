// OpenFPGA-ESP Dual-Core ESP32-S3 N16R8 CXXRTL HIL Firmware Template
// Expects generated `pin_map.h` and `design_cxxrtl.cpp` in `include/`.

#include <Arduino.h>
#include <driver/gpio.h>
#include <cstdint>
#include "pin_map.h"
#include "design_cxxrtl.cpp"

namespace {

constexpr size_t MAX_ILA_SAMPLES = 1024;

volatile uint16_t virtual_in_word = 0;
volatile uint16_t virtual_override_mask = 0;
volatile uint8_t  g_clock_control = 1; // 1 = Run
volatile uint16_t out_word = 0;
volatile uint16_t eff_in = 0;
volatile uint64_t g_sim_cycles = 0;

// In-SRAM CXXRTL ring buffer (strictly capped at 1024 samples; zero GPIO pins required to probe).
uint16_t g_ila_ring_outputs[MAX_ILA_SAMPLES] = {};
uint16_t g_ila_ring_inputs[MAX_ILA_SAMPLES] = {};
size_t   g_ila_write_idx = 0;

inline uint16_t resolve_hil_inputs(
    uint16_t physical_mask,
    uint16_t virtual_mask,
    uint16_t override_mask) {
    // Bits with HW_INPUT_MASK == 1 and not overridden read physical GPIO;
    // bits with HW_INPUT_MASK == 0 or overridden read virtual_in_word.
    uint16_t hw_active = static_cast<uint16_t>(HW_INPUT_MASK & static_cast<uint16_t>(~override_mask));
    return (physical_mask & hw_active) |
           (virtual_mask & static_cast<uint16_t>(~hw_active));
}

inline void handle_usb_cdc_control_line(const char* line) {
    if (strcmp(line, "VIRT_REL_ALL") == 0) {
        virtual_override_mask = 0;
    } else if (strncmp(line, "VIRT_REL ", 9) == 0) {
        uint16_t rel_mask = static_cast<uint16_t>(strtoul(line + 9, nullptr, 0));
        virtual_override_mask = static_cast<uint16_t>(virtual_override_mask & ~rel_mask);
    }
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

void cxxrtl_sim_task(void* /*arg*/) {
    cxxrtl_design::OPENFPGA_CXXRTL_CLASS top;

    for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
        const auto& b = OPENFPGA_PIN_BINDINGS[i];
        if (b.esp32_gpio == 0) continue;
        // Release default JTAG IOMUX function on GPIO39-GPIO42 (MTCK/MTDO/MTDI/MTMS)
        // before configuring as regular digital I/O.
        gpio_reset_pin(static_cast<gpio_num_t>(b.esp32_gpio));
        pinMode(b.esp32_gpio, b.is_output ? OUTPUT : INPUT_PULLDOWN);
    }

    for (;;) {
        uint16_t phys = 0;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (!b.is_output && b.is_physical_locked && b.bit_index >= 0 && b.bit_index < 16) {
                if (digitalRead(b.esp32_gpio)) {
                    phys |= (1u << b.bit_index);
                }
            }
        }

        if (g_clock_control == 1 || g_clock_control == 2) {
            uint16_t resolved_in = resolve_hil_inputs(
                phys,
                virtual_in_word,
                virtual_override_mask);
            eff_in = resolved_in;
            top.step();
            g_sim_cycles++;
            g_ila_ring_inputs[g_ila_write_idx] = eff_in;
            g_ila_ring_outputs[g_ila_write_idx] = out_word;
            g_ila_write_idx = (g_ila_write_idx + 1) % MAX_ILA_SAMPLES;
            if (g_clock_control == 2) g_clock_control = 0;
        }

        // Mirrored outputs: drive active physical GPIOs (HW_OUTPUT_MASK) while full out_word streams to Virtual Board & HLA
        uint16_t hw_out = out_word & HW_OUTPUT_MASK;
        for (size_t i = 0; i < OPENFPGA_BINDING_COUNT; ++i) {
            const auto& b = OPENFPGA_PIN_BINDINGS[i];
            if (b.is_output && b.bit_index >= 0 && b.bit_index < 16 &&
                ((HW_OUTPUT_MASK >> b.bit_index) & 1)) {
                digitalWrite(b.esp32_gpio, (hw_out >> b.bit_index) & 1);
            }
        }

        vTaskDelay(1);
    }
}

void hil_comm_task(void* /*arg*/) {
    uint16_t seq = 0;
    uint8_t raw[18];
    uint8_t encoded[24];

    for (;;) {
        seq++;
        uint16_t out = out_word;
        uint16_t phys = eff_in;
        uint64_t cyc = g_sim_cycles;
        uint8_t flags = (g_clock_control == 1) ? 0x01 : 0x00;

        raw[0] = 0x02; // DeviceTelemetryFrame
        memcpy(&raw[1], &seq, 2);
        memcpy(&raw[3], &out, 2);
        memcpy(&raw[5], &phys, 2);
        memcpy(&raw[7], &cyc, 8);
        raw[15] = flags;
        uint16_t crc = crc16_ccitt_false(raw, 16);
        memcpy(&raw[16], &crc, 2);

        size_t n = cobs_encode(raw, 18, encoded);
        Serial.write(encoded, n);
        vTaskDelay(pdMS_TO_TICKS(16)); // ~60 FPS
    }
}

} // namespace

void setup() {
    Serial.begin(115200);
#if defined(CONFIG_IDF_TARGET_ESP32S3)
    xTaskCreatePinnedToCore(hil_comm_task, "hil_comm", 4096, nullptr, 2, nullptr, 0);
    xTaskCreatePinnedToCore(cxxrtl_sim_task, "cxxrtl_sim", 8192, nullptr, 2, nullptr, 1);
#else
    // Single-core targets (e.g. ESP32-S2) schedule both tasks on Core 0
    xTaskCreate(hil_comm_task, "hil_comm", 4096, nullptr, 2, nullptr);
    xTaskCreate(cxxrtl_sim_task, "cxxrtl_sim", 8192, nullptr, 2, nullptr);
#endif
}

void loop() {
    vTaskDelay(pdMS_TO_TICKS(1000));
}
