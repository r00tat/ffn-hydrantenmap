import Foundation

/// Raw radiation measurement data without error calculations. Mirrors Python `RawData`.
public struct RawData: Hashable, Sendable {
    public let dt: Date
    public let countRate: Float
    public let doseRate: Float

    public init(
        dt: Date,
        countRate: Float,
        doseRate: Float
    ) {
        self.dt = dt
        self.countRate = countRate
        self.doseRate = doseRate
    }
}
