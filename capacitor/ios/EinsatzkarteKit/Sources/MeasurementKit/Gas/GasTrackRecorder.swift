public protocol GasMarkerWriter: AnyObject {
    func write(config: TrackConfig, reading: GasReading, position: LatLng)
}

/// Decides which readings become measuring points, like `useGasPointRecorder.ts`.
/// Not thread-safe: all calls belong on one queue.
public final class GasTrackRecorder {
    private static let minIntervalMs: Int64 = 1_000

    public let config: TrackConfig
    private let writer: GasMarkerWriter
    private let nowMs: () -> Int64
    private var last: (position: LatLng, time: Int64, status: String)?

    public init(_ config: TrackConfig, _ writer: GasMarkerWriter, nowMs: @escaping () -> Int64 = WallClock.nowMs) {
        self.config = config
        self.writer = writer
        self.nowMs = nowMs
    }

    public func onReading(_ reading: GasReading, _ position: LatLng?) {
        guard let position else { return }
        let now = nowMs()
        let current = reading.withoutStaleValues(nowMs: now)
        let status = current.statusText()
        if let last {
            let elapsed = now - last.time
            // An alarm that starts or ends must not wait for the next interval.
            let statusChanged = status != last.status && elapsed >= Self.minIntervalMs
            let due = SampleGate.shouldSample(
                distanceM: Haversine.distanceMeters(
                    last.position.lat, last.position.lng, position.lat, position.lng
                ),
                dtSec: Double(elapsed) / 1_000,
                doseRateDeltaUSvH: nil,
                rate: config.sampleRate
            )
            if !statusChanged && !due { return }
        }
        last = (position, now, status)
        writer.write(config: config, reading: current, position: position)
    }
}
