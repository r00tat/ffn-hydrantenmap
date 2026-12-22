import XCTest
@testable import MeasurementKit

final class LiveLocationTests: XCTestCase {
    private final class FakeSink: LiveLocationDocSink {
        struct Failure: Error {}
        var writes: [LiveLocationSample] = []
        var deleted: [String] = []
        var pending: [(success: () -> Void, failure: (Error) -> Void)] = []
        var blocking = false

        func writeSample(
            _ config: LiveLocationConfig, _ sample: LiveLocationSample,
            onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
        ) {
            writes.append(sample)
            if blocking { pending.append((onSuccess, onFailure)) } else { onSuccess() }
        }

        func deleteDoc(
            _ config: LiveLocationConfig, onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
        ) {
            deleted.append(config.docId)
            onFailure(Failure())
        }
    }

    private func config(deviceId: String = "abc123") -> LiveLocationConfig {
        LiveLocationConfig(
            firecallId: "fc", uid: "user1", deviceId: deviceId, deviceLabel: "iPhone", name: "Max", email: "max@example.com"
        )
    }

    private func at(_ lat: Double) -> LiveLocationSample { LiveLocationSample(lat: lat, lng: 16) }

    func testDocIdIsPerDevice() {
        XCTAssertEqual(config().docId, "user1_abc123")
        XCTAssertEqual(config().legacyDocId, "user1")
        XCTAssertEqual(config(deviceId: " ").docId, "user1")
        XCTAssertNil(config(deviceId: "").legacyDocId)
    }

    func testFieldsLeaveOutMissingValues() {
        let expiresAt = Date(timeIntervalSince1970: 3_601)
        let base: [String: Any] = [
            "uid": "user1", "deviceId": "abc123", "deviceLabel": "iPhone", "name": "Max",
            "email": "max@example.com", "lat": 47.0, "lng": 16.0, "expiresAt": expiresAt,
        ]
        XCTAssertEqual(
            LiveLocationDocument.fields(config(), at(47), nowMs: 1_000) as NSDictionary, base as NSDictionary
        )
        let full = LiveLocationSample(lat: 47, lng: 16, accuracy: 5, heading: 90, speed: 1.5)
        XCTAssertEqual(
            LiveLocationDocument.fields(config(), full, nowMs: 1_000) as NSDictionary,
            base.merging(["accuracy": 5.0, "heading": 90.0, "speed": 1.5]) { $1 } as NSDictionary
        )
    }

    func testWritesOnIntervalOrDistance() {
        let sink = FakeSink()
        var now: Int64 = 0
        let pusher = LiveLocationPusher(config(), sink, intervalMs: 5_000, distanceM: 25, nowMs: { now })
        pusher.onLocation(at(47))
        now = 1_000
        pusher.onLocation(at(47.0001)) // 11 m
        XCTAssertEqual(1, sink.writes.count)
        pusher.onLocation(at(47.0003)) // 33 m
        XCTAssertEqual(2, sink.writes.count)
        now = 6_000
        pusher.onLocation(at(47.0003))
        XCTAssertEqual(3, sink.writes.count)
    }

    func testSettingsAreClampedAndUpdated() {
        let sink = FakeSink()
        var now: Int64 = 0
        let pusher = LiveLocationPusher(config(), sink, intervalMs: 0, distanceM: 1_000, nowMs: { now })
        pusher.onLocation(at(47))
        now = 999
        pusher.onLocation(at(47))
        XCTAssertEqual(1, sink.writes.count)
        now = 1_000
        pusher.onLocation(at(47))
        XCTAssertEqual(2, sink.writes.count)
        pusher.updateSettings(intervalMs: 60_000, distanceM: 1_000)
        now = 30_000
        pusher.onLocation(at(47))
        XCTAssertEqual(2, sink.writes.count)
    }

    func testSingleWriteInFlightAlsoAfterFailure() {
        let sink = FakeSink()
        sink.blocking = true
        var now: Int64 = 0
        let pusher = LiveLocationPusher(config(), sink, intervalMs: 1_000, distanceM: 0, nowMs: { now })
        pusher.onLocation(at(47))
        now = 10_000
        pusher.onLocation(at(48))
        XCTAssertEqual(1, sink.writes.count)
        sink.pending[0].failure(FakeSink.Failure())
        pusher.onLocation(at(48))
        XCTAssertEqual(2, sink.writes.count)
    }

    func testStopAndInvalidFixes() {
        let sink = FakeSink()
        let pusher = LiveLocationPusher(config(), sink, intervalMs: 1_000, distanceM: 0, nowMs: { 0 })
        pusher.onLocation(at(.nan))
        XCTAssertEqual(0, sink.writes.count)
        pusher.stop()
        pusher.onLocation(at(47))
        XCTAssertEqual(0, sink.writes.count)
        var completed = false
        pusher.deleteDoc { completed = true }
        XCTAssertEqual(sink.deleted, ["user1_abc123"])
        XCTAssertTrue(completed)
    }
}
