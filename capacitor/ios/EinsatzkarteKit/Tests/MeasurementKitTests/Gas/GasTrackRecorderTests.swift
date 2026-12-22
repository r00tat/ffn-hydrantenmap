import XCTest
@testable import MeasurementKit

/// Same cases as `useGasPointRecorder.test.ts` and `GasTrackRecorderTest.kt`.
final class GasTrackRecorderTests: XCTestCase {
    private final class Writer: GasMarkerWriter {
        var written: [GasReading] = []
        func write(config: TrackConfig, reading: GasReading, position: LatLng) { written.append(reading) }
    }

    private var now: Int64 = 1_000_000
    private let writer = Writer()
    private let here = LatLng(lat: 47.9, lng: 16.8)
    private lazy var recorder = GasTrackRecorder(
        TrackConfig(
            firecallId: "fc", layerId: "layer", sampleRate: .normal, deviceLabel: "X-am", creator: "", firestoreDb: ""
        ),
        writer, nowMs: { [unowned self] in self.now }
    )

    private func reading(_ value: Double, state: Int = 0, updatedAt: Int64? = nil) -> GasReading {
        GasReading(timestampMs: now, channels: [GasChannel(
            id: 0, gas: "CO", cas: "", unit: "ppm", value: value, decimals: 0, state: state, updatedAt: updatedAt ?? now
        )])
    }

    func testWritesTheFirstPointAtOnceAndThenWaitsForTheInterval() {
        recorder.onReading(reading(1), here)
        now += 3_000
        recorder.onReading(reading(2), here)
        XCTAssertEqual(1, writer.written.count)
        now += 12_000
        recorder.onReading(reading(3), here)
        XCTAssertEqual(2, writer.written.count)
    }

    func testWritesImmediatelyWhenAnAlarmStarts() {
        recorder.onReading(reading(1), here)
        now += 1_500
        recorder.onReading(reading(40, state: 0x0002), here)
        XCTAssertEqual("CO: A1", writer.written.last?.statusText())
    }

    func testWaitsForAPosition() {
        recorder.onReading(reading(1), nil)
        XCTAssertEqual(0, writer.written.count)
        recorder.onReading(reading(1), here)
        XCTAssertEqual(1, writer.written.count)
    }

    func testWritesNoStaleValue() {
        recorder.onReading(reading(1, updatedAt: now - GasReading.staleAfterMs - 1), here)
        XCTAssertEqual(1, writer.written.count)
        XCTAssertNil(writer.written[0].channels[0].value)
    }
}
