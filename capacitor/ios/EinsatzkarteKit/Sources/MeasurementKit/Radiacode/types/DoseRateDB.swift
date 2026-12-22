import Foundation

/// Database record for dose-rate measurements. Mirrors Python `DoseRateDB`.
///
/// `count` is a u32, hence `Int64`.
public struct DoseRateDB: Hashable, Sendable {
    public let dt: Date
    public let count: Int64
    public let countRate: Float
    public let doseRate: Float
    public let doseRateErr: Double
    public let flags: Int

    public init(
        dt: Date,
        count: Int64,
        countRate: Float,
        doseRate: Float,
        doseRateErr: Double,
        flags: Int
    ) {
        self.dt = dt
        self.count = count
        self.countRate = countRate
        self.doseRate = doseRate
        self.doseRateErr = doseRateErr
        self.flags = flags
    }
}
