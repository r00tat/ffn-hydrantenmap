import XCTest
@testable import MeasurementKit

final class SampleGateTests: XCTestCase {
    private let normal = SampleRateConfig(minDistanceMeters: 5.0, minIntervalSec: 1.0, maxIntervalSec: 15.0)

    private func sample(_ distance: Double, _ dt: Double, _ dose: Double?, _ rate: SampleRate) -> Bool {
        SampleGate.shouldSample(distanceM: distance, dtSec: dt, doseRateDeltaUSvH: dose, rate: rate)
    }

    func testSkipsWhenBelowMinInterval() {
        XCTAssertFalse(SampleGate.shouldSample(distanceMeters: 100, secondsSinceLast: 0.5, config: normal))
    }

    func testWritesWhenMaxIntervalExceededEvenIfDistanceIsZero() {
        XCTAssertTrue(SampleGate.shouldSample(distanceMeters: 0, secondsSinceLast: 20, config: normal))
    }

    func testWritesWhenDistanceAboveMinDistanceAndAboveMinInterval() {
        XCTAssertTrue(SampleGate.shouldSample(distanceMeters: 10, secondsSinceLast: 2, config: normal))
    }

    func testSkipsWhenDistanceBelowMinDistanceAndStillUnderMaxInterval() {
        XCTAssertFalse(SampleGate.shouldSample(distanceMeters: 2, secondsSinceLast: 2, config: normal))
    }

    func testRateConfigTableMatchesTsRateConfig() throws {
        XCTAssertEqual(try SampleRateConfig.of("niedrig"), SampleRateConfig(minDistanceMeters: 10, minIntervalSec: 1, maxIntervalSec: 30))
        XCTAssertEqual(try SampleRateConfig.of("normal"), SampleRateConfig(minDistanceMeters: 5, minIntervalSec: 1, maxIntervalSec: 15))
        XCTAssertEqual(try SampleRateConfig.of("hoch"), SampleRateConfig(minDistanceMeters: 2, minIntervalSec: 1, maxIntervalSec: 5))
    }

    func testPresetsMapping() throws {
        XCTAssertEqual(.niedrig, try SampleRate.fromString("niedrig"))
        XCTAssertEqual(.normal, try SampleRate.fromString("normal"))
        XCTAssertEqual(.hoch, try SampleRate.fromString("hoch"))
    }

    func testCustomOnlyIntervalTriggersOnMaxInterval() {
        let rate = SampleRate.custom(maxIntervalSec: 10, minDistanceMeters: nil, minDoseRateDeltaUSvH: nil)
        XCTAssertFalse(sample(100, 5, nil, rate))
        XCTAssertTrue(sample(0, 10, nil, rate))
    }

    func testCustomOnlyDistanceTriggersOnDistance() {
        let rate = SampleRate.custom(maxIntervalSec: nil, minDistanceMeters: 5, minDoseRateDeltaUSvH: nil)
        XCTAssertFalse(sample(4.9, 3600, nil, rate))
        XCTAssertTrue(sample(5, 2, nil, rate))
    }

    func testCustomOnlyDoseDeltaTriggersOnAbsDelta() {
        let rate = SampleRate.custom(maxIntervalSec: nil, minDistanceMeters: nil, minDoseRateDeltaUSvH: 0.1)
        XCTAssertFalse(sample(0, 5, 0.05, rate))
        XCTAssertTrue(sample(0, 5, -0.2, rate))
    }

    func testCustomHardOneSecondFloorApplies() {
        let rate = SampleRate.custom(maxIntervalSec: 0, minDistanceMeters: 0, minDoseRateDeltaUSvH: 0)
        XCTAssertFalse(sample(100, 0.5, 1, rate))
        XCTAssertTrue(sample(100, 1, 1, rate))
    }

    func testCustomAllNilNeverSamples() {
        let rate = SampleRate.custom(maxIntervalSec: nil, minDistanceMeters: nil, minDoseRateDeltaUSvH: nil)
        XCTAssertFalse(sample(100, 60, 10, rate))
    }

    func testPresetsViaNewApiBehaveLikeConfigBasedApi() {
        XCTAssertFalse(sample(4.9, 2, nil, .normal))
        XCTAssertTrue(sample(5, 2, nil, .normal))
        XCTAssertTrue(sample(0, 15, nil, .normal))
        XCTAssertFalse(sample(100, 0.5, nil, .normal))
    }

    func testUnknownRateIsRejected() {
        XCTAssertThrowsError(try SampleRate.fromString("custom")) {
            XCTAssertEqual("\($0)", "Unknown sample rate: custom")
        }
        XCTAssertThrowsError(try SampleRateConfig.of("x"))
    }
}
