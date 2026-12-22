import Foundation
import XCTest
@testable import MeasurementKit

final class SpectrumDecoderTests: XCTestCase {
    /// The 16-byte header `<Ifff>`: duration in seconds, a0, a1, a2.
    private func headerBytes(_ durationSeconds: Int, _ a0: Float, _ a1: Float, _ a2: Float) -> [UInt8] {
        u32le(durationSeconds) + f32le(a0) + f32le(a1) + f32le(a2)
    }

    /// A v1 u16 run header: top 12 bits = cnt, low 4 bits = vlen.
    private func runHeader(cnt: Int, vlen: Int) -> [UInt8] { u16le((cnt & 0x0FFF) << 4 | vlen & 0x0F) }

    // header
    func test_header_decodes_duration_and_a0_a1_a2_with_empty_counts() throws {
        let data = headerBytes(60, 1.0, 2.0, 3.0)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 0)
        XCTAssertEqual(.seconds(60), s.duration)
        XCTAssertEqual(1.0, s.a0)
        XCTAssertEqual(2.0, s.a1)
        XCTAssertEqual(3.0, s.a2)
        XCTAssertEqual([], s.counts)
    }

    // v0 empty counts
    func test_v0_with_no_payload_yields_empty_counts() throws {
        let data = headerBytes(10, 0.0, 0.0, 0.0)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 0)
        XCTAssertEqual([], s.counts)
    }

    // v0 three counts
    func test_v0_decodes_three_little_endian_u32_counts() throws {
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            u32le(100) + u32le(200) + u32le(300)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 0)
        XCTAssertEqual([100, 200, 300], s.counts)
    }

    // v1 vlen=0 (count zero)
    func test_v1_vlen_0_yields_cnt_zeros_without_consuming_payload() throws {
        // cnt=2, vlen=0 → u16 = (2 << 4) | 0 = 0x20
        let data = headerBytes(10, 0.0, 0.0, 0.0) + runHeader(cnt: 2, vlen: 0)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([0, 0], s.counts)
    }

    // v1 vlen=1 (absolute u8 replacing last)
    func test_v1_vlen_1_reads_absolute_u8_not_delta() throws {
        // cnt=1, vlen=1 → u16 = (1 << 4) | 1 = 0x11
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 1) + bytes(0x42)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([0x42], s.counts)
    }

    // v1 vlen=2 (signed i8 delta)
    func test_v1_vlen_2_applies_signed_i8_delta_to_last() throws {
        // First load last=10 via vlen=1, then apply -1 delta → 9.
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 1) + bytes(10) +
            runHeader(cnt: 1, vlen: 2) + bytes(0xFF)  // -1
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([10, 9], s.counts)
    }

    // v1 vlen=3 (signed i16 delta)
    func test_v1_vlen_3_applies_signed_i16_delta_to_last() throws {
        // last=300 (via vlen=3 first, last starts at 0 so delta=300 yields last=300),
        // then delta=-256 → 44.
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 3) + u16le(300) +
            runHeader(cnt: 1, vlen: 3) + u16le(-256)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([300, 44], s.counts)
    }

    // v1 vlen=4 (24-bit signed delta, three patterns)
    func test_v1_vlen_4_positive_delta_plus_1_from_last_0() throws {
        // a=0x01, b=0x00, c=0x00 → +1 from last=0 → 1
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 4) + bytes(0x01, 0x00, 0x00)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([1], s.counts)
    }

    func test_v1_vlen_4_negative_delta_from_signed_top_byte() throws {
        // Build last=70000 with vlen=5 (i32 delta), then apply
        // a=0x00, b=0x00, c=0xFF (= -65536, c is signed) → 70000 + (-65536) = 4464.
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 5) + u32le(70000) +
            runHeader(cnt: 1, vlen: 4) + bytes(0x00, 0x00, 0xFF)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([70000, 4464], s.counts)
    }

    func test_v1_vlen_4_mixed_bytes_encode_positive_24_bit_delta() throws {
        // a=0xAB, b=0xCD, c=0x12 → 0x12CDAB = 1_232_299 from last=0 → 1_232_299.
        // (The task plan stated 1_232_811 but 0x12CDAB == 1_232_299 — confirmed
        // via 18*65536 + 205*256 + 171.)
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 4) + bytes(0xAB, 0xCD, 0x12)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([1_232_299], s.counts)
    }

    // v1 vlen=5 (signed i32 delta)
    func test_v1_vlen_5_applies_signed_i32_delta_to_last() throws {
        // last=2000 via vlen=5, then delta=-1000 → 1000
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 5) + u32le(2000) +
            runHeader(cnt: 1, vlen: 5) + u32le(-1000)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual([2000, 1000], s.counts)
    }

    // v1 vlen >= 6 throws IllegalArgumentException
    func test_v1_vlen_6_throws_IllegalArgumentException_with_vlen_in_message() throws {
        let data = headerBytes(10, 0.0, 0.0, 0.0) +
            runHeader(cnt: 1, vlen: 6)
        assertThrows("IllegalArgument", messageContains: "6") {
            _ = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        }
    }

    // invalid format-version
    func test_formatVersion_2_throws_UnsupportedSpectrumFormatVersion() throws {
        let data = headerBytes(10, 0.0, 0.0, 0.0)
        assertThrows("UnsupportedSpectrumFormatVersion", messageContains: "2") {
            _ = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 2)
        }
    }

    // v1 mixed run – integration test
    func test_v1_mixed_run_with_multiple_u16_headers_and_varying_vlen() throws {
        // Run 1: cnt=2, vlen=0 → [0, 0], last unchanged (0)
        // Run 2: cnt=1, vlen=1 (absolute u8=50) → [50], last=50
        // Run 3: cnt=2, vlen=2 (i8 deltas: +5, -10) → [55, 45], last=45
        // Run 4: cnt=1, vlen=3 (i16 delta: +1000) → [1045], last=1045
        // Run 5: cnt=1, vlen=4 (a=0x01,b=0x00,c=0x00 → +1) → [1046], last=1046
        // Run 6: cnt=1, vlen=5 (i32 delta: -1000) → [46], last=46
        let data = headerBytes(120, 0.5, 1.5, 2.5) +
            runHeader(cnt: 2, vlen: 0) +
            runHeader(cnt: 1, vlen: 1) + bytes(50) +
            runHeader(cnt: 2, vlen: 2) + bytes(0x05, 0xF6) + // +5, -10
            runHeader(cnt: 1, vlen: 3) + u16le(1000) +
            runHeader(cnt: 1, vlen: 4) + bytes(0x01, 0x00, 0x00) +
            runHeader(cnt: 1, vlen: 5) + u32le(-1000)
        let s = try SpectrumDecoder.decode(BytesBuffer(data), formatVersion: 1)
        XCTAssertEqual(.seconds(120), s.duration)
        XCTAssertEqual(0.5, s.a0)
        XCTAssertEqual(1.5, s.a1)
        XCTAssertEqual(2.5, s.a2)
        XCTAssertEqual([0, 0, 50, 55, 45, 1045, 1046, 46], s.counts)
    }
}
