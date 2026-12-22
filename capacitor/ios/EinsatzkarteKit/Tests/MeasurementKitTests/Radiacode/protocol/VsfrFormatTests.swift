import Foundation
import XCTest
@testable import MeasurementKit

final class VsfrFormatTests: XCTestCase {
    func test_U32_decodes_positive_value_as_Int() throws {
        XCTAssertEqual(1, VsfrFormat.U32.decode(0x00000001) as? Int)
    }

    func test_U32_decodes_0xFFFFFFFF_as_minus_1_Int_caller_treats_as_unsigned() throws {
        // 0xFFFFFFFF as signed Int is -1; caller may treat as Long when needed.
        XCTAssertEqual(int32(0xFFFFFFFF), VsfrFormat.U32.decode(int32(0xFFFFFFFF)) as? Int)
    }

    func test_I32_decodes_0xFFFFFFFF_as_minus_1() throws {
        XCTAssertEqual(-1, VsfrFormat.I32.decode(int32(0xFFFFFFFF)) as? Int)
    }

    func test_I32_decodes_0x80000000_as_Int_MIN_VALUE() throws {
        XCTAssertEqual(Int(Int32.min), VsfrFormat.I32.decode(int32(0x80000000)) as? Int)
    }

    func test_F32_roundtrips_3_1415927f_via_fromBits() throws {
        let v: Float = 3.1415927
        let bits = Int(v.bitPattern)
        XCTAssertEqual(v, VsfrFormat.F32.decode(bits) as? Float)
    }

    func test_ThreeXBool_returns_true_when_top_byte_is_0x01() throws {
        // little-endian bytes: 00 00 00 01 → top byte (4th LE byte) = 0x01
        XCTAssertEqual(true, VsfrFormat.ThreeXBool.decode(0x01000000) as? Bool)
    }

    func test_ThreeXBool_returns_false_when_top_byte_is_0x00() throws {
        // little-endian bytes: FF FF FF 00 → top byte (4th LE byte) = 0x00
        XCTAssertEqual(false, VsfrFormat.ThreeXBool.decode(0x00FFFFFF) as? Bool)
    }

    func test_ThreeXByte_extracts_top_byte_0xAB() throws {
        XCTAssertEqual(0xAB, VsfrFormat.ThreeXByte.decode(int32(0xAB000000)) as? Int)
    }

    func test_ThreeXByte_returns_0_for_0x00000000() throws {
        XCTAssertEqual(0, VsfrFormat.ThreeXByte.decode(0x00000000) as? Int)
    }

    func test_TwoXShort_sign_extends_0xFFFF_top_short_to_minus_1() throws {
        XCTAssertEqual(-1, VsfrFormat.TwoXShort.decode(int32(0xFFFF0000)) as? Int)
    }

    func test_TwoXShort_decodes_0x7FFF_top_short_as_32767() throws {
        XCTAssertEqual(0x7FFF, VsfrFormat.TwoXShort.decode(0x7FFF0000) as? Int)
    }

    func test_TwoXUShort_decodes_0xFFFF_top_short_as_65535() throws {
        XCTAssertEqual(0xFFFF, VsfrFormat.TwoXUShort.decode(int32(0xFFFF0000)) as? Int)
    }

    func test_TwoXUShort_decodes_0x8000_top_short_as_32768_unsigned() throws {
        XCTAssertEqual(0x8000, VsfrFormat.TwoXUShort.decode(int32(0x80000000)) as? Int)
    }

    func test_ThreeXBool_truthy_bit_anywhere_in_top_byte_returns_true() throws {
        // Any non-zero bit in the top byte should be true
        XCTAssertEqual(VsfrFormat.ThreeXBool.decode(int32(0x80000000)) as? Bool, true)
        XCTAssertEqual(VsfrFormat.ThreeXBool.decode(0x00FFFFFF) as? Bool, false)
    }
}
