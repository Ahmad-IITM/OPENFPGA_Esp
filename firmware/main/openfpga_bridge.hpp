#pragma once

#include <cstdint>

namespace openfpga {

/// Abstract hardware-in-the-loop bridge implemented by generated `cxxrtl`
/// wrappers or the built-in default demo design.
class OpenFpgaDesign {
public:
    virtual ~OpenFpgaDesign() = default;

    /// Reset sequential state to power-on defaults.
    virtual void reset() = 0;

    /// Apply combined 16-bit Z7-20 input bitmask (`SW0–SW1` = bits 0..1, `BTN0–BTN3` = bits 2..5).
    virtual void set_inputs(uint16_t inputs_mask) = 0;

    /// Advance the `cxxrtl` design by one full clock cycle (rising + falling edge).
    virtual void eval_step() = 0;

    /// Read 16-bit Z7-20 output bitmask (`LD0–LD3` = bits 0..3, `LD4_RGB` = 4..6, `LD5_RGB` = 7..9).
    virtual uint16_t get_outputs() const = 0;
};

/// Default built-in LED chaser / switch-mirror demo used when no user
/// `cxxrtl` netlist is linked yet.
class DemoLedChaserDesign final : public OpenFpgaDesign {
public:
    void reset() override {
        divider_ = 0;
        chaser_ = 0x01;
        inputs_ = 0;
    }

    void set_inputs(uint16_t inputs_mask) override { inputs_ = inputs_mask; }

    void eval_step() override {
        ++divider_;
        if ((divider_ & 0x3FFFFU) == 0) {
            chaser_ = static_cast<uint8_t>((chaser_ << 1) | (chaser_ >> 3)) & 0x0FU;
        }
    }

    uint16_t get_outputs() const override {
        // Mirror SW0-SW1 onto LD4_G/LD5_G and drive LD0-LD3 with the chaser.
        uint16_t out = static_cast<uint16_t>(chaser_ & 0x0FU);
        if (inputs_ & (1U << 0)) {
            out |= (1U << 5);  // LD4_G
        }
        if (inputs_ & (1U << 1)) {
            out |= (1U << 8);  // LD5_G
        }
        return out;
    }

private:
    uint32_t divider_ = 0;
    uint8_t chaser_ = 0x01;
    uint16_t inputs_ = 0;
};

}  // namespace openfpga
