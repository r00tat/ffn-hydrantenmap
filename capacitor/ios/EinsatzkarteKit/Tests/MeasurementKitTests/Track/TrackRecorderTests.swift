import XCTest
@testable import MeasurementKit

final class TrackRecorderTests: XCTestCase {
    private func meas(dose: Double = 0.1) -> MeasurementKit.Measurement {
        MeasurementKit.Measurement(
            timestampMs: 0, dosisleistungUSvH: dose, cps: 5,
            doseUSv: nil, durationSec: nil, temperatureC: nil, chargePct: nil,
            dosisleistungErrPct: nil, cpsErrPct: nil
        )
    }

    private let config = TrackConfig(
        firecallId: "fc1", layerId: "l1", sampleRate: .normal,
        deviceLabel: "RC-103 (S1)", creator: "u@x", firestoreDb: ""
    )
    private let here = LatLng(lat: 48, lng: 16)

    private final class FakeWriter: MarkerWriter {
        var calls: [LatLng] = []

        func write(
            config: TrackConfig, measurement: MeasurementKit.Measurement, lat: Double, lng: Double,
            onSuccess: @escaping (MarkerWriteResult) -> Void, onFailure: @escaping (Error) -> Void
        ) {
            calls.append(LatLng(lat: lat, lng: lng))
            onSuccess(MarkerWriteResult(
                docId: "doc\(calls.count)", lat: lat, lng: lng, timestampMs: measurement.timestampMs,
                dosisleistungUSvH: measurement.dosisleistungUSvH, cps: measurement.cps, layerId: config.layerId
            ))
        }
    }

    func testNoWriteWithoutLocation() {
        let w = FakeWriter()
        TrackRecorder(config: config, writer: w, nowMs: { 1_000 }).onMeasurement(meas(), nil)
        XCTAssertEqual(0, w.calls.count)
    }

    func testFirstSampleWithLocationWrites() {
        let w = FakeWriter()
        var written: [MarkerWriteResult] = []
        let r = TrackRecorder(config: config, writer: w, nowMs: { 1_000 }, onWriteSuccess: { written.append($0) })
        r.onMeasurement(meas(), here)
        XCTAssertEqual(1, w.calls.count)
        XCTAssertEqual(written.map(\.docId), ["doc1"])
        XCTAssertEqual(written.map(\.layerId), ["l1"])
    }

    func testSecondSampleSkippedWhenBelowMinInterval() {
        let w = FakeWriter()
        var now: Int64 = 1_000
        let r = TrackRecorder(config: config, writer: w, nowMs: { now })
        r.onMeasurement(meas(), here)
        now += 500
        r.onMeasurement(meas(), LatLng(lat: 48.0001, lng: 16))
        XCTAssertEqual(1, w.calls.count)
    }

    func testSecondSampleWrittenAfterMaxIntervalWithoutMoving() {
        let w = FakeWriter()
        var now: Int64 = 1_000
        let r = TrackRecorder(config: config, writer: w, nowMs: { now })
        r.onMeasurement(meas(), here)
        now += 16_000
        r.onMeasurement(meas(), here)
        XCTAssertEqual(2, w.calls.count)
    }

    func testStopPreventsFurtherWrites() {
        let w = FakeWriter()
        var now: Int64 = 1_000
        let r = TrackRecorder(config: config, writer: w, nowMs: { now })
        r.onMeasurement(meas(), here)
        r.stop()
        now += 20_000
        r.onMeasurement(meas(), LatLng(lat: 48.1, lng: 16.1))
        XCTAssertEqual(1, w.calls.count)
    }

    func testNonFiniteDoseRateIsIgnored() {
        let w = FakeWriter()
        let r = TrackRecorder(config: config, writer: w, nowMs: { 1_000 })
        r.onMeasurement(meas(dose: .nan), here)
        r.onMeasurement(meas(dose: .infinity), here)
        XCTAssertEqual(0, w.calls.count)
    }

    func testCustomWithDoseDeltaWritesWhenDoseChangesEnough() {
        let w = FakeWriter()
        var now: Int64 = 0
        // Interval and distance are out of reach, so only the dose counts.
        let custom = TrackConfig(
            firecallId: "fc", layerId: "l1",
            sampleRate: .custom(maxIntervalSec: 3600, minDistanceMeters: 10_000, minDoseRateDeltaUSvH: 0.1),
            deviceLabel: "dev", creator: "me", firestoreDb: ""
        )
        let r = TrackRecorder(config: custom, writer: w, nowMs: { now })
        r.onMeasurement(meas(dose: 0.05), here)
        XCTAssertEqual(1, w.calls.count)
        now += 2_000
        r.onMeasurement(meas(dose: 0.08), here)
        XCTAssertEqual(1, w.calls.count)
        now += 2_000
        r.onMeasurement(meas(dose: 0.20), here)
        XCTAssertEqual(2, w.calls.count)
    }
}
