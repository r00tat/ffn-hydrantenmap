import Capacitor
import MeasurementKit

extension CAPPluginCall {
    /// Sampling rate as sent by `serializeSampleRateToBridge` in the web app.
    /// - Parameter withDose: false where a dose rate means nothing.
    func sampleRate(kind: String, withDose: Bool = true) throws -> SampleRate {
        guard kind == "custom" else { return try SampleRate.fromString(kind) }
        return .custom(
            maxIntervalSec: getDouble("customIntervalSec"),
            minDistanceMeters: getDouble("customDistanceM"),
            minDoseRateDeltaUSvH: withDose ? getDouble("customDoseRateDeltaUSvH") : nil
        )
    }
}
