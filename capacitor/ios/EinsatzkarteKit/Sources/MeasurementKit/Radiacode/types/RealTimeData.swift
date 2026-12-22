import Foundation

/// Real-time radiation measurement data from the device. Mirrors Python `RealTimeData`.
///
/// `countRate` and `doseRate` are the raw 32-bit floats of the wire format;
/// `countRateErr` and `doseRateErr` are percentages (u16 / 10).
public struct RealTimeData: Hashable, Sendable {
    public let dt: Date
    public let countRate: Float
    public let countRateErr: Double
    public let doseRate: Float
    public let doseRateErr: Double
    public let flags: Int
    public let realTimeFlags: Int

    public init(
        dt: Date,
        countRate: Float,
        countRateErr: Double,
        doseRate: Float,
        doseRateErr: Double,
        flags: Int,
        realTimeFlags: Int
    ) {
        self.dt = dt
        self.countRate = countRate
        self.countRateErr = countRateErr
        self.doseRate = doseRate
        self.doseRateErr = doseRateErr
        self.flags = flags
        self.realTimeFlags = realTimeFlags
    }
}
