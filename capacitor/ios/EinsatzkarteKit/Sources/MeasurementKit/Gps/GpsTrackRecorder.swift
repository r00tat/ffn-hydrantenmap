public struct GpsTrackConfig: Hashable, Sendable {
    public let firecallId: String
    public let lineId: String
    public let sampleRate: SampleRate
    public let firestoreDb: String
    public let creator: String

    public init(firecallId: String, lineId: String, sampleRate: SampleRate, firestoreDb: String, creator: String) {
        self.firecallId = firecallId
        self.lineId = lineId
        self.sampleRate = sampleRate
        self.firestoreDb = firestoreDb
        self.creator = creator
    }
}

/// The callbacks must arrive on the thread or queue that drives the recorder.
/// `onSuccess` means the points are safely stored on the device, not that they
/// have reached the server.
public protocol LineUpdater: AnyObject {
    func append(
        firecallId: String,
        lineId: String,
        points: [LatLng],
        onSuccess: @escaping () -> Void,
        onFailure: @escaping (Error) -> Void
    )
}

/// Not thread-safe: all calls, including the updater's callbacks, belong on
/// one queue.
///
/// Only one write is in flight. An append reads the line first, so a second one
/// started before the first is stored would drop its points. Without network an
/// append can take as long as the outage; the points wait here meanwhile.
public final class GpsTrackRecorder {
    private let config: GpsTrackConfig
    private let updater: LineUpdater
    private let nowMs: () -> Int64
    private var last: (lat: Double, lng: Double, time: Int64)?
    private var stopped = false
    private var writeInFlight = false
    private var waiting: [LatLng] = []

    public init(_ config: GpsTrackConfig, _ updater: LineUpdater, nowMs: @escaping () -> Int64 = WallClock.nowMs) {
        self.config = config
        self.updater = updater
        self.nowMs = nowMs
    }

    public func onLocation(_ lat: Double, _ lng: Double) {
        guard !stopped, lat.isFinite, lng.isFinite else { return }
        let now = nowMs()
        if let last {
            let due = SampleGate.shouldSample(
                distanceM: Haversine.distanceMeters(last.lat, last.lng, lat, lng),
                dtSec: Double(now - last.time) / 1_000,
                doseRateDeltaUSvH: nil,
                rate: config.sampleRate
            )
            if !due { return flush() }
        }
        last = (lat, lng, now)
        waiting.append(LatLng(lat: lat, lng: lng))
        flush()
    }

    /// Takes no more points. The ones still waiting are written nevertheless.
    public func stop() { stopped = true }

    /// The callbacks hold the recorder on purpose: after `stop()` nobody else
    /// does, and the waiting points would be lost with it.
    private func flush() {
        guard !writeInFlight, !waiting.isEmpty else { return }
        let batch = waiting
        waiting = []
        writeInFlight = true
        updater.append(
            firecallId: config.firecallId, lineId: config.lineId, points: batch,
            onSuccess: {
                self.writeInFlight = false
                self.flush()
            },
            onFailure: { _ in
                // The next fix tries again.
                self.waiting = batch + self.waiting
                self.writeInFlight = false
            }
        )
    }
}
