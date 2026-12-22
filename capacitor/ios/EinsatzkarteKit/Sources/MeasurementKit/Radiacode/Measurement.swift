/// One reading as it goes to the web app, filled by ``MeasurementMapper`` from
/// the records of ``RadiaCode/dataBuf(timeoutMs:)``.
///
/// Units:
///  - `dosisleistungUSvH`: µSv/h (`realtime.doseRate * 10_000`)
///  - `cps`: counts per second
///  - `doseUSv`: µSv (`rare.dose * 1_000`, dose is mSv)
///  - `temperatureC`: °C
///  - `chargePct`: battery level 0...100
///  - `dosisleistungErrPct`, `cpsErrPct`: measurement uncertainty in percent
///  - `timestampMs`: Unix time in milliseconds at the moment of mapping
///
/// Files that also import Foundation must write `MeasurementKit.Measurement`,
/// because Foundation has a generic type of the same name.
public struct Measurement: Hashable, Sendable {
    public let timestampMs: Int64
    public let dosisleistungUSvH: Double
    public let cps: Double
    public let doseUSv: Double?
    public let durationSec: Int?
    public let temperatureC: Double?
    public let chargePct: Double?
    public let dosisleistungErrPct: Double?
    public let cpsErrPct: Double?

    public init(
        timestampMs: Int64,
        dosisleistungUSvH: Double,
        cps: Double,
        doseUSv: Double?,
        durationSec: Int?,
        temperatureC: Double?,
        chargePct: Double?,
        dosisleistungErrPct: Double?,
        cpsErrPct: Double?
    ) {
        self.timestampMs = timestampMs
        self.dosisleistungUSvH = dosisleistungUSvH
        self.cps = cps
        self.doseUSv = doseUSv
        self.durationSec = durationSec
        self.temperatureC = temperatureC
        self.chargePct = chargePct
        self.dosisleistungErrPct = dosisleistungErrPct
        self.cpsErrPct = cpsErrPct
    }
}
