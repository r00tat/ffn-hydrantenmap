import Foundation
import XCTest
@testable import MeasurementKit

final class BytesBufferTests: XCTestCase {
    func test_empty_buffer_reports_size_zero_empty_remaining_and_u8_throws() throws {
        let buf = BytesBuffer([UInt8]())
        XCTAssertEqual(0, buf.size())
        XCTAssertEqual([UInt8](), buf.remaining())
        assertThrows("IllegalState") { _ = try buf.u8() }
    }

    func test_multiple_sequential_reads_track_position() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02, 0x03, 0x04))
        XCTAssertEqual(4, buf.size())
        try XCTAssertEqual(1, buf.u8())
        XCTAssertEqual(3, buf.size())
        try XCTAssertEqual(2, buf.u8())
        XCTAssertEqual(2, buf.size())
        try XCTAssertEqual(3, buf.u8())
        XCTAssertEqual(1, buf.size())
        try XCTAssertEqual(4, buf.u8())
        XCTAssertEqual(0, buf.size())
    }

    func test_u8_boundary_values() throws {
        let buf = BytesBuffer(bytes(0x00, 0xFF))
        try XCTAssertEqual(0, buf.u8())
        try XCTAssertEqual(255, buf.u8())
    }

    func test_i8_boundary_values() throws {
        let buf = BytesBuffer(bytes(0x00, 0xFF, 0x80, 0x7F))
        try XCTAssertEqual(0, buf.i8())
        try XCTAssertEqual(-1, buf.i8())
        try XCTAssertEqual(-128, buf.i8())
        try XCTAssertEqual(127, buf.i8())
    }

    func test_u16Le_decodes_little_endian_unsigned_16_bit_values() throws {
        let buf = BytesBuffer(bytes(0xFF, 0xFF, 0x34, 0x12))
        try XCTAssertEqual(65535, buf.u16Le())
        try XCTAssertEqual(0x1234, buf.u16Le())
    }

    func test_i16Le_decodes_little_endian_signed_16_bit_values() throws {
        let buf = BytesBuffer(bytes(0xFF, 0xFF, 0x00, 0x80))
        try XCTAssertEqual(-1, buf.i16Le())
        try XCTAssertEqual(-32768, buf.i16Le())
    }

    func test_u32Le_decodes_little_endian_unsigned_32_bit_values() throws {
        let buf = BytesBuffer(bytes(0xFF, 0xFF, 0xFF, 0xFF, 0x78, 0x56, 0x34, 0x12))
        try XCTAssertEqual(4_294_967_295, buf.u32Le())
        try XCTAssertEqual(0x12345678, buf.u32Le())
    }

    func test_i32Le_decodes_little_endian_signed_32_bit_values() throws {
        let buf = BytesBuffer(bytes(0xFF, 0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00, 0x80))
        try XCTAssertEqual(-1, buf.i32Le())
        try XCTAssertEqual(Int(Int32.min), buf.i32Le())
    }

    func test_f32Le_decodes_IEEE_754_single_precision_little_endian() throws {
        // 0x40490FDB → ~3.14159
        let buf = BytesBuffer(bytes(0xDB, 0x0F, 0x49, 0x40))
        try XCTAssertEqual(Float(bitPattern: 0x40490FDB), buf.f32Le())
        // sanity check
        let buf2 = BytesBuffer(bytes(0xDB, 0x0F, 0x49, 0x40))
        try XCTAssertEqual(3.14159, buf2.f32Le(), accuracy: 1e-4)
    }

    func test_f64Le_decodes_IEEE_754_double_precision_little_endian() throws {
        // 1.0 == 0x3FF0000000000000 → LE bytes
        let buf = BytesBuffer(bytes(0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xF0, 0x3F))
        try XCTAssertEqual(1.0, buf.f64Le())
    }

    func test_bool_reads_zero_as_false_and_any_non_zero_as_true() throws {
        let buf = BytesBuffer(bytes(0x00, 0x01, 0x7F, 0xFF))
        try XCTAssertFalse(buf.bool())
        try XCTAssertTrue(buf.bool())
        try XCTAssertTrue(buf.bool())
        try XCTAssertTrue(buf.bool())
    }

    func test_skip_advances_position_and_skip_zero_is_a_no_op() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02, 0x03, 0x04, 0x05))
        try buf.skip(0)
        XCTAssertEqual(5, buf.size())
        try buf.skip(2)
        XCTAssertEqual(3, buf.size())
        try XCTAssertEqual(0x03, buf.u8())
    }

    func test_skip_beyond_size_throws_IllegalStateException() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02))
        assertThrows("IllegalState") { _ = try buf.skip(3) }
    }

    func test_bytes_returns_a_copy_not_a_view() throws {
        let buf = BytesBuffer(bytes(0xAA, 0xBB, 0xCC, 0xDD))
        var copy = try buf.bytes(2)
        XCTAssertEqual(bytes(0xAA, 0xBB), copy)
        // mutate the returned array
        copy[0] = 0x00
        copy[1] = 0x00
        // next read must still see the original following bytes
        try XCTAssertEqual(0xCC, buf.u8())
        try XCTAssertEqual(0xDD, buf.u8())
    }

    func test_bytes_with_n_exceeding_size_throws_IllegalStateException() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02))
        assertThrows("IllegalState") { _ = try buf.bytes(3) }
    }

    func test_unpackString_length_zero_returns_empty_string_and_consumes_one_byte() throws {
        let buf = BytesBuffer(bytes(0x00, 0xAB))
        try XCTAssertEqual("", buf.unpackString())
        XCTAssertEqual(1, buf.size())
        try XCTAssertEqual(0xAB, buf.u8())
    }

    func test_unpackString_length_five_returns_ascii_hello_and_consumes_six_bytes() throws {
        // 'h','e','l','l','o' = 0x68 0x65 0x6C 0x6C 0x6F
        let buf = BytesBuffer(bytes(0x05, 0x68, 0x65, 0x6C, 0x6C, 0x6F, 0x99))
        try XCTAssertEqual("hello", buf.unpackString())
        XCTAssertEqual(1, buf.size())
        try XCTAssertEqual(0x99, buf.u8())
    }

    func test_unpackString_consumes_entire_remaining_buffer() throws {
        let buf = BytesBuffer(bytes(0x03, 0x41, 0x42, 0x43))
        try XCTAssertEqual("ABC", buf.unpackString())
        XCTAssertEqual(0, buf.size())
    }

    func test_unpackString_with_insufficient_payload_throws_and_rolls_back_position() throws {
        // length byte = 5, but only 2 payload bytes follow
        let buf = BytesBuffer(bytes(0x05, 0x41, 0x42))
        assertThrows("IllegalState") { _ = try buf.unpackString() }
        // position must still be at the length byte
        XCTAssertEqual(3, buf.size())
        try XCTAssertEqual(5, buf.u8())
    }

    func test_remaining_returns_only_unread_bytes_and_is_a_copy() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02, 0x03, 0x04, 0x05))
        try buf.skip(2)
        var rem = buf.remaining()
        XCTAssertEqual(bytes(0x03, 0x04, 0x05), rem)
        rem[0] = 0x00
        // next read must still see the original byte
        try XCTAssertEqual(0x03, buf.u8())
        // remaining must not have advanced position
        XCTAssertNotEqual(rem.count, buf.size())
    }

    func test_under_read_u32Le_on_three_byte_buffer_throws_and_does_not_advance() throws {
        let buf = BytesBuffer(bytes(0x01, 0x02, 0x03))
        assertThrows("IllegalState") { _ = try buf.u32Le() }
        XCTAssertEqual(3, buf.size())
        try XCTAssertEqual(0x01, buf.u8())
    }
}
