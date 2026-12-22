import XCTest
@testable import MeasurementKit

final class TrackWeatherTests: XCTestCase {
    override func tearDown() {
        TrackWeather.set([:], expiresAtMs: 0)
        super.tearDown()
    }

    func testFieldsExpire() {
        TrackWeather.set(["wetter_wind": 3.0], expiresAtMs: 1_000)
        XCTAssertEqual(["wetter_wind": 3.0] as NSDictionary, TrackWeather.fields(nowMs: 1_000) as NSDictionary)
        XCTAssertEqual([:] as NSDictionary, TrackWeather.fields(nowMs: 1_001) as NSDictionary)
    }

    func testWholeNumbersAreStoredAsIntegers() {
        TrackWeather.set(
            ["a": NSNumber(value: 3.0), "b": NSNumber(value: 3.5), "c": "Neusiedl", "d": true], expiresAtMs: 1_000
        )
        let fields = TrackWeather.fields(nowMs: 0)
        XCTAssertTrue(fields["a"] is Int64)
        XCTAssertEqual(fields["a"] as? Int64, 3)
        XCTAssertEqual(fields["b"] as? Double, 3.5)
        XCTAssertEqual(fields["c"] as? String, "Neusiedl")
        XCTAssertEqual(fields["d"] as? Bool, true)
    }
}
