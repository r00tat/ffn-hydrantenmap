import XCTest
@testable import MeasurementKit

/// Pins the documents to `FirestoreMarkerWriter.kt` and `FirestoreGasMarkerWriter.kt`.
final class MarkerDocumentTests: XCTestCase {
    private let config = TrackConfig(
        firecallId: "fc", layerId: "layer", sampleRate: .normal, deviceLabel: "RC-103", creator: "me", firestoreDb: ""
    )
    private let now: Int64 = 1_769_860_800_007

    override func tearDown() {
        TrackWeather.set([:], expiresAtMs: 0)
        super.tearDown()
    }

    private func measurement(dose: Double, errors: Double?) -> MeasurementKit.Measurement {
        MeasurementKit.Measurement(
            timestampMs: 1, dosisleistungUSvH: dose, cps: 5, doseUSv: 7, durationSec: 8, temperatureC: 9,
            chargePct: 10, dosisleistungErrPct: errors, cpsErrPct: errors
        )
    }

    func testRadiacodeMarkerFields() {
        TrackWeather.set(["wetter_wind": 3], expiresAtMs: now)
        let doc = MarkerDocument.radiacode(
            config: config, measurement: measurement(dose: 0.1234, errors: 2), lat: 47.9, lng: 16.8, nowMs: now
        )
        XCTAssertEqual(doc as NSDictionary, [
            "type": "marker", "name": "0.123 µSv/h", "layer": "layer", "lat": 47.9, "lng": 16.8,
            "fieldData": [
                "dosisleistung": 0.1234, "dosisleistungErrPct": 2.0, "cps": 5.0, "cpsErrPct": 2.0,
                "device": "RC-103", "wetter_wind": 3,
            ] as [String: Any],
            "datum": "2026-01-31T12:00:00.007Z", "created": "2026-01-31T12:00:00.007Z",
            "creator": "me", "zIndex": now,
        ] as NSDictionary)
    }

    func testMissingErrorsAreLeftOut() {
        let doc = MarkerDocument.radiacode(
            config: config, measurement: measurement(dose: 0.1, errors: nil), lat: 47.9, lng: 16.8, nowMs: now
        )
        let fieldData = doc["fieldData"] as? [String: Any]
        XCTAssertEqual(fieldData.map { Set($0.keys) }, ["dosisleistung", "cps", "device"])
    }

    func testGasMarkerWithoutValue() {
        let channel = GasChannel(
            id: 0, gas: "CO", cas: "", unit: "ppm", value: nil, decimals: 0, state: 0, updatedAt: now
        )
        let doc = MarkerDocument.gas(
            config: config, reading: GasReading(timestampMs: now, channels: [channel]),
            position: LatLng(lat: 47.9, lng: 16.8), nowMs: now
        )
        XCTAssertEqual(doc["name"] as? String, "Kein Messwert")
        XCTAssertEqual(
            doc["fieldData"] as? NSDictionary, ["status": "CO: kein Messwert", "device": "RC-103"] as NSDictionary
        )
    }

    func testNumbersAreRoundedLikeOnAndroid() {
        XCTAssertEqual(JavaFormat.fixed(0.0625, decimals: 3), "0.063") // C prints 0.062
        XCTAssertEqual(JavaFormat.fixed(1.005, decimals: 2), "1.01") // C prints 1.00
        XCTAssertEqual(JavaFormat.fixed(20.9, decimals: 1), "20.9")
        XCTAssertEqual(JavaFormat.fixed(-1, decimals: 0), "-1")
        XCTAssertEqual(JavaFormat.fixed(123_000, decimals: 0), "123000")
        XCTAssertEqual(JavaFormat.fixed(0.00001, decimals: 3), "0.000")
    }
}
