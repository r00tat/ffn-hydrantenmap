/// Alarm limits. Mirrors Python `AlarmLimits` from radiacode/types.py.
///
/// The unit fields (`countUnit`, `doseUnit`) indicate per-second vs per-minute and
/// Sievert vs Roentgen, depending on the device configuration.
public struct AlarmLimits: Hashable, Sendable {
    public let l1CountRate: Double
    public let l2CountRate: Double
    public let countUnit: String
    public let l1DoseRate: Double
    public let l2DoseRate: Double
    public let l1Dose: Double
    public let l2Dose: Double
    public let doseUnit: String

    public init(
        l1CountRate: Double,
        l2CountRate: Double,
        countUnit: String,
        l1DoseRate: Double,
        l2DoseRate: Double,
        l1Dose: Double,
        l2Dose: Double,
        doseUnit: String
    ) {
        self.l1CountRate = l1CountRate
        self.l2CountRate = l2CountRate
        self.countUnit = countUnit
        self.l1DoseRate = l1DoseRate
        self.l2DoseRate = l2DoseRate
        self.l1Dose = l1Dose
        self.l2Dose = l2Dose
        self.doseUnit = doseUnit
    }
}
