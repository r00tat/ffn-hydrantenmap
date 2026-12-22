import Foundation
import os

/// Port of `radiacode-python/src/radiacode/decoders/databuf.py` (`decode_VS_DATA_BUF`).
///
/// Decodes a sequence of records with a fixed header (`<BBBi>`: seq, eid, gid,
/// ts_offset). `ts_offset` is a signed count of 10 ms ticks relative to the
/// base time, so a negative offset yields a timestamp in the past.
///
/// Deliberate deviation from Python, which only catches errors in the `(0,4)`
/// branch: under-reads and unknown event ids in any branch end the loop cleanly
/// with the records collected so far when `ignoreErrors` is true, and are
/// thrown when it is false.
///
/// Sequence jumps and unknown `(eid, gid)` combinations never throw, they always
/// end the loop.
public enum DataBufDecoder {
    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "DataBufDecoder")

    // Sample sizes of the (eid=1, gid=1..3) record families. The formats are
    // unknown (Python source: "# ???"); the sizes are observed and only used to
    // advance the cursor.
    private static let EID1_GID1_BYTES_PER_SAMPLE = 8
    private static let EID1_GID2_BYTES_PER_SAMPLE = 16
    private static let EID1_GID3_BYTES_PER_SAMPLE = 14

    /// Decode `DATA_BUF` records from `buffer`.
    ///
    /// - Parameters:
    ///   - buffer: source positioned at the first record header.
    ///   - baseTime: reference timestamp for the `ts_offset` ticks.
    ///   - ignoreErrors: when true, errors end the loop and the records collected
    ///     so far are returned; when false, under-read and invalid event ids throw.
    ///   - logger: receives a line for each non-fatal anomaly; defaults to the
    ///     system log.
    public static func decode(
        _ buffer: BytesBuffer,
        _ baseTime: Date,
        ignoreErrors: Bool = true,
        logger: ((String) -> Void)? = nil
    ) throws -> [DataBufRecord] {
        let logger = logger ?? { msg in log.warning("\(msg, privacy: .public)") }
        var out: [DataBufRecord] = []
        var nextSeq: Int?

        while buffer.size() >= 7 {
            let seq = try buffer.u8()
            let eid = try buffer.u8()
            let gid = try buffer.u8()
            let tsOffset = try buffer.i32Le()
            let dt = baseTime.addingTimeInterval(Double(tsOffset) / 100)

            if let expected = nextSeq, expected != seq {
                if !ignoreErrors {
                    logger(
                        "seq jump while processing eid=\(eid) gid=\(gid), "
                            + "expect:\(expected) got:\(seq) remaining=\(buffer.size())"
                    )
                }
                return out
            }
            nextSeq = (seq + 1) & 0xFF

            do {
                switch (eid, gid) {
                case (0, 0):
                    // GRP_RealTimeData: <ffHHHB>
                    let countRate = try buffer.f32Le()
                    let doseRate = try buffer.f32Le()
                    let countRateErr = try buffer.u16Le()
                    let doseRateErr = try buffer.u16Le()
                    let flags = try buffer.u16Le()
                    let rtFlags = try buffer.u8()
                    out.append(.RealTime(RealTimeData(
                        dt: dt,
                        countRate: countRate,
                        countRateErr: Double(countRateErr) / 10,
                        doseRate: doseRate,
                        doseRateErr: Double(doseRateErr) / 10,
                        flags: flags,
                        realTimeFlags: rtFlags
                    )))
                case (0, 1):
                    // GRP_RawData: <ff>
                    let countRate = try buffer.f32Le()
                    let doseRate = try buffer.f32Le()
                    out.append(.Raw(RawData(dt: dt, countRate: countRate, doseRate: doseRate)))
                case (0, 2):
                    // GRP_DoseRateDB: <IffHH>
                    let count = try buffer.u32Le()
                    let countRate = try buffer.f32Le()
                    let doseRate = try buffer.f32Le()
                    let doseRateErr = try buffer.u16Le()
                    let flags = try buffer.u16Le()
                    out.append(.DoseRate(DoseRateDB(
                        dt: dt,
                        count: count,
                        countRate: countRate,
                        doseRate: doseRate,
                        doseRateErr: Double(doseRateErr) / 10,
                        flags: flags
                    )))
                case (0, 3):
                    // GRP_RareData: <IfHHH>
                    let duration = try buffer.u32Le()
                    let dose = try buffer.f32Le()
                    let temperatureRaw = try buffer.u16Le()
                    let chargeRaw = try buffer.u16Le()
                    let flags = try buffer.u16Le()
                    out.append(.Rare(RareData(
                        dt: dt,
                        duration: duration,
                        dose: dose,
                        temperature: Double(temperatureRaw - 2000) / 100,
                        chargeLevel: Double(chargeRaw) / 100,
                        flags: flags
                    )))
                case (0, 4), (0, 5):
                    // GRP_UserData, GRP_SheduleData: <IffHH>; no record.
                    try buffer.skip(16)
                case (0, 6):
                    // GRP_AccelData: <HHH>; no record.
                    try buffer.skip(6)
                case (0, 7):
                    // GRP_Event: <BBH>
                    let eventValue = try buffer.u8()
                    let eventParam1 = try buffer.u8()
                    let flags = try buffer.u16Le()
                    out.append(.Evt(Event(
                        dt: dt,
                        event: try EventId.fromValue(eventValue),
                        eventParam1: eventParam1,
                        flags: flags
                    )))
                case (0, 8), (0, 9):
                    // GRP_RawCountRate, GRP_RawDoseRate: <fH>; no record.
                    try buffer.skip(6)
                case (1, 1):
                    try skipSamples(buffer, EID1_GID1_BYTES_PER_SAMPLE)
                case (1, 2):
                    try skipSamples(buffer, EID1_GID2_BYTES_PER_SAMPLE)
                case (1, 3):
                    try skipSamples(buffer, EID1_GID3_BYTES_PER_SAMPLE)
                default:
                    if !ignoreErrors { logger("Unknown eid:\(eid) gid:\(gid)") }
                    return out
                }
            } catch let e as WireFormatError where ignoreErrors {
                switch e {
                case .IllegalState(let message):
                    logger("under-read while decoding eid=\(eid) gid=\(gid): \(message)")
                case .IllegalArgument(let message):
                    logger("invalid value while decoding eid=\(eid) gid=\(gid): \(message)")
                }
                return out
            }
        }

        return out
    }

    /// `<HI>` (number of samples, sample time in ms) followed by the samples; no record.
    private static func skipSamples(_ buffer: BytesBuffer, _ bytesPerSample: Int) throws {
        let samplesNum = try buffer.u16Le()
        _ = try buffer.u32Le()
        try buffer.skip(samplesNum * bytesPerSample)
    }
}
