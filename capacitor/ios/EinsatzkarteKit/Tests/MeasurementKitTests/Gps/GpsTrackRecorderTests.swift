import XCTest
@testable import MeasurementKit

final class GpsTrackRecorderTests: XCTestCase {
    private final class FakeLineUpdater: LineUpdater {
        struct Appended {
            let firecallId, lineId: String
            let points: [LatLng]
        }

        var writes: [Appended] = []
        /// Keeps the callbacks instead of confirming at once, like a phone
        /// without network.
        var blocking = false
        private var pending: [(success: () -> Void, failure: (Error) -> Void)] = []

        func append(
            firecallId: String, lineId: String, points: [LatLng],
            onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
        ) {
            writes.append(Appended(firecallId: firecallId, lineId: lineId, points: points))
            if blocking { pending.append((onSuccess, onFailure)) } else { onSuccess() }
        }

        func releaseAll() { take().forEach { $0.success() } }
        func failAll() { take().forEach { $0.failure(CocoaError(.fileReadUnknown)) } }

        private func take() -> [(success: () -> Void, failure: (Error) -> Void)] {
            defer { pending = [] }
            return pending
        }
    }

    private let config = GpsTrackConfig(
        firecallId: "fc", lineId: "line1", sampleRate: .normal, firestoreDb: "", creator: "me"
    )

    func testFirstFixWritesImmediately() {
        let w = FakeLineUpdater()
        GpsTrackRecorder(config, w, nowMs: { 0 }).onLocation(47, 16)
        XCTAssertEqual(1, w.writes.count)
        XCTAssertEqual(47, w.writes[0].points[0].lat, accuracy: 1e-9)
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

    func testKeepsFixesWhilePreviousWriteIsInFlight() {
        let w = FakeLineUpdater()
        w.blocking = true
        var now: Int64 = 0
        let rec = GpsTrackRecorder(config, w, nowMs: { now })
        for lat in [47, 47.001, 47.002] {
            rec.onLocation(lat, 16)
            now += 20_000
        }
        XCTAssertEqual([[47]], w.writes.map { $0.points.map(\.lat) })
        w.releaseAll()
        XCTAssertEqual([[47], [47.001, 47.002]], w.writes.map { $0.points.map(\.lat) })
    }

    func testWritesWaitingPointsAfterStop() {
        let w = FakeLineUpdater()
        w.blocking = true
        var now: Int64 = 0
        var rec: GpsTrackRecorder? = GpsTrackRecorder(config, w, nowMs: { now })
        rec?.onLocation(47, 16)
        now += 20_000
        rec?.onLocation(47.001, 16)
        rec?.stop()
        rec = nil
        w.releaseAll()
        XCTAssertEqual([[47], [47.001]], w.writes.map { $0.points.map(\.lat) })
    }

    func testFailedPointsAreWrittenAgainInOrder() {
        let w = FakeLineUpdater()
        w.blocking = true
        var now: Int64 = 0
        let rec = GpsTrackRecorder(config, w, nowMs: { now })
        rec.onLocation(47, 16)
        now += 20_000
        rec.onLocation(47.001, 16)
        w.failAll()
        XCTAssertEqual(1, w.writes.count)
        now += 500
        rec.onLocation(47.001, 16) // too early for a new point, but a chance to retry
        XCTAssertEqual([[47], [47, 47.001]], w.writes.map { $0.points.map(\.lat) })
    }
}
