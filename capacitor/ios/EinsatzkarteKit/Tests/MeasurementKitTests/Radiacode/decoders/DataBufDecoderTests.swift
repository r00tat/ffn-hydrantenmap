import Foundation
import XCTest
@testable import MeasurementKit

final class DataBufDecoderTests: XCTestCase {
    private let baseTime = Date(timeIntervalSince1970: 1_704_067_200) // 2024-01-01T00:00:00Z

    private func plusMillis(_ ms: Double) -> Date { baseTime.addingTimeInterval(ms / 1_000) }

    /// Used by tests that exercise logger-emitting branches.
    private let noopLogger: (String) -> Void = { _ in }

    /// Build a record: 7-byte header (BBBi LE) + payload.
    private func rec(_ seq: Int, _ eid: Int, _ gid: Int, _ tsOffset: Int, _ payload: [UInt8]) -> [UInt8] {
        bytes(seq, eid, gid) + u32le(tsOffset) + payload
    }

    private func payloadFFHHHB(
        countRate: Float, doseRate: Float, countRateErr: Int, doseRateErr: Int, flags: Int, rtFlags: Int
    ) -> [UInt8] {
        let rates = f32le(countRate) + f32le(doseRate)
        return rates + u16le(countRateErr) + u16le(doseRateErr) + u16le(flags) + bytes(rtFlags)
    }

    private func payloadFF(_ countRate: Float, _ doseRate: Float) -> [UInt8] {
        f32le(countRate) + f32le(doseRate)
    }

    private func payloadIffHH(
        _ count: Int, _ countRate: Float, _ doseRate: Float, _ doseRateErr: Int, _ flags: Int
    ) -> [UInt8] {
        u32le(count) + f32le(countRate) + f32le(doseRate) + u16le(doseRateErr) + u16le(flags)
    }

    private func payloadIfHHH(
        duration: Int, dose: Float, temperatureRaw: Int, chargeRaw: Int, flags: Int
    ) -> [UInt8] {
        u32le(duration) + f32le(dose) + u16le(temperatureRaw) + u16le(chargeRaw) + u16le(flags)
    }

    private func payloadHHH(_ a: Int, _ b: Int, _ c: Int) -> [UInt8] { u16le(a) + u16le(b) + u16le(c) }

    private func payloadEvent(_ eventValue: Int, _ eventParam1: Int, _ flags: Int) -> [UInt8] {
        bytes(eventValue, eventParam1) + u16le(flags)
    }

    private func payloadFH(_ f: Float, _ h: Int) -> [UInt8] { f32le(f) + u16le(h) }

    private func payloadHI(_ h: Int, _ i: Int) -> [UInt8] { u16le(h) + u32le(i) }

    // empty / too-small buffers
    func test_empty_buffer_returns_empty_list() throws {
        let out = try DataBufDecoder.decode(BytesBuffer([UInt8]()), baseTime)
        XCTAssertEqual(0, out.count)
    }

    func test_5_byte_buffer_less_than_header_returns_empty_list() throws {
        let out = try DataBufDecoder.decode(BytesBuffer(zeros(5)), baseTime)
        XCTAssertEqual(0, out.count)
    }

    // (0,0) RealTimeData
    func test_0_0_RealTimeData_decodes_all_fields_with_tsOffset_10_to_plus_100ms() throws {
        let data = rec(
            0, 0, 0, 10,
            payloadFFHHHB(
                countRate: 42.5,
                doseRate: 0.0001,
                countRateErr: 123,
                doseRateErr: 45,
                flags: 0x1234,
                rtFlags: 0x56
            )
        )
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        let rt = try XCTUnwrap(out[0].asRealTime)
        XCTAssertEqual(plusMillis(100), rt.dt)
        XCTAssertEqual(42.5, rt.countRate)
        XCTAssertEqual(0.0001, rt.doseRate)
        XCTAssertEqual(12.3, rt.countRateErr, accuracy: 1e-9)
        XCTAssertEqual(4.5, rt.doseRateErr, accuracy: 1e-9)
        XCTAssertEqual(0x1234, rt.flags)
        XCTAssertEqual(0x56, rt.realTimeFlags)
    }

    // (0,1) RawData
    func test_0_1_RawData_decodes_count_and_dose_rate() throws {
        let data = rec(0, 0, 1, 5, payloadFF(7.25, 0.5))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        let raw = try XCTUnwrap(out[0].asRaw)
        XCTAssertEqual(plusMillis(50), raw.dt)
        XCTAssertEqual(7.25, raw.countRate)
        XCTAssertEqual(0.5, raw.doseRate)
    }

    // (0,2) DoseRateDB
    func test_0_2_DoseRateDB_decodes_count_as_Long_and_divides_doseRateErr_by_10() throws {
        let data = rec(
            0, 0, 2, 0,
            payloadIffHH(0xFFFF_FFFF, 1.5, 2.5, 50, 0xABCD) // exercises the unsigned u32
        )
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        let db = try XCTUnwrap(out[0].asDoseRate)
        XCTAssertEqual(baseTime, db.dt)
        XCTAssertEqual(0xFFFF_FFFF, db.count)
        XCTAssertEqual(1.5, db.countRate)
        XCTAssertEqual(2.5, db.doseRate)
        XCTAssertEqual(5.0, db.doseRateErr, accuracy: 1e-9)
        XCTAssertEqual(0xABCD, db.flags)
    }

    // (0,3) RareData – temperature/charge scaling
    func test_0_3_RareData_scales_temperature_and_chargeLevel_correctly() throws {
        let data = rec(
            0, 0, 3, 0,
            payloadIfHHH(
                duration: 3600,
                dose: 1.5,
                temperatureRaw: 4500,   // (4500 - 2000) / 100.0 = 25.0
                chargeRaw: 8750,        // 8750 / 100.0 = 87.5
                flags: 0x55
            )
        )
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        let r = try XCTUnwrap(out[0].asRare)
        XCTAssertEqual(3600, r.duration)
        XCTAssertEqual(1.5, r.dose)
        XCTAssertEqual(25.0, r.temperature, accuracy: 1e-9)
        XCTAssertEqual(87.5, r.chargeLevel, accuracy: 1e-9)
        XCTAssertEqual(0x55, r.flags)
    }

    // consume-only branches
    func test_0_4_UserData_consumed_without_record() throws {
        let data = rec(0, 0, 4, 0, payloadIffHH(1, 1.0, 2.0, 3, 4)) +
            rec(1, 0, 1, 0, payloadFF(9.0, 8.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        // first record consumed silently, second is parsed
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_0_5_SheduleData_consumed_without_record() throws {
        let data = rec(0, 0, 5, 0, payloadIffHH(1, 1.0, 2.0, 3, 4)) +
            rec(1, 0, 1, 0, payloadFF(9.0, 8.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_0_6_AccelData_consumed_without_record() throws {
        let data = rec(0, 0, 6, 0, payloadHHH(1, 2, 3)) +
            rec(1, 0, 1, 0, payloadFF(9.0, 8.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_0_8_RawCountRate_consumed_without_record() throws {
        let data = rec(0, 0, 8, 0, payloadFH(1.0, 2)) +
            rec(1, 0, 1, 0, payloadFF(9.0, 8.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_0_9_RawDoseRate_consumed_without_record() throws {
        let data = rec(0, 0, 9, 0, payloadFH(1.0, 2)) +
            rec(1, 0, 1, 0, payloadFF(9.0, 8.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    // (0,7) Event
    func test_0_7_Event_with_USER_EVENT_5() throws {
        let data = rec(0, 0, 7, 0, payloadEvent(5, 7, 0xFFFF))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        let e = try XCTUnwrap(out[0].asEvt)
        XCTAssertEqual(EventId.USER_EVENT, e.event)
        XCTAssertEqual(7, e.eventParam1)
        XCTAssertEqual(0xFFFF, e.flags)
    }

    func test_0_7_Event_parametrized_over_all_EventIds() throws {
        for (idx, ev) in EventId.allCases.enumerated() {
            let data = rec(0, 0, 7, 0, payloadEvent(ev.value, idx, 0))
            let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
            XCTAssertEqual(1, out.count, "expected exactly one record for \(ev)")
            let e = try XCTUnwrap(out[0].asEvt)
            XCTAssertEqual(ev, e.event)
            XCTAssertEqual(idx, e.eventParam1)
        }
    }

    // (1,1)/(1,2)/(1,3) skip branches
    func test_1_1_skips_samplesNum_times_8_bytes_after_header() throws {
        let payload = payloadHI(2, 100) + zeros(2 * 8)
        let data = rec(0, 1, 1, 0, payload) +
            rec(1, 0, 1, 0, payloadFF(1.0, 2.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_1_2_skips_samplesNum_times_16_bytes_after_header() throws {
        let payload = payloadHI(3, 200) + zeros(3 * 16)
        let data = rec(0, 1, 2, 0, payload) +
            rec(1, 0, 1, 0, payloadFF(1.0, 2.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    func test_1_3_skips_samplesNum_times_14_bytes_after_header() throws {
        let payload = payloadHI(1, 300) + zeros(1 * 14)
        let data = rec(0, 1, 3, 0, payload) +
            rec(1, 0, 1, 0, payloadFF(1.0, 2.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(1, out.count)
        XCTAssertNotNil(out[0].asRaw)
    }

    // three sequential records 0,1,2
    func test_three_sequential_records_seq_0_1_2_all_returned() throws {
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(1, 0, 1, 0, payloadFF(3.0, 4.0)) +
            rec(2, 0, 1, 0, payloadFF(5.0, 6.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(3, out.count)
        let a = try XCTUnwrap(out[0].asRaw)
        let b = try XCTUnwrap(out[1].asRaw)
        let c = try XCTUnwrap(out[2].asRaw)
        XCTAssertEqual(1.0, a.countRate)
        XCTAssertEqual(3.0, b.countRate)
        XCTAssertEqual(5.0, c.countRate)
    }

    // sequence wraparound 254→255→0
    func test_sequence_wraparound_254_to_255_to_0_keeps_all_records() throws {
        let data = rec(254, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(255, 0, 1, 0, payloadFF(3.0, 4.0)) +
            rec(0,   0, 1, 0, payloadFF(5.0, 6.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        XCTAssertEqual(3, out.count)
    }

    // sequence jump
    func test_seq_jump_with_ignoreErrors_true_returns_previous_records_and_breaks() throws {
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(2, 0, 1, 0, payloadFF(3.0, 4.0))   // jump 0→2 (expected 1)
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: true)
        XCTAssertEqual(1, out.count)
        try XCTAssertEqual(1.0, XCTUnwrap(out[0].asRaw).countRate)
    }

    func test_seq_jump_with_ignoreErrors_false_returns_previous_records_and_does_not_throw() throws {
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(2, 0, 1, 0, payloadFF(3.0, 4.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: false, logger: noopLogger)
        XCTAssertEqual(1, out.count)
    }

    // unknown (eid,gid)
    func test_unknown_2_0_with_ignoreErrors_true_preserves_prior_records_and_breaks() throws {
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(1, 2, 0, 0, [UInt8]())
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: true)
        XCTAssertEqual(1, out.count)
    }

    func test_unknown_2_0_with_ignoreErrors_false_preserves_prior_records_and_breaks_no_throw() throws {
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(1, 2, 0, 0, [UInt8]())
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: false, logger: noopLogger)
        XCTAssertEqual(1, out.count)
    }

    // truncated payload
    func test_truncated_0_0_record_with_ignoreErrors_true_breaks_cleanly_with_no_record() throws {
        // header for (0,0) requires 15 bytes; provide 5
        let truncated = rec(0, 0, 0, 0, zeros(5))
        let out = try DataBufDecoder.decode(BytesBuffer(truncated), baseTime, ignoreErrors: true, logger: noopLogger)
        XCTAssertEqual(0, out.count)
    }

    func test_truncated_0_0_record_with_ignoreErrors_false_throws_IllegalStateException() throws {
        let truncated = rec(0, 0, 0, 0, zeros(5))
        assertThrows("IllegalState") {
            _ = try DataBufDecoder.decode(BytesBuffer(truncated), baseTime, ignoreErrors: false)
        }
    }

    // invalid EventId
    func test_0_7_Event_with_invalid_EventId_99_ignoreErrors_true_breaks_no_record() throws {
        let data = rec(0, 0, 7, 0, payloadEvent(99, 0, 0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: true, logger: noopLogger)
        XCTAssertEqual(0, out.count)
    }

    func test_0_7_Event_with_invalid_EventId_99_ignoreErrors_false_throws() throws {
        let data = rec(0, 0, 7, 0, payloadEvent(99, 0, 0))
        assertThrows("IllegalArgument") {
            _ = try DataBufDecoder.decode(BytesBuffer(data), baseTime, ignoreErrors: false)
        }
    }

    // tsOffset scaling
    func test_tsOffset_100_yields_baseTime_plus_1000ms() throws {
        let data = rec(0, 0, 1, 100, payloadFF(0.0, 0.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        try XCTAssertEqual(plusMillis(1000), XCTUnwrap(out[0].asRaw).dt)
    }

    func test_tsOffset_minus_50_yields_baseTime_500ms_signed() throws {
        let data = rec(0, 0, 1, -50, payloadFF(0.0, 0.0))
        let out = try DataBufDecoder.decode(BytesBuffer(data), baseTime)
        try XCTAssertEqual(plusMillis(-500), XCTUnwrap(out[0].asRaw).dt)
    }

    // logger isolation – capturing logger sees "seq jump"
    func test_capturing_logger_receives_seq_jump_message() throws {
        var captured: [String] = []
        let data = rec(0, 0, 1, 0, payloadFF(1.0, 2.0)) +
            rec(2, 0, 1, 0, payloadFF(3.0, 4.0))

        _ = try DataBufDecoder.decode(
            BytesBuffer(data),
            baseTime,
            ignoreErrors: false,
            logger: { captured.append($0) }
        )

        XCTAssertTrue(captured.contains { $0.contains("seq jump") }, "expected a 'seq jump' message in captured logs, got: \(captured)")
    }
}

private extension DataBufRecord {
    var asRealTime: RealTimeData? { if case .RealTime(let data) = self { return data } else { return nil } }
    var asRaw: RawData? { if case .Raw(let data) = self { return data } else { return nil } }
    var asDoseRate: DoseRateDB? { if case .DoseRate(let data) = self { return data } else { return nil } }
    var asRare: RareData? { if case .Rare(let data) = self { return data } else { return nil } }
    var asEvt: Event? { if case .Evt(let data) = self { return data } else { return nil } }
}
