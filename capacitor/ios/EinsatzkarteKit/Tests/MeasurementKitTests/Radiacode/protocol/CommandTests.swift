import Foundation
import XCTest
@testable import MeasurementKit

final class CommandTests: XCTestCase {
    func test_GET_STATUS_value() throws {
        XCTAssertEqual(0x0005, Command.GET_STATUS.value)
    }

    func test_SET_EXCHANGE_value() throws {
        XCTAssertEqual(0x0007, Command.SET_EXCHANGE.value)
    }

    func test_GET_VERSION_value() throws {
        XCTAssertEqual(0x000A, Command.GET_VERSION.value)
    }

    func test_GET_SERIAL_value() throws {
        XCTAssertEqual(0x000B, Command.GET_SERIAL.value)
    }

    func test_FW_IMAGE_GET_INFO_value() throws {
        XCTAssertEqual(0x0012, Command.FW_IMAGE_GET_INFO.value)
    }

    func test_FW_SIGNATURE_value() throws {
        XCTAssertEqual(0x0101, Command.FW_SIGNATURE.value)
    }

    func test_RD_HW_CONFIG_value() throws {
        XCTAssertEqual(0x0807, Command.RD_HW_CONFIG.value)
    }

    func test_RD_VIRT_SFR_value() throws {
        XCTAssertEqual(0x0824, Command.RD_VIRT_SFR.value)
    }

    func test_WR_VIRT_SFR_value() throws {
        XCTAssertEqual(0x0825, Command.WR_VIRT_SFR.value)
    }

    func test_RD_VIRT_STRING_value() throws {
        XCTAssertEqual(0x0826, Command.RD_VIRT_STRING.value)
    }

    func test_WR_VIRT_STRING_value() throws {
        XCTAssertEqual(0x0827, Command.WR_VIRT_STRING.value)
    }

    func test_RD_VIRT_SFR_BATCH_value() throws {
        XCTAssertEqual(0x082A, Command.RD_VIRT_SFR_BATCH.value)
    }

    func test_WR_VIRT_SFR_BATCH_value() throws {
        XCTAssertEqual(0x082B, Command.WR_VIRT_SFR_BATCH.value)
    }

    func test_RD_FLASH_value() throws {
        XCTAssertEqual(0x081C, Command.RD_FLASH.value)
    }

    func test_SET_TIME_value() throws {
        XCTAssertEqual(0x0A04, Command.SET_TIME.value)
    }

    func test_entry_count_is_15() throws {
        XCTAssertEqual(15, Command.allCases.count)
    }

    func test_all_values_distinct() throws {
        let values = Command.allCases.map { $0.value }
        XCTAssertEqual(values.count, Set(values).count)
    }

    func test_SET_TIME_differs_from_GET_STATUS() throws {
        XCTAssertNotEqual(Command.SET_TIME.value, Command.GET_STATUS.value)
    }
}
