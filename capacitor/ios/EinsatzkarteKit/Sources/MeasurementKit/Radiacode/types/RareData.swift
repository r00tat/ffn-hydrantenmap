import Foundation

/// Periodic device status and accumulated dose data. Mirrors Python `RareData`.
///
/// `duration` is a u32 in seconds; `temperature` (°C) and `chargeLevel` (percent)
/// are already scaled by the decoder.
public struct RareData: Hashable, Sendable {
    public let dt: Date
    public let duration: Int64
    public let dose: Float
    public let temperature: Double
    public let chargeLevel: Double
    public let flags: Int

    public init(
        dt: Date,
        duration: Int64,
        dose: Float,
        temperature: Double,
        chargeLevel: Double,
        flags: Int
    ) {
        self.dt = dt
        self.duration = duration
        self.dose = dose
        self.temperature = temperature
        self.chargeLevel = chargeLevel
        self.flags = flags
    }
}
