// OpenFPGA-ESP Sub-Cycle Gate-Delay & Glitch Modeling (`DelayedWire`)
// 1 tick = 100 ps (Zynq-7020 style relative path delays: ~15 ticks/LUT, ~3 ticks/CARRY4)

#pragma once

#include <cstdint>
#include <deque>
#include <string>
#include <vector>

namespace openfpga::timing {

constexpr uint32_t SUB_TICK_PS = 100;
constexpr uint32_t LUT_DELAY_TICKS = 15;
constexpr uint32_t CARRY_DELAY_TICKS = 3;
constexpr uint32_t T_SETUP_TICKS = 5;

struct PendingTransition {
    uint64_t target_tick;
    bool next_val;
};

struct GlitchEvent {
    uint64_t tick;
    bool prev_val;
    bool spike_val;
    bool settled_val;
};

struct SetupViolation {
    uint64_t clock_tick;
    uint64_t last_change_tick;
    uint64_t slack_ticks;
};

/// Models a combinational wire with transport/inertial gate delay, glitch capture,
/// and flip-flop setup-time violation checks (`now_tick - last_change < T_SETUP_TICKS`).
class DelayedWire {
public:
    explicit DelayedWire(uint32_t delay_ticks = LUT_DELAY_TICKS, bool initial = false)
        : delay_ticks_(delay_ticks), value_(initial), last_stable_val_(initial) {}

    void set_delay_ticks(uint32_t ticks) { delay_ticks_ = ticks; }
    uint32_t delay_ticks() const { return delay_ticks_; }

    bool value() const { return value_; }
    uint64_t last_change_tick() const { return last_change_tick_; }

    /// Schedule a combinational input change at `now_tick` to arrive at `now_tick + delay_ticks_`.
    void drive(uint64_t now_tick, bool target_val) {
        const uint64_t due = now_tick + delay_ticks_;
        if (!pending_.empty() && pending_.back().target_tick == due) {
            pending_.back().next_val = target_val;
            return;
        }
        pending_.push_back(PendingTransition{due, target_val});
    }

    /// Advance wire state to `now_tick`, returning true if value changed.
    bool advance_to(uint64_t now_tick) {
        bool changed = false;
        while (!pending_.empty() && pending_.front().target_tick <= now_tick) {
            const auto ev = pending_.front();
            pending_.pop_front();
            if (ev.next_val != value_) {
                // Detect 1 -> 0 -> 1 or 0 -> 1 -> 0 short combinational hazard spike
                if (has_changed_once_ && (ev.target_tick - last_change_tick_) <= (delay_ticks_ * 2 + 1) &&
                    ev.next_val == last_stable_val_ && value_ != last_stable_val_) {
                    glitches_.push_back(GlitchEvent{
                        ev.target_tick,
                        last_stable_val_,
                        value_,
                        ev.next_val,
                    });
                } else {
                    last_stable_val_ = value_;
                }
                value_ = ev.next_val;
                last_change_tick_ = ev.target_tick;
                has_changed_once_ = true;
                changed = true;
            }
        }
        return changed;
    }

    /// Check setup-time constraint before a clock posedge at `now_tick`.
    bool check_setup(uint64_t now_tick, uint32_t t_setup_ticks = T_SETUP_TICKS) {
        if (!has_changed_once_) return true;
        if (now_tick >= last_change_tick_ && (now_tick - last_change_tick_) < t_setup_ticks) {
            violations_.push_back(SetupViolation{
                now_tick,
                last_change_tick_,
                now_tick - last_change_tick_,
            });
            return false;
        }
        return true;
    }

    const std::vector<GlitchEvent>& glitches() const { return glitches_; }
    const std::vector<SetupViolation>& violations() const { return violations_; }

private:
    uint32_t delay_ticks_;
    bool value_;
    bool last_stable_val_;
    bool has_changed_once_ = false;
    uint64_t last_change_tick_ = 0;
    std::deque<PendingTransition> pending_;
    std::vector<GlitchEvent> glitches_;
    std::vector<SetupViolation> violations_;
};

} // namespace openfpga::timing
