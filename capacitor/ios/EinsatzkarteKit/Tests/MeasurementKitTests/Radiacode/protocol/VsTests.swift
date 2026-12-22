import Foundation
import XCTest
@testable import MeasurementKit

final class VsTests: XCTestCase {
    func test_CONFIGURATION_value() throws {
        XCTAssertEqual(2, Vs.CONFIGURATION.value)
    }

    func test_FW_DESCRIPTOR_value() throws {
        XCTAssertEqual(3, Vs.FW_DESCRIPTOR.value)
    }

    func test_SERIAL_NUMBER_value() throws {
        XCTAssertEqual(8, Vs.SERIAL_NUMBER.value)
    }

    func test_TEXT_MESSAGE_value() throws {
        XCTAssertEqual(0xF, Vs.TEXT_MESSAGE.value)
    }

    func test_MEM_SNAPSHOT_value() throws {
        XCTAssertEqual(0xE0, Vs.MEM_SNAPSHOT.value)
    }

    func test_DATA_BUF_value() throws {
        XCTAssertEqual(0x100, Vs.DATA_BUF.value)
    }

    func test_SFR_FILE_value() throws {
        XCTAssertEqual(0x101, Vs.SFR_FILE.value)
    }

    func test_SPECTRUM_value() throws {
        XCTAssertEqual(0x200, Vs.SPECTRUM.value)
    }

    func test_ENERGY_CALIB_value() throws {
        XCTAssertEqual(0x202, Vs.ENERGY_CALIB.value)
    }

    func test_SPEC_ACCUM_value() throws {
        XCTAssertEqual(0x205, Vs.SPEC_ACCUM.value)
    }

    func test_SPEC_DIFF_value() throws {
        XCTAssertEqual(0x206, Vs.SPEC_DIFF.value)
    }

    func test_SPEC_RESET_value() throws {
        XCTAssertEqual(0x207, Vs.SPEC_RESET.value)
    }

    func test_entry_count_is_12() throws {
        XCTAssertEqual(12, Vs.allCases.count)
    }

    func test_all_values_distinct() throws {
        let values = Vs.allCases.map { $0.value }
        XCTAssertEqual(values.count, Set(values).count)
    }
}
