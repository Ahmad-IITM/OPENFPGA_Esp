#include <atomic>
#include <cstdint>
#include <vector>

#include "driver/gpio.h"
#include "driver/usb_serial_jtag.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "openfpga_bridge.hpp"
#include "protocol.hpp"

using namespace openfpga;
using namespace openfpga::protocol;

namespace {

// Safe ESP32-S3 N16R8 GPIO mappings matching `openfpga-xdc` (`Z720_PIN_MAP`).
constexpr gpio_num_t INPUT_GPIOS[6] = {
    GPIO_NUM_1,  // bit 0: SW0
    GPIO_NUM_2,  // bit 1: SW1
    GPIO_NUM_4,  // bit 2: BTN0
    GPIO_NUM_5,  // bit 3: BTN1
    GPIO_NUM_6,  // bit 4: BTN2
    GPIO_NUM_7,  // bit 5: BTN3
};

constexpr gpio_num_t OUTPUT_GPIOS[16] = {
    GPIO_NUM_8,   // bit 0: LD0
    GPIO_NUM_9,   // bit 1: LD1
    GPIO_NUM_10,  // bit 2: LD2
    GPIO_NUM_11,  // bit 3: LD3
    GPIO_NUM_12,  // bit 4: LD4_R
    GPIO_NUM_13,  // bit 5: LD4_G
    GPIO_NUM_14,  // bit 6: LD4_B
    GPIO_NUM_15,  // bit 7: LD5_R
    GPIO_NUM_16,  // bit 8: LD5_G
    GPIO_NUM_17,  // bit 9: LD5_B
    GPIO_NUM_21,  // bit 10: PMOD_JA0
    GPIO_NUM_38,  // bit 11: PMOD_JA1
    GPIO_NUM_39,  // bit 12: PMOD_JA2 (MTCK -> GPIO via gpio_reset_pin)
    GPIO_NUM_40,  // bit 13: PMOD_JA3 (MTDO -> GPIO via gpio_reset_pin)
    GPIO_NUM_41,  // bit 14: PMOD_JB0 (MTDI -> GPIO via gpio_reset_pin)
    GPIO_NUM_42,  // bit 15: PMOD_JB1 (MTMS -> GPIO via gpio_reset_pin)
};

struct SharedHilState {
    std::atomic<uint16_t> virtual_inputs_mask{0};
    std::atomic<uint16_t> physical_locked_mask{0};
    std::atomic<uint16_t> physical_inputs_mask{0};
    std::atomic<uint16_t> outputs_mask{0};
    std::atomic<uint8_t> clock_control{static_cast<uint8_t>(ClockControl::Run)};
    std::atomic<uint32_t> target_hz{1000000};
    std::atomic<uint64_t> sim_cycles{0};
    std::atomic<bool> single_step_pending{false};
};

SharedHilState g_state;
DemoLedChaserDesign g_default_design;

void init_z720_gpios() {
    for (gpio_num_t pin : INPUT_GPIOS) {
        gpio_reset_pin(pin);
        gpio_set_direction(pin, GPIO_MODE_INPUT);
        gpio_set_pull_mode(pin, GPIO_PULLDOWN_ONLY);
    }
    for (gpio_num_t pin : OUTPUT_GPIOS) {
        gpio_reset_pin(pin);
        gpio_set_direction(pin, GPIO_MODE_OUTPUT);
        gpio_set_level(pin, 0);
    }
}

uint16_t sample_physical_inputs() {
    uint16_t mask = 0;
    for (uint8_t bit = 0; bit < 6; ++bit) {
        if (gpio_get_level(INPUT_GPIOS[bit]) != 0) {
            mask |= static_cast<uint16_t>(1U << bit);
        }
    }
    return mask;
}

void drive_physical_outputs(uint16_t outputs_mask) {
    for (uint8_t bit = 0; bit < 16; ++bit) {
        gpio_set_level(OUTPUT_GPIOS[bit], (outputs_mask >> bit) & 0x1U);
    }
}

/// Core 0: 60 FPS (~16.6 ms) USB-CDC COBS framing & telemetry task.
void hil_comm_task(void* /*arg*/) {
    usb_serial_jtag_driver_config_t usb_cfg = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
    usb_cfg.rx_buffer_size = 1024;
    usb_cfg.tx_buffer_size = 1024;
    usb_serial_jtag_driver_install(&usb_cfg);

    std::vector<uint8_t> rx_frame;
    rx_frame.reserve(64);
    uint8_t rx_buf[128];
    uint16_t tx_seq = 0;

    TickType_t last_wake = xTaskGetTickCount();
    const TickType_t period_ticks = pdMS_TO_TICKS(16);  // ~60 FPS

    while (true) {
        int n = usb_serial_jtag_read_bytes(rx_buf, sizeof(rx_buf), 0);
        for (int i = 0; i < n; ++i) {
            uint8_t b = rx_buf[i];
            if (b == 0x00) {
                if (!rx_frame.empty()) {
                    PacketType ptype = PacketType::HostInputFrame;
                    HostInputFrame host_in{};
                    uint16_t ping_seq = 0;
                    if (decode_host_packet(rx_frame, ptype, host_in, ping_seq)) {
                        if (ptype == PacketType::HostInputFrame) {
                            g_state.virtual_inputs_mask.store(
                                host_in.virtual_inputs_mask, std::memory_order_relaxed);
                            g_state.clock_control.store(
                                static_cast<uint8_t>(host_in.clock_control),
                                std::memory_order_relaxed);
                            g_state.target_hz.store(host_in.target_hz, std::memory_order_relaxed);
                            if (host_in.clock_control == ClockControl::SingleStep) {
                                g_state.single_step_pending.store(true, std::memory_order_release);
                            }
                        } else if (ptype == PacketType::Ping) {
                            auto pong = encode_pong_frame(ping_seq);
                            usb_serial_jtag_write_bytes(pong.data(), pong.size(), 0);
                        }
                    }
                    rx_frame.clear();
                }
            } else if (rx_frame.size() < 256) {
                rx_frame.push_back(b);
            } else {
                rx_frame.clear();
            }
        }

        DeviceTelemetryFrame telem{};
        telem.seq = ++tx_seq;
        telem.outputs_mask = g_state.outputs_mask.load(std::memory_order_relaxed);
        telem.physical_inputs_mask = g_state.physical_inputs_mask.load(std::memory_order_relaxed);
        telem.sim_cycles = g_state.sim_cycles.load(std::memory_order_relaxed);
        const auto ctrl = static_cast<ClockControl>(
            g_state.clock_control.load(std::memory_order_relaxed));
        telem.status_flags = (ctrl == ClockControl::Run) ? status_flags::RUNNING : 0;

        auto encoded = encode_telemetry_frame(telem);
        usb_serial_jtag_write_bytes(encoded.data(), encoded.size(), 0);

        vTaskDelayUntil(&last_wake, period_ticks);
    }
}

/// Core 1: Tight deterministic `cxxrtl` evaluation and physical GPIO mirroring loop.
void cxxrtl_sim_task(void* /*arg*/) {
    OpenFpgaDesign& design = g_default_design;
    design.reset();

    while (true) {
        const uint16_t phys = sample_physical_inputs();
        const uint16_t locked = g_state.physical_locked_mask.load(std::memory_order_relaxed);
        const uint16_t virt = g_state.virtual_inputs_mask.load(std::memory_order_relaxed);
        const uint16_t merged_inputs = (phys & locked) | (virt & ~locked);

        g_state.physical_inputs_mask.store(phys, std::memory_order_relaxed);
        design.set_inputs(merged_inputs);

        const auto ctrl = static_cast<ClockControl>(
            g_state.clock_control.load(std::memory_order_relaxed));

        if (ctrl == ClockControl::Reset) {
            design.reset();
            g_state.sim_cycles.store(0, std::memory_order_relaxed);
        } else if (ctrl == ClockControl::Run) {
            design.eval_step();
            g_state.sim_cycles.fetch_add(1, std::memory_order_relaxed);
        } else if (ctrl == ClockControl::SingleStep &&
                   g_state.single_step_pending.exchange(false, std::memory_order_acq_rel)) {
            design.eval_step();
            g_state.sim_cycles.fetch_add(1, std::memory_order_relaxed);
        }

        const uint16_t out = design.get_outputs();
        g_state.outputs_mask.store(out, std::memory_order_relaxed);
        drive_physical_outputs(out);

        taskYIELD();
    }
}

}  // namespace

extern "C" void app_main(void) {
    init_z720_gpios();

    xTaskCreatePinnedToCore(hil_comm_task, "hil_comm", 4096, nullptr, 5, nullptr, 0);
    xTaskCreatePinnedToCore(cxxrtl_sim_task, "cxxrtl_sim", 8192, nullptr, 5, nullptr, 1);
}
