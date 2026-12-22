import Foundation

/// Maps a polling result from ``RadiaCode/dataBuf(timeoutMs:)`` to a ``Measurement``.
///
///  - Picks the **latest** RealTime record of the batch; without one, the poll
///    tick produces no measurement at all.
///  - Optionally augments it with the **latest** Rare record (battery/dose/temperature).
///
/// `countRateErr`/`doseRateErr` already arrive as percentages from ``DataBufDecoder``.
public enum MeasurementMapper {
    private static let DOSE_RATE_TO_USVH = 10_000.0
    private static let DOSE_RAW_TO_USV = 1_000.0

    public static func map(_ records: [DataBufRecord]) -> Measurement? {
        var realtime: RealTimeData?
        var rare: RareData?
        for record in records {
            switch record {
            case .RealTime(let data): realtime = data
            case .Rare(let data): rare = data
            default: break
            }
        }
        guard let realtime else { return nil }

        return Measurement(
            timestampMs: Int64(Date().timeIntervalSince1970 * 1_000),
            dosisleistungUSvH: Double(realtime.doseRate) * DOSE_RATE_TO_USVH,
            cps: Double(realtime.countRate),
            doseUSv: rare.map { Double($0.dose) * DOSE_RAW_TO_USV },
            durationSec: rare.map { toInt32($0.duration) },
            temperatureC: rare?.temperature,
            chargePct: rare?.chargeLevel,
            dosisleistungErrPct: realtime.doseRateErr,
            cpsErrPct: realtime.countRateErr
        )
    }
}
