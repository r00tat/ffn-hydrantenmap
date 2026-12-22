import XCTest
@testable import MeasurementKit

/// Port of `FirestoreLineUpdaterTest.kt`.
final class LineUpdateTests: XCTestCase {
    private func compute(_ json: String?, _ lat: Double, _ lng: Double) -> LineUpdate {
        LineUpdate.compute(existingPositionsJson: json, appending: [LatLng(lat: lat, lng: lng)])
    }

    func testAppendPositionsOnEmptyPositionsInitializesArray() {
        let upd = compute(nil, 47.0, 16.0)
        XCTAssertEqual("[[47.0,16.0]]", upd.positionsJson)
        XCTAssertEqual(47.0, upd.destLat, accuracy: 1e-9)
        XCTAssertEqual(16.0, upd.destLng, accuracy: 1e-9)
        XCTAssertEqual(0.0, upd.distance, accuracy: 1e-6)
    }

    func testAppendPositionsAccumulatesDistance() {
        let first = compute(nil, 47.0, 16.0)
        let second = compute(first.positionsJson, 47.001, 16.0)
        XCTAssertTrue((100.0...115.0).contains(second.distance), "got \(second.distance)")
        XCTAssertTrue(second.positionsJson.hasPrefix("[[47.0,16.0]"))
    }

    func testAppendPositionsToleratesMalformedExistingJson() {
        XCTAssertEqual("[[47.0,16.0]]", compute("this is not json", 47.0, 16.0).positionsJson)
    }

    func testThreePointRoundTripAccumulatesDistance() {
        let a = compute(nil, 47.0, 16.0)
        let b = compute(a.positionsJson, 47.001, 16.0)
        let c = compute(b.positionsJson, 47.002, 16.0)
        XCTAssertTrue((200.0...230.0).contains(c.distance), "got \(c.distance)")
        XCTAssertTrue(c.positionsJson.hasPrefix("[[47.0,16.0],[47.001,16.0],[47.002"))
    }

    func testAppendsSeveralPointsAtOnce() {
        let upd = LineUpdate.compute(
            existingPositionsJson: "[[47.0,16.0]]",
            appending: [LatLng(lat: 47.001, lng: 16.0), LatLng(lat: 47.002, lng: 16.0)]
        )
        XCTAssertEqual("[[47.0,16.0],[47.001,16.0],[47.002,16.0]]", upd.positionsJson)
        XCTAssertEqual(47.002, upd.destLat, accuracy: 1e-9)
        XCTAssertTrue((200.0...230.0).contains(upd.distance), "got \(upd.distance)")
    }

    func testEmptyArrayStringIsTreatedAsEmpty() {
        let upd = compute("[]", 47.0, 16.0)
        XCTAssertEqual("[[47.0,16.0]]", upd.positionsJson)
        XCTAssertEqual(0.0, upd.distance, accuracy: 1e-9)
    }

    func testWhitespaceTolerantParse() {
        let upd = compute("[ [47.0, 16.0] ]", 47.001, 16.0)
        XCTAssertTrue((100.0...115.0).contains(upd.distance), "got \(upd.distance)")
    }

    func testFields() {
        XCTAssertEqual(
            compute(nil, 47.5, 16.5).fields as NSDictionary,
            ["positions": "[[47.5,16.5]]", "destLat": 47.5, "destLng": 16.5, "distance": 0.0] as NSDictionary
        )
    }
}
