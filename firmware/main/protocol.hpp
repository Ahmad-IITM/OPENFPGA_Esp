#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <vector>

namespace openfpga::protocol {

inline constexpr const char* BOARD_ID_Z720_ESP32S3 = "Z7-20-ESP32S3";
inline constexpr uint8_t FW_VERSION_MAJOR = 0;
inline constexpr uint8_t FW_VERSION_MINOR = 1;
inline constexpr uint8_t FW_VERSION_PATCH = 0;

enum class PacketType : uint8_t {
    HostInputFrame = 0x01,
    DeviceTelemetryFrame = 0x02,
    Ping = 0x03,
    Pong = 0x04,
};

enum class ClockControl : uint8_t {
    Pause = 0,
    Run = 1,
    SingleStep = 2,
    Reset = 3,
};

namespace status_flags {
inline constexpr uint8_t RUNNING = 1U << 0;
inline constexpr uint8_t ILA_ARMED = 1U << 1;
inline constexpr uint8_t ILA_TRIGGERED = 1U << 2;
inline constexpr uint8_t OVERRUN = 1U << 3;
}  // namespace status_flags

struct HostInputFrame {
    uint16_t seq = 0;
    uint16_t virtual_inputs_mask = 0;
    ClockControl clock_control = ClockControl::Pause;
    uint32_t target_hz = 1000000;
};

struct DeviceTelemetryFrame {
    uint16_t seq = 0;
    uint16_t outputs_mask = 0;
    uint16_t physical_inputs_mask = 0;
    uint64_t sim_cycles = 0;
    uint8_t status_flags = 0;
};

/// CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) matching Rust `CRC_16_IBM_3740`.
inline uint16_t crc16_ccitt_false(const uint8_t* data, size_t len) {
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint16_t>(data[i]) << 8;
        for (int bit = 0; bit < 8; ++bit) {
            if (crc & 0x8000U) {
                crc = static_cast<uint16_t>((crc << 1) ^ 0x1021U);
            } else {
                crc = static_cast<uint16_t>(crc << 1);
            }
        }
    }
    return crc;
}

inline void write_u16_le(std::vector<uint8_t>& out, uint16_t v) {
    out.push_back(static_cast<uint8_t>(v & 0xFFU));
    out.push_back(static_cast<uint8_t>((v >> 8) & 0xFFU));
}

inline void write_u32_le(std::vector<uint8_t>& out, uint32_t v) {
    for (int i = 0; i < 4; ++i) {
        out.push_back(static_cast<uint8_t>((v >> (8 * i)) & 0xFFU));
    }
}

inline void write_u64_le(std::vector<uint8_t>& out, uint64_t v) {
    for (int i = 0; i < 8; ++i) {
        out.push_back(static_cast<uint8_t>((v >> (8 * i)) & 0xFFU));
    }
}

inline uint16_t read_u16_le(const uint8_t* p) {
    return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

inline uint32_t read_u32_le(const uint8_t* p) {
    return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) | (static_cast<uint32_t>(p[3]) << 24);
}

inline std::vector<uint8_t> cobs_encode_with_delimiter(const std::vector<uint8_t>& input) {
    std::vector<uint8_t> out;
    out.reserve(input.size() + input.size() / 254 + 3);
    out.push_back(0);  // placeholder for first code byte
    size_t code_idx = 0;
    uint8_t code = 1;

    for (uint8_t b : input) {
        if (b == 0) {
            out[code_idx] = code;
            code_idx = out.size();
            out.push_back(0);
            code = 1;
        } else {
            out.push_back(b);
            ++code;
            if (code == 0xFF) {
                out[code_idx] = code;
                code_idx = out.size();
                out.push_back(0);
                code = 1;
            }
        }
    }
    out[code_idx] = code;
    out.push_back(0x00);  // trailing frame delimiter
    return out;
}

inline bool cobs_decode(const uint8_t* data, size_t len, std::vector<uint8_t>& out) {
    out.clear();
    size_t i = 0;
    while (i < len) {
        uint8_t code = data[i++];
        if (code == 0) {
            return false;
        }
        for (uint8_t c = 1; c < code; ++c) {
            if (i >= len) {
                return false;
            }
            out.push_back(data[i++]);
        }
        if (code < 0xFF && i < len) {
            out.push_back(0);
        }
    }
    return true;
}

inline std::vector<uint8_t> encode_telemetry_frame(const DeviceTelemetryFrame& f) {
    std::vector<uint8_t> payload;
    payload.reserve(18);
    payload.push_back(static_cast<uint8_t>(PacketType::DeviceTelemetryFrame));
    write_u16_le(payload, f.seq);
    write_u16_le(payload, f.outputs_mask);
    write_u16_le(payload, f.physical_inputs_mask);
    write_u64_le(payload, f.sim_cycles);
    payload.push_back(f.status_flags);

    uint16_t crc = crc16_ccitt_false(payload.data(), payload.size());
    write_u16_le(payload, crc);
    return cobs_encode_with_delimiter(payload);
}

inline std::vector<uint8_t> encode_pong_frame(uint16_t seq) {
    std::vector<uint8_t> payload;
    payload.reserve(24);
    payload.push_back(static_cast<uint8_t>(PacketType::Pong));
    write_u16_le(payload, seq);
    payload.push_back(FW_VERSION_MAJOR);
    payload.push_back(FW_VERSION_MINOR);
    payload.push_back(FW_VERSION_PATCH);
    const size_t id_len = std::strlen(BOARD_ID_Z720_ESP32S3);
    payload.push_back(static_cast<uint8_t>(id_len));
    payload.insert(payload.end(), BOARD_ID_Z720_ESP32S3, BOARD_ID_Z720_ESP32S3 + id_len);

    uint16_t crc = crc16_ccitt_false(payload.data(), payload.size());
    write_u16_le(payload, crc);
    return cobs_encode_with_delimiter(payload);
}

inline bool decode_host_packet(
    const std::vector<uint8_t>& raw_cobs,
    PacketType& out_type,
    HostInputFrame& out_input,
    uint16_t& out_ping_seq
) {
    std::vector<uint8_t> decoded;
    if (!cobs_decode(raw_cobs.data(), raw_cobs.size(), decoded) || decoded.size() < 3) {
        return false;
    }

    const size_t payload_len = decoded.size() - 2;
    const uint16_t actual_crc = read_u16_le(&decoded[payload_len]);
    const uint16_t expected_crc = crc16_ccitt_false(decoded.data(), payload_len);
    if (actual_crc != expected_crc) {
        return false;
    }

    const uint8_t ptype = decoded[0];
    if (ptype == static_cast<uint8_t>(PacketType::HostInputFrame) && payload_len == 10) {
        out_type = PacketType::HostInputFrame;
        out_input.seq = read_u16_le(&decoded[1]);
        out_input.virtual_inputs_mask = read_u16_le(&decoded[3]);
        out_input.clock_control = static_cast<ClockControl>(decoded[5]);
        out_input.target_hz = read_u32_le(&decoded[6]);
        return true;
    }
    if (ptype == static_cast<uint8_t>(PacketType::Ping) && payload_len == 3) {
        out_type = PacketType::Ping;
        out_ping_seq = read_u16_le(&decoded[1]);
        return true;
    }
    return false;
}

}  // namespace openfpga::protocol
