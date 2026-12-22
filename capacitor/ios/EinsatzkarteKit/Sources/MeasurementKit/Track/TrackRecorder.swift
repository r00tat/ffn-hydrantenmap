import os

/// Writes Radiacode readings as measuring points. Not thread-safe: all calls,
/// including the writer's callbacks, belong on one queue.
public final class TrackRecorder {
    private struct LastSample {
        let lat: Double
        let lng: Double
        let time: Int64
        let doseUSvH: Double
    }

    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "RadiacodeTrack")

    private let config: TrackConfig
    private let writer: MarkerWriter
    private let nowMs: () -> Int64
    private let onWriteSuccess: (MarkerWriteResult) -> Void
    private var last: LastSample?
    private var stopped = false

    public init(
        config: TrackConfig,
        writer: MarkerWriter,
        nowMs: @escaping () -> Int64 = WallClock.nowMs,
        onWriteSuccess: @escaping (MarkerWriteResult) -> Void = { _ in }
    ) {
        self.config = config
        self.writer = writer
        self.nowMs = nowMs
        self.onWriteSuccess = onWriteSuccess
    }

    public func onMeasurement(_ measurement: Measurement, _ loc: LatLng?) {
        guard !stopped, let loc else { return }
        // A single NaN as the last value would disable the dose threshold for
        // the rest of the session.
        guard measurement.dosisleistungUSvH.isFinite else { return }

        let now = nowMs()
        if let last {
            let due = SampleGate.shouldSample(
                distanceM: Haversine.distanceMeters(last.lat, last.lng, loc.lat, loc.lng),
                dtSec: Double(now - last.time) / 1_000,
                doseRateDeltaUSvH: measurement.dosisleistungUSvH - last.doseUSvH,
                rate: config.sampleRate
            )
            if !due { return }
        }
        last = LastSample(lat: loc.lat, lng: loc.lng, time: now, doseUSvH: measurement.dosisleistungUSvH)
        writer.write(
            config: config, measurement: measurement, lat: loc.lat, lng: loc.lng,
            onSuccess: onWriteSuccess,
            onFailure: { error in
                // `last` stays: the SDK retries offline writes itself, and a
                // reset would flood the layer with points.
                Self.log.warning("marker write failed: \(String(describing: error))")
            }
        )
    }

    public func stop() { stopped = true }
}
