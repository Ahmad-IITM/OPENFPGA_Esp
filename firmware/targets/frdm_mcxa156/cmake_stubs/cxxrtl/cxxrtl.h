#pragma once
#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstddef>
#include <initializer_list>
#include <iterator>
#include <map>
#include <memory>
#include <string>
#include <utility>
#include <vector>

#ifndef CXXRTL_EXTREMELY_COLD
#define CXXRTL_EXTREMELY_COLD
#endif
#ifndef CXXRTL_ASSERT
#define CXXRTL_ASSERT(x) assert(x)
#endif

namespace cxxrtl_yosys {

struct performer {};
struct observer {};
struct interior {};

struct metadata {
    metadata() = default;
    metadata(const char*) {}
    metadata(const std::string&) {}
    metadata(uint64_t) {}
};
using metadata_map = std::map<std::string, metadata>;

struct debug_scopes {
    void add(const std::string&, const std::string&, metadata_map&& = {}, metadata_map&& = {}) {}
};

template <size_t Bits>
struct value {
    uint32_t data[(Bits + 31) / 32] = {};
    value() = default;
    constexpr value(uint32_t v) { data[0] = v; }
    void set(uint32_t v) { data[0] = v; }
    const value<Bits>& val() const { return *this; }
    uint32_t raw() const { return data[0]; }
    operator uint32_t() const { return data[0]; }
    template <size_t N>
    value<Bits * N> repeat() const {
        uint32_t out = 0;
        if (data[0] & 1u) {
            out = (Bits * N >= 32) ? 0xFFFFFFFFu : ((1u << (Bits * N)) - 1u);
        }
        return value<Bits * N>(out);
    }
    template <typename T = uint32_t>
    T get() const { return static_cast<T>(data[0]); }
    template <size_t Hi, size_t Lo = Hi>
    value<Hi - Lo + 1> slice() {
        const size_t w = Hi - Lo + 1;
        const uint32_t mask = (w >= 32) ? 0xFFFFFFFFu : ((1u << w) - 1u);
        return value<Hi - Lo + 1>((data[0] >> Lo) & mask);
    }
    template <size_t Hi, size_t Lo = Hi>
    value<Hi - Lo + 1> slice() const {
        const size_t w = Hi - Lo + 1;
        const uint32_t mask = (w >= 32) ? 0xFFFFFFFFu : ((1u << w) - 1u);
        return value<Hi - Lo + 1>((data[0] >> Lo) & mask);
    }
    template <size_t Hi, size_t Lo = Hi>
    value<Hi - Lo + 1>& operator=(const value<Hi - Lo + 1>& o) {
        data[0] = o.data[0];
        return *this;
    }
    value<1> bit(size_t idx) const { return value<1>((data[0] >> idx) & 1u); }
    template <size_t OtherBits>
    value<Bits + OtherBits> concat(const value<OtherBits>& o) const {
        return value<Bits + OtherBits>((data[0] << OtherBits) | o.data[0]);
    }
    template <size_t OtherBits>
    value<Bits> zext() const { return value<Bits>(data[0]); }
    template <size_t TargetBits>
    value<TargetBits> sext() const {
        if constexpr (Bits < 32) {
            uint32_t sign = (data[0] >> (Bits - 1)) & 1u;
            uint32_t ext = sign ? (~0u << Bits) : 0u;
            return value<TargetBits>(data[0] | ext);
        }
        return value<TargetBits>(data[0]);
    }
    template <size_t TargetBits>
    value<TargetBits> trunc() const { return value<TargetBits>(data[0]); }
    bool operator==(const value& o) const { return data[0] == o.data[0]; }
    bool operator!=(const value& o) const { return data[0] != o.data[0]; }
    explicit operator bool() const { return data[0] != 0; }
};

template <size_t Bits>
uint32_t to_u32(const value<Bits>& v) { return v.raw(); }
inline uint32_t to_u32(uint32_t v) { return v; }

template <size_t Bits, typename A, typename B>
value<Bits> eq_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) == to_u32(b) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> ne_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) != to_u32(b) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> lt_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) < to_u32(b) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> lt_ss(const A& a, const B& b) { return value<Bits>(static_cast<int32_t>(to_u32(a)) < static_cast<int32_t>(to_u32(b)) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> le_ss(const A& a, const B& b) { return value<Bits>(static_cast<int32_t>(to_u32(a)) <= static_cast<int32_t>(to_u32(b)) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> ge_ss(const A& a, const B& b) { return value<Bits>(static_cast<int32_t>(to_u32(a)) >= static_cast<int32_t>(to_u32(b)) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> ge_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) >= to_u32(b) ? 1u : 0u); }
template <size_t Bits, typename A>
value<Bits> not_u(const A& a) { return value<Bits>(~to_u32(a)); }
template <size_t Bits, typename A, typename B>
value<Bits> and_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) & to_u32(b)); }
template <size_t Bits, typename A, typename B>
value<Bits> or_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) | to_u32(b)); }
template <size_t Bits, typename A, typename B>
value<Bits> xor_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) ^ to_u32(b)); }
template <size_t Bits, typename A>
value<Bits> logic_not(const A& a) { return value<Bits>(to_u32(a) == 0 ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> logic_and(const A& a, const B& b) { return value<Bits>((to_u32(a) != 0 && to_u32(b) != 0) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> logic_or(const A& a, const B& b) { return value<Bits>((to_u32(a) != 0 || to_u32(b) != 0) ? 1u : 0u); }
template <size_t Bits, typename A, typename B>
value<Bits> add_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) + to_u32(b)); }
template <size_t Bits, typename A, typename B>
value<Bits> sub_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) - to_u32(b)); }
template <size_t Bits, typename A, typename B>
value<Bits> shl_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) << (to_u32(b) & 31u)); }
template <size_t Bits, typename A, typename B>
value<Bits> shr_uu(const A& a, const B& b) { return value<Bits>(to_u32(a) >> (to_u32(b) & 31u)); }
template <size_t Bits, typename A, typename B>
value<Bits> sshr_su(const A& a, const B& b) { return value<Bits>(static_cast<uint32_t>(static_cast<int32_t>(to_u32(a)) >> (to_u32(b) & 31u))); }
template <size_t Bits, typename A, typename B>
value<Bits> sshr_uu(const A& a, const B& b) { return value<Bits>(static_cast<uint32_t>(static_cast<int32_t>(to_u32(a)) >> (to_u32(b) & 31u))); }
template <size_t Bits, typename A>
value<Bits> reduce_and(const A& a) { return value<Bits>(to_u32(a) != 0 ? 1u : 0u); }
template <size_t Bits, typename A>
value<Bits> reduce_or(const A& a) { return value<Bits>(to_u32(a) != 0 ? 1u : 0u); }
template <size_t Bits, typename A>
value<Bits> reduce_bool(const A& a) { return value<Bits>(to_u32(a) != 0 ? 1u : 0u); }

template <size_t Bits>
struct wire {
    value<Bits> curr;
    value<Bits> next;
    wire() = default;
    constexpr wire(uint32_t v) : curr(v), next(v) {}
    void set(uint32_t v) { curr.set(v); next.set(v); }
    template <typename T = uint32_t>
    T get() const { return curr.template get<T>(); }
    bool commit() {
        bool ch = (curr != next);
        curr = next;
        return ch;
    }
    bool commit(observer&) { return commit(); }
};

struct memory_index_result {
    bool valid = true;
    size_t index = 0;
};
inline memory_index_result memory_index(uint32_t addr, size_t offset, size_t depth) {
    return memory_index_result{addr >= offset && (addr - offset) < depth, addr >= offset ? (addr - offset) : 0};
}

template <size_t Width>
struct memory {
    struct write_op {
        size_t index = 0;
        value<Width> data;
        value<Width> mask;
    };
    size_t depth = 0;
    std::vector<value<Width>> data;
    std::vector<write_op> writes;
    explicit memory(size_t d) : depth(d), data(d) {}
    const value<Width>& operator[](size_t idx) const { return data[idx]; }
    void update(size_t idx, const value<Width>& val, const value<Width>& mask, int = 0) {
        writes.push_back(write_op{idx, val, mask});
    }
    bool commit(observer&) {
        bool ch = !writes.empty();
        for (const auto& w : writes) {
            if (w.index < depth) {
                uint32_t cur = data[w.index].val();
                uint32_t m = w.mask.val();
                data[w.index].set((cur & ~m) | (w.data.val() & m));
            }
        }
        writes.clear();
        return ch;
    }
};

struct debug_item {
    static constexpr uint32_t INPUT = 1u << 0;
    static constexpr uint32_t OUTPUT = 1u << 1;
    static constexpr uint32_t INOUT = 1u << 2;
    static constexpr uint32_t DRIVEN_SYNC = 1u << 3;
    static constexpr uint32_t DRIVEN_COMB = 1u << 4;
    static constexpr uint32_t UNDRIVEN = 1u << 5;
    static constexpr uint32_t GENERATED = 1u << 6;

    uint32_t* curr = nullptr;
    uint32_t* next = nullptr;
    size_t width = 1;
    debug_item() = default;
    template <size_t Bits>
    explicit debug_item(value<Bits>& v) : curr(v.data), next(nullptr), width(Bits) {}
    template <size_t Bits>
    explicit debug_item(wire<Bits>& w) : curr(w.curr.data), next(w.next.data), width(Bits) {}
    template <size_t Bits>
    debug_item(value<Bits>& v, size_t, uint32_t) : curr(v.data), next(nullptr), width(Bits) {}
    template <size_t Bits>
    debug_item(wire<Bits>& w, size_t, uint32_t) : curr(w.curr.data), next(w.next.data), width(Bits) {}
    template <size_t Bits>
    debug_item(memory<Bits>&, size_t) : curr(nullptr), next(nullptr), width(Bits) {}
};

struct debug_alias {};

struct debug_items {
    std::map<std::string, std::vector<debug_item>> table;
    template <typename... Args>
    void add(const std::string&, const std::string& name, const char*, Args&&...) {
        table[name];
    }
    template <typename... Args>
    void add(const std::string& name, Args&&...) {
        table[name];
    }
};

struct module {
    virtual ~module() = default;
    virtual void reset() {}
    virtual bool eval(performer* = nullptr) { return false; }
    virtual bool commit() { return false; }
    size_t step() { eval(); return commit() ? 1 : 0; }
    virtual void debug_info(debug_items*, debug_scopes*, std::string, metadata_map&& = {}) {}
};

} // namespace cxxrtl_yosys

namespace cxxrtl = cxxrtl_yosys;
struct _cxxrtl_toplevel {
    std::unique_ptr<cxxrtl_yosys::module> mod;
};
using cxxrtl_toplevel = _cxxrtl_toplevel*;
