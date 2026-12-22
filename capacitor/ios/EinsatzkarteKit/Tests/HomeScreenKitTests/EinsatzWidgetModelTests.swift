import XCTest
@testable import HomeScreenKit

/// Port of EinsatzWidgetModelTest.kt.
final class EinsatzWidgetModelTests: XCTestCase {
    private let vienna = TimeZone(identifier: "Europe/Vienna")!
    private let hour: Int64 = 60 * 60 * 1000
    private let now: Int64 = 1_800_000_000_000

    private func data(_ dateMs: Int64?, _ abrueckenMs: Int64? = nil) -> EinsatzWidgetData {
        EinsatzWidgetData(id: "x", name: "T1", dateMs: dateMs, abrueckenMs: abrueckenMs, updatedAtMs: 0)
    }

    func testRunsWithinTheLimitWithoutAbruecken() {
        XCTAssertEqual(EinsatzWidgetModel.phase(data(now - 2 * hour), nowMs: now), .running)
    }

    func testEndsWithAbrueckenOrAfterTheLimit() {
        XCTAssertEqual(EinsatzWidgetModel.phase(data(now - hour, now), nowMs: now), .ended)
        XCTAssertEqual(EinsatzWidgetModel.phase(data(now - 25 * hour), nowMs: now), .ended)
        XCTAssertEqual(EinsatzWidgetModel.phase(data(nil), nowMs: now), .ended)
    }

    func testFormatsDurations() {
        XCTAssertEqual(EinsatzWidgetModel.formatDuration(45 * 60_000), "45 min")
        XCTAssertEqual(EinsatzWidgetModel.formatDuration(125 * 60_000), "2 h 05 min")
        XCTAssertEqual(EinsatzWidgetModel.formatDuration(-1), "0 min")
    }

    func testFormatsTheAlarmTimeWithDateOnlyForOtherDays() throws {
        let alarm = try XCTUnwrap(FirecallTimeParser.parse("2026-12-18T13:32:00.000Z"))
        let sameDay = try XCTUnwrap(FirecallTimeParser.parse("2026-12-18T20:00:00.000Z"))
        let nextDay = try XCTUnwrap(FirecallTimeParser.parse("2026-12-19T08:00:00.000Z"))
        XCTAssertEqual(EinsatzWidgetModel.formatAlarmTime(alarm, nowMs: sameDay, timeZone: vienna), "14:32")
        XCTAssertEqual(EinsatzWidgetModel.formatAlarmTime(alarm, nowMs: nextDay, timeZone: vienna), "18.12. 14:32")
    }

    func testParsesIsoTimestamps() {
        XCTAssertEqual(FirecallTimeParser.parse("2026-12-18T13:20:00.000Z"), 1_797_600_000_000)
        XCTAssertEqual(FirecallTimeParser.parse("2026-12-18T14:20:00+01:00"), 1_797_600_000_000)
    }

    func testParsesGermanTimestampsInTheLocalZone() throws {
        let expected = try XCTUnwrap(FirecallTimeParser.parse("2026-12-18T13:20:00.000Z"))
        XCTAssertEqual(FirecallTimeParser.parse("18.12.2026 14:20:00", localZone: vienna), expected)
        XCTAssertEqual(FirecallTimeParser.parse("2026-12-18T14:20", localZone: vienna), expected)
    }

    func testIgnoresEmptyOrUnreadableValues() {
        XCTAssertNil(FirecallTimeParser.parse(nil))
        XCTAssertNil(FirecallTimeParser.parse(""))
        XCTAssertNil(FirecallTimeParser.parse("gestern"))
        XCTAssertNil(FirecallTimeParser.parse("2026-12-18T13:20:00.000Z trailing"))
    }

    // MARK: iOS only

    func testTimelineContainsTheEndOfTheLimitAndMidnight() throws {
        let alarm = try XCTUnwrap(FirecallTimeParser.parse("2026-12-18T13:32:00.000Z"))
        let time = alarm + hour
        let midnight = try XCTUnwrap(FirecallTimeParser.parse("2026-12-18T23:00:00.000Z"))
        XCTAssertEqual(
            EinsatzWidgetModel.timeline(data(alarm), nowMs: time, timeZone: vienna), [time, midnight, alarm + 24 * hour]
        )
        XCTAssertEqual(
            EinsatzWidgetModel.timeline(data(alarm, alarm + 1), nowMs: time, timeZone: vienna), [time, midnight]
        )
    }
}
