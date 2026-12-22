import XCTest
@testable import MeasurementKit

final class GpsTrackRecorderTests: XCTestCase {
    private final class FakeLineUpdater: LineUpdater {
        struct Appended {
            let firecallId, lineId: String
            let lat, lng: Double
        }

        var writes: [Appended] = []
        /// Keeps the callbacks until ``releaseAll()`` instead of confirming at once.
        var blocking = false
        private var pending: [() -> Void] = []

        func append(
            firecallId: String, lineId: String, lat: Double, lng: Double, ts: Int64,
            onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
        ) {
            writes.append(Appended(firecallId: firecallId, lineId: lineId, lat: lat, lng: lng))
            if blocking { pending.append(onSuccess) } else { onSuccess() }
        }

        func releaseAll() {
            let callbacks = pending
            pending = []
            callbacks.forEach { $0() }
        }
    }

    private let config = GpsTrackConfig(
        firecallId: "fc", lineId: "line1", sampleRate: .normal, firestoreDb: "", creator: "me"
    )

    func testFirstFixWritesImmediately() {
        let w = FakeLineUpdater()
        GpsTrackRecorder(config, w, nowMs: { 0 }).onLocation(47, 16)
        XCTAssertEqual(1, w.writes.count)
        XCTAssertEqual(47, w.writes[0].lat, accuracy: 1e-9)
        XCTAssertEqual("fc", w.writes[0].firecallId)
        XCTAssertEqual("line1", w.writes[0].lineId)
    }

    func testSecondFixGatedBySampleRate() {
        let w = FakeLineUpdater()
        var now: Int64 = 0
        let rec = GpsTrackRecorder(config, w, nowMs: { now })
        rec.onLocation(47, 16)
        now += 500
        rec.onLocation(47.00001, 16.00001) // below the 1 s floor
        XCTAssertEqual(1, w.writes.count)
        now += 2_000
        rec.onLocation(47.00001, 16.00001) // above the floor, but far less than 5 m
        XCTAssertEqual(1, w.writes.count)
        now += 20_000
        rec.onLocation(47.00001, 16.00001) // the maximum interval forces a write
        XCTAssertEqual(2, w.writes.count)
    }

    func testNonFiniteFixIsIgnored() {
        let w = FakeLineUpdater()
        let rec = GpsTrackRecorder(config, w, nowMs: { 0 })
        rec.onLocation(.nan, 16)
        rec.onLocation(47, .infinity)
        XCTAssertEqual(0, w.writes.count)
        rec.onLocation(47, 16)
        XCTAssertEqual(1, w.writes.count)
    }

    func testStopPreventsFurtherWrites() {
        let w = FakeLineUpdater()
        var now: Int64 = 0
        let rec = GpsTrackRecorder(config, w, nowMs: { now })
        rec.onLocation(47, 16)
        rec.stop()
        now += 100_000
        rec.onLocation(48, 17)
        XCTAssertEqual(1, w.writes.count)
    }

    func testDropsFixesWhilePreviousWriteIsInFlight() {
        let w = FakeLineUpdater()
        w.blocking = true
        var now: Int64 = 0
        let rec = GpsTrackRecorder(config, w, nowMs: { now })
        rec.onLocation(47, 16)
        XCTAssertEqual(1, w.writes.count)
        now += 20_000
        rec.onLocation(47.001, 16) // passes the gate, but a write is running
        XCTAssertEqual(1, w.writes.count)
        w.releaseAll()
        rec.onLocation(47.001, 16)
        XCTAssertEqual(2, w.writes.count)
    }
}
