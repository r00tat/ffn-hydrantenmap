import XCTest
@testable import MeasurementKit

final class HaversineTests: XCTestCase {
    func testSamePointYieldsZero() {
        XCTAssertEqual(0.0, Haversine.distanceMeters(48.0, 16.0, 48.0, 16.0), accuracy: 0.001)
    }

    func testElevenMetersNorthOfNeusiedl() {
        // 0.0001 degrees latitude are about 11.1 m
        XCTAssertEqual(11.1, Haversine.distanceMeters(47.9500, 16.8400, 47.9501, 16.8400), accuracy: 0.2)
    }

    func testKnownDistanceViennaGraz145km() {
        XCTAssertEqual(145_000.0, Haversine.distanceMeters(48.2082, 16.3738, 47.0707, 15.4395), accuracy: 2_000.0)
    }
}
