#include "../../firmware/common/delayed_wire.hpp"

#include <cassert>
#include <iostream>

// Host-side C++20 verification for DelayedWire sub-cycle glitch & setup-violation detection.
// Circuit: Y = (A & B) | (~A & C)
// Initial state: A = 1, B = 1, C = 1 => Y = 1.
// Transition at tick 10: A: 1 -> 0.
// Unequal path delays:
//   - Upper AND gate (A & B): 15 ticks (1 LUT level) -> drops to 0 at tick 25
//   - Inverter (~A) + Lower AND gate (~A & C): 30 ticks (2 LUT levels) -> rises to 1 at tick 40
//   - Output OR gate (Y): 15 ticks -> Y drops 1 -> 0 at tick 40, then rises 0 -> 1 at tick 55 (1 -> 0 -> 1 glitch!)

int main() {
    using namespace openfpga::timing;

    DelayedWire w_ab(LUT_DELAY_TICKS, true);       // 15 ticks
    DelayedWire w_not_a_c(LUT_DELAY_TICKS * 2, false); // 30 ticks (inverter + AND)
    DelayedWire w_y(LUT_DELAY_TICKS, true);        // 15 ticks (OR gate)

    bool a = true;
    const bool b = true;
    const bool c = true;

    std::cout << "Simulating Y = (A & B) | (~A & C) with unequal LUT path delays...\n";

    bool prev_y = w_y.value();
    for (uint64_t tick = 0; tick <= 80; ++tick) {
        if (tick == 10) {
            a = false;
            w_ab.drive(tick, a && b);
            w_not_a_c.drive(tick, (!a) && c);
        }

        const bool ab_changed = w_ab.advance_to(tick);
        const bool nac_changed = w_not_a_c.advance_to(tick);
        if (ab_changed || nac_changed) {
            w_y.drive(tick, w_ab.value() || w_not_a_c.value());
        }

        w_y.advance_to(tick);
        if (w_y.value() != prev_y) {
            std::cout << "  [tick " << tick << "] Y transitioned "
                      << (prev_y ? 1 : 0) << " -> " << (w_y.value() ? 1 : 0) << "\n";
            prev_y = w_y.value();
        }

        // Check setup-time violation if a clock posedge occurs at tick 58 (< 5 ticks after tick 55)
        if (tick == 58) {
            const bool setup_ok = w_y.check_setup(tick, T_SETUP_TICKS);
            std::cout << "  [tick " << tick << "] Setup check (T_SETUP=" << T_SETUP_TICKS
                      << " ticks): " << (setup_ok ? "PASS" : "VIOLATION") << "\n";
        }
    }

    assert(!w_y.glitches().empty() && "Expected 1 -> 0 -> 1 combinational glitch on Y");
    const auto& g = w_y.glitches().front();
    std::cout << "Captured glitch at tick " << g.tick << ": "
              << (g.prev_val ? 1 : 0) << " -> " << (g.spike_val ? 1 : 0) << " -> "
              << (g.settled_val ? 1 : 0) << "\n";
    assert(g.prev_val == true && g.spike_val == false && g.settled_val == true);
    assert(!w_y.violations().empty() && "Expected setup-time violation at tick 58");

    std::cout << "DelayedWire glitch & setup-violation test PASSED.\n";
    return 0;
}
