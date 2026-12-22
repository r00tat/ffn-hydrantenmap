import Foundation
import XCTest
@testable import MeasurementKit

final class EventIdTests: XCTestCase {
    func test_POWER_OFF() throws {
        try XCTAssertEqual(EventId.POWER_OFF, EventId.fromValue(0))
    }

    func test_POWER_ON() throws {
        try XCTAssertEqual(EventId.POWER_ON, EventId.fromValue(1))
    }

    func test_LOW_BATTERY_SHUTOWN() throws {
        try XCTAssertEqual(EventId.LOW_BATTERY_SHUTOWN, EventId.fromValue(2))
    }

    func test_CHANGE_DEVICE_PARAMS() throws {
        try XCTAssertEqual(EventId.CHANGE_DEVICE_PARAMS, EventId.fromValue(3))
    }

    func test_DOSE_RESET() throws {
        try XCTAssertEqual(EventId.DOSE_RESET, EventId.fromValue(4))
    }

    func test_USER_EVENT() throws {
        try XCTAssertEqual(EventId.USER_EVENT, EventId.fromValue(5))
    }

    func test_BATTERY_EMPTY_ALARM() throws {
        try XCTAssertEqual(EventId.BATTERY_EMPTY_ALARM, EventId.fromValue(6))
    }

    func test_CHARGE_START() throws {
        try XCTAssertEqual(EventId.CHARGE_START, EventId.fromValue(7))
    }

    func test_CHARGE_STOP() throws {
        try XCTAssertEqual(EventId.CHARGE_STOP, EventId.fromValue(8))
    }

    func test_DOSE_RATE_ALARM1() throws {
        try XCTAssertEqual(EventId.DOSE_RATE_ALARM1, EventId.fromValue(9))
    }

    func test_DOSE_RATE_ALARM2() throws {
        try XCTAssertEqual(EventId.DOSE_RATE_ALARM2, EventId.fromValue(10))
    }

    func test_DOSE_RATE_OFFSCALE() throws {
        try XCTAssertEqual(EventId.DOSE_RATE_OFFSCALE, EventId.fromValue(11))
    }

    func test_DOSE_ALARM1() throws {
        try XCTAssertEqual(EventId.DOSE_ALARM1, EventId.fromValue(12))
    }

    func test_DOSE_ALARM2() throws {
        try XCTAssertEqual(EventId.DOSE_ALARM2, EventId.fromValue(13))
    }

    func test_DOSE_OFFSCALE() throws {
        try XCTAssertEqual(EventId.DOSE_OFFSCALE, EventId.fromValue(14))
    }

    func test_TEMPERATURE_TOO_LOW() throws {
        try XCTAssertEqual(EventId.TEMPERATURE_TOO_LOW, EventId.fromValue(15))
    }

    func test_TEMPERATURE_TOO_HIGH() throws {
        try XCTAssertEqual(EventId.TEMPERATURE_TOO_HIGH, EventId.fromValue(16))
    }

    func test_TEXT_MESSAGE() throws {
        try XCTAssertEqual(EventId.TEXT_MESSAGE, EventId.fromValue(17))
    }

    func test_MEMORY_SNAPSHOT() throws {
        try XCTAssertEqual(EventId.MEMORY_SNAPSHOT, EventId.fromValue(18))
    }

    func test_SPECTRUM_RESET() throws {
        try XCTAssertEqual(EventId.SPECTRUM_RESET, EventId.fromValue(19))
    }

    func test_COUNT_RATE_ALARM1() throws {
        try XCTAssertEqual(EventId.COUNT_RATE_ALARM1, EventId.fromValue(20))
    }

    func test_COUNT_RATE_ALARM2() throws {
        try XCTAssertEqual(EventId.COUNT_RATE_ALARM2, EventId.fromValue(21))
    }

    func test_COUNT_RATE_OFFSCALE() throws {
        try XCTAssertEqual(EventId.COUNT_RATE_OFFSCALE, EventId.fromValue(22))
    }

    func test_unknown_high_value_throws() throws {
        assertThrows("IllegalArgument") { _ = try EventId.fromValue(99) }
    }

    func test_unknown_negative_value_throws() throws {
        assertThrows("IllegalArgument") { _ = try EventId.fromValue(-1) }
    }

    func test_all_values_distinct() throws {
        let values = EventId.allCases.map { $0.value }
        XCTAssertEqual(values.count, Set(values).count)
    }

    func test_entry_count_is_23() throws {
        XCTAssertEqual(23, EventId.allCases.count)
    }
}
