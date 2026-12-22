/// Radiation energy spectrum measurement data. Mirrors Python `Spectrum`.
///
/// `a0`, `a1`, `a2` are the energy-calibration coefficients.
public struct Spectrum: Hashable, Sendable {
    public let duration: Duration
    public let a0: Float
    public let a1: Float
    public let a2: Float
    public let counts: [Int]

    public init(
        duration: Duration,
        a0: Float,
        a1: Float,
        a2: Float,
        counts: [Int]
    ) {
        self.duration = duration
        self.a0 = a0
        self.a1 = a1
        self.a2 = a2
        self.counts = counts
    }
}
