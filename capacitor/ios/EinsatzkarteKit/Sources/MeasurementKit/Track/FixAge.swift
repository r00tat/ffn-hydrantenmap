import Foundation

/// How old a position may be and still count as the current one. Without a limit
/// a lost GPS signal would put new readings at the last known place.
public enum FixAge {
    /// A point on the map claims that the value was measured right there.
    case measuringPoint
    /// Longer, because a phone lying still may get no updates. The web app hides
    /// a live location after the same time (`STALE_HARD_CUTOFF_MS`).
    case liveLocation

    var limit: TimeInterval {
        switch self {
        case .measuringPoint: 30
        case .liveLocation: 5 * 60
        }
    }

    public func accepts(_ timestamp: Date, now: Date = Date()) -> Bool {
        now.timeIntervalSince(timestamp) <= limit
    }
}
