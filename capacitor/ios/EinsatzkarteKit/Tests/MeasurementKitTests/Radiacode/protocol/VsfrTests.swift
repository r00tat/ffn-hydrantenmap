import Foundation
import XCTest
@testable import MeasurementKit

final class VsfrTests: XCTestCase {
    func test_DEVICE_CTRL_value_and_format() throws {
        XCTAssertEqual(0x0500, Vsfr.DEVICE_CTRL.value)
        XCTAssertEqual(VsfrFormat.ThreeXByte, Vsfr.DEVICE_CTRL.format)
    }

    func test_DEVICE_TIME_value_and_format() throws {
        XCTAssertEqual(0x0504, Vsfr.DEVICE_TIME.value)
        XCTAssertEqual(VsfrFormat.U32, Vsfr.DEVICE_TIME.format)
    }

    func test_CHN_TO_keV_A0_value_and_format() throws {
        XCTAssertEqual(0x8010, Vsfr.CHN_TO_keV_A0.value)
        XCTAssertEqual(VsfrFormat.F32, Vsfr.CHN_TO_keV_A0.format)
    }

    func test_SYS_MCU_ID0_value_and_format() throws {
        XCTAssertEqual(int32(0xFFFF0000), Vsfr.SYS_MCU_ID0.value)
        XCTAssertEqual(VsfrFormat.U32, Vsfr.SYS_MCU_ID0.format)
    }

    func test_SYS_FW_VER_BT_keeps_Python_literal_0xFFFF010_and_has_no_format() throws {
        XCTAssertEqual(0xFFFF010, Vsfr.SYS_FW_VER_BT.value)
        XCTAssertNil(Vsfr.SYS_FW_VER_BT.format)
    }

    func test_PLAY_SIGNAL_value_and_format() throws {
        XCTAssertEqual(0x05E1, Vsfr.PLAY_SIGNAL.value)
        XCTAssertEqual(VsfrFormat.ThreeXByte, Vsfr.PLAY_SIGNAL.format)
    }

    func test_LED0_BRT_has_no_format() throws {
        XCTAssertNil(Vsfr.LED0_BRT.format)
    }

    func test_MS_CTRL_has_no_format() throws {
        XCTAssertNil(Vsfr.MS_CTRL.format)
    }

    func test_MS_MODE_has_no_format() throws {
        XCTAssertNil(Vsfr.MS_MODE.format)
    }

    func test_MS_SUB_MODE_has_no_format() throws {
        XCTAssertNil(Vsfr.MS_SUB_MODE.format)
    }

    func test_LEDS_ON_has_no_format() throws {
        XCTAssertNil(Vsfr.LEDS_ON.format)
    }

    func test_all_values_are_unique() throws {
        let values = Vsfr.allCases.map { $0.value }
        XCTAssertEqual(values.count, Set(values).count)
    }

    func test_SYS_MCU_VREF_format_is_signed_i() throws {
        XCTAssertEqual(int32(0xFFFF000C), Vsfr.SYS_MCU_VREF.value)
        XCTAssertEqual(VsfrFormat.I32, Vsfr.SYS_MCU_VREF.format)
    }

    func test_ACC_X_format() throws {
        XCTAssertEqual(0x8025, Vsfr.ACC_X.value)
        XCTAssertEqual(VsfrFormat.TwoXShort, Vsfr.ACC_X.format)
    }

    func test_every_Vsfr_with_non_null_format_can_decode_0_without_throwing() throws {
        for v in Vsfr.allCases { _ = v.format?.decode(0) }
    }

    func test_every_Vsfr_with_non_null_format_can_decode_minus_1_without_throwing() throws {
        for v in Vsfr.allCases { _ = v.format?.decode(-1) }
    }
}
