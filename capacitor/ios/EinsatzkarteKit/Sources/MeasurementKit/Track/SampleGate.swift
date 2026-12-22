/// Decides when the next measuring point is due. Same thresholds as the web
/// app and the Android app.
public enum SampleGate {
    private static let hardFloorSec = 1.0

    public static func shouldSample(
        distanceMeters: Double, secondsSinceLast: Double, config: SampleRateConfig
    ) -> Bool {
        if secondsSinceLast < config.minIntervalSec { return false }
        if secondsSinceLast >= config.maxIntervalSec { return true }
        return distanceMeters >= config.minDistanceMeters
    }

    public static func shouldSample(
        distanceM: Double, dtSec: Double, doseRateDeltaUSvH: Double?, rate: SampleRate
    ) -> Bool {
        if dtSec < hardFloorSec { return false }
        let maxInterval, minDistance, minDoseDelta: Double?
        switch rate {
        case .niedrig: (maxInterval, minDistance, minDoseDelta) = (30, 10, nil)
        case .normal: (maxInterval, minDistance, minDoseDelta) = (15, 5, nil)
        case .hoch: (maxInterval, minDistance, minDoseDelta) = (5, 2, nil)
        case let .custom(interval, distance, dose): (maxInterval, minDistance, minDoseDelta) = (interval, distance, dose)
        }
        if let maxInterval, dtSec >= maxInterval { return true }
        if let minDistance, distanceM >= minDistance { return true }
        if let minDoseDelta, let doseRateDeltaUSvH, abs(doseRateDeltaUSvH) >= minDoseDelta { return true }
        return false
    }
}
