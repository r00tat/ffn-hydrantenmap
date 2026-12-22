public struct UnknownSampleRate: Error, CustomStringConvertible {
    public let rate: String
    public var description: String { "Unknown sample rate: \(rate)" }
}

public enum SampleRate: Hashable, Sendable {
    case niedrig
    case normal
    case hoch
    /// A `nil` threshold never triggers.
    case custom(maxIntervalSec: Double?, minDistanceMeters: Double?, minDoseRateDeltaUSvH: Double?)

    public static func fromString(_ s: String) throws -> SampleRate {
        switch s {
        case "niedrig": return .niedrig
        case "normal": return .normal
        case "hoch": return .hoch
        default: throw UnknownSampleRate(rate: s)
        }
    }
}

public struct SampleRateConfig: Hashable, Sendable {
    public let minDistanceMeters: Double
    public let minIntervalSec: Double
    public let maxIntervalSec: Double

    public init(minDistanceMeters: Double, minIntervalSec: Double, maxIntervalSec: Double) {
        self.minDistanceMeters = minDistanceMeters
        self.minIntervalSec = minIntervalSec
        self.maxIntervalSec = maxIntervalSec
    }

    public static func of(_ rate: String) throws -> SampleRateConfig {
        switch rate {
        case "niedrig": return SampleRateConfig(minDistanceMeters: 10, minIntervalSec: 1, maxIntervalSec: 30)
        case "normal": return SampleRateConfig(minDistanceMeters: 5, minIntervalSec: 1, maxIntervalSec: 15)
        case "hoch": return SampleRateConfig(minDistanceMeters: 2, minIntervalSec: 1, maxIntervalSec: 5)
        default: throw UnknownSampleRate(rate: rate)
        }
    }
}
