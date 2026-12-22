import XCTest
@testable import MeasurementKit

final class FixAgeTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_000_000)

    func testMeasuringPointNeedsAFreshFix() {
        XCTAssertTrue(FixAge.measuringPoint.accepts(now.addingTimeInterval(-30), now: now))
        XCTAssertFalse(FixAge.measuringPoint.accepts(now.addingTimeInterval(-31), now: now))
    }

    func testLiveLocationToleratesAPhoneLyingStill() {
        XCTAssertTrue(FixAge.liveLocation.accepts(now.addingTimeInterval(-300), now: now))
        XCTAssertFalse(FixAge.liveLocation.accepts(now.addingTimeInterval(-301), now: now))
    }

    func testAcceptsAFixSlightlyInTheFuture() {
        XCTAssertTrue(FixAge.measuringPoint.accepts(now.addingTimeInterval(1), now: now))
    }
}
