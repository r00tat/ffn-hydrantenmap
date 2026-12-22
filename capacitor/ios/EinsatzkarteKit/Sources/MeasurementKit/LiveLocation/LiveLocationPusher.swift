/// Throttles GPS updates by time OR distance and writes the live location
/// document. Only one write is in flight; samples in between are dropped.
///
/// Not thread-safe: all calls, including the sink's callbacks, belong on one
/// queue. The very first fix after the start is always written.
public final class LiveLocationPusher {
    private let config: LiveLocationConfig
    private let sink: LiveLocationDocSink
    private let nowMs: () -> Int64
    private var intervalMs: Int64
    private var distanceM: Double
    private var last: (lat: Double, lng: Double, time: Int64)?
    private var stopped = false
    private var writeInFlight = false

    public init(
        _ config: LiveLocationConfig,
        _ sink: LiveLocationDocSink,
        intervalMs: Int64,
        distanceM: Double,
        nowMs: @escaping () -> Int64 = WallClock.nowMs
    ) {
        self.config = config
        self.sink = sink
        self.intervalMs = max(intervalMs, 1_000)
        self.distanceM = max(distanceM, 0)
        self.nowMs = nowMs
    }

    public func updateSettings(intervalMs: Int64, distanceM: Double) {
        self.intervalMs = max(intervalMs, 1_000)
        self.distanceM = max(distanceM, 0)
    }

    public func onLocation(_ sample: LiveLocationSample) {
        guard !stopped, sample.lat.isFinite, sample.lng.isFinite, !writeInFlight else { return }
        let now = nowMs()
        if let last {
            let distance = Haversine.distanceMeters(last.lat, last.lng, sample.lat, sample.lng)
            if now - last.time < intervalMs && distance < distanceM { return }
        }
        last = (sample.lat, sample.lng, now)
        writeInFlight = true
        sink.writeSample(
            config, sample,
            onSuccess: { [weak self] in self?.writeInFlight = false },
            onFailure: { [weak self] _ in self?.writeInFlight = false }
        )
    }

    public func stop() { stopped = true }

    /// Best effort, called right after ``stop()``. Without it the marker stays
    /// on the maps of the others until it counts as outdated.
    public func deleteDoc(completion: @escaping () -> Void = {}) {
        sink.deleteDoc(config, onSuccess: completion, onFailure: { _ in completion() })
    }
}
