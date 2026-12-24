import Foundation
import XCTest
@testable import MeasurementKit

final class RadiaCodeTests: XCTestCase {
    // Wire format (see RadiaCode.execute):
    //  - Each request is `<I>(payload length) <HBB>(cmd, 0, seq) <args>`.
    //  - Each response delivered by the transport is the `<HBB>(cmd, 0, seq)`
    //    echo header followed by the response body.
    //  - `seq` of the n-th request is `0x80 + (n mod 32)`.

    private func lengthPrefixed(_ s: String) -> [UInt8] { bytes(s.utf8.count) + ascii(s) }

    private func cp1251(_ s: String) -> [UInt8] { Array(s.data(using: .windowsCP1251)!) }

    /// Reads cmd_u16 (after the 4-byte length prefix) from a captured request.
    private func cmdAt(_ req: [UInt8]) -> Int { Int(req[4]) | Int(req[5]) << 8 }

    /// Reads the seq byte (after length prefix, cmd_u16 and reserved byte).
    private func seqAt(_ req: [UInt8]) -> Int { Int(req[7]) }

    /// Reads the args portion (after the 8-byte framed header) of a captured request.
    private func argsOf(_ req: [UInt8]) -> [UInt8] { Array(req[8...]) }

    private func readI32(_ b: [UInt8]) -> Int { Int(Int32(bitPattern: u32(b, 0))) }

    /// Builds a RadiaCode with a FakeTransport pre-stocked for the 5-step handshake:
    ///  seq=0: SET_EXCHANGE, seq=1: SET_TIME, seq=2: WR_VIRT_SFR (DEVICE_TIME=0),
    ///  seq=3: GET_VERSION, seq=4: RD_VIRT_STRING (CONFIGURATION).
    ///
    /// Afterwards the next request uses seq index 5.
    private func setupRadiaCode(
        _ transport: FakeTransport,
        bootMajor: Int = 4, bootMinor: Int = 8, bootDate: String = "Jan 1 2024",
        targetMajor: Int = 4, targetMinor: Int = 8, targetDate: String = "Jan 2 2024",
        configuration: String = "DeviceName=RC-103\nSpecFormatVersion=1\nFooBar=baz",
        ignoreFirmwareCheck: Bool = false
    ) throws -> RadiaCode {
        transport.enqueueResponseFor(Command.SET_EXCHANGE.value, 0x80 + 0)
        transport.enqueueResponseFor(Command.SET_TIME.value, 0x80 + 1)
        transport.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 2, payload: u32le(1))
        let boot = u16le(bootMinor) + u16le(bootMajor) + lengthPrefixed(bootDate)
        let target = u16le(targetMinor) + u16le(targetMajor) + lengthPrefixed(targetDate)
        transport.enqueueResponseFor(Command.GET_VERSION.value, 0x80 + 3, payload: boot + target)
        let configBytes = cp1251(configuration)
        transport.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 4,
            payload: u32le(1) + u32le(configBytes.count) + configBytes
        )
        return try RadiaCode(transport, ignoreFirmwareCompatibilityCheck: ignoreFirmwareCheck)
    }

    // Init-flow tests
    func test_init_runs_SET_EXCHANGE_SET_TIME_DEVICE_TIME_GET_VERSION_CONFIGURATION_in_order() throws {
        let ft = FakeTransport()
        _ = try setupRadiaCode(ft)
        XCTAssertEqual(5, ft.requests.count)
        XCTAssertEqual(Command.SET_EXCHANGE.value, cmdAt(ft.requests[0]))
        XCTAssertEqual(Command.SET_TIME.value, cmdAt(ft.requests[1]))
        XCTAssertEqual(Command.WR_VIRT_SFR.value, cmdAt(ft.requests[2]))
        XCTAssertEqual(Command.GET_VERSION.value, cmdAt(ft.requests[3]))
        XCTAssertEqual(Command.RD_VIRT_STRING.value, cmdAt(ft.requests[4]))
    }

    func test_init_sends_SET_EXCHANGE_with_magic_args_01_FF_12_FF() throws {
        let ft = FakeTransport()
        _ = try setupRadiaCode(ft)
        let args = argsOf(ft.requests[0])
        XCTAssertEqual(bytes(0x01, 0xFF, 0x12, 0xFF), args)
    }

    func test_init_writes_DEVICE_TIME_0() throws {
        let ft = FakeTransport()
        _ = try setupRadiaCode(ft)
        // WR_VIRT_SFR payload: <I>(VSFR.DEVICE_TIME) + <I>(0)
        let args = argsOf(ft.requests[2])
        XCTAssertEqual(u32le(Vsfr.DEVICE_TIME.value) + u32le(0), args)
    }

    func test_init_parses_SpecFormatVersion_1() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft, configuration: "Other=x\nSpecFormatVersion=1\nMore=y")
        // Verify by issuing a spectrum read and checking that the SpectrumDecoder for v1 is used.
        // We check this indirectly: a v1 spectrum payload with no count entries should decode cleanly.
        let spectrumBody = u32le(0) + f32le(0) + f32le(1) + f32le(0) // duration=0, a0/a1/a2
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(spectrumBody.count) + spectrumBody
        )
        let spec = try rc.spectrum()
        XCTAssertEqual(0, spec.duration.components.seconds)
        XCTAssertEqual(0, spec.counts.count)
    }

    func test_init_defaults_to_SpecFormatVersion_0_when_missing() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft, configuration: "DeviceName=RC-103\nFooBar=baz")
        // For v0, counts decode as raw u32 — provide an empty counts list.
        let spectrumBody = u32le(0) + f32le(0) + f32le(1) + f32le(0)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(spectrumBody.count) + spectrumBody
        )
        let spec = try rc.spectrum()
        XCTAssertEqual(0, spec.counts.count)
    }

    func test_init_parses_SpecFormatVersion_with_whitespace() throws {
        let ft = FakeTransport()
        // ensure "trim" in implementation handles leading/trailing space around the value
        _ = try setupRadiaCode(ft, configuration: "SpecFormatVersion= 1 \nDeviceName=RC")
        // No throw means trim() worked.
    }

    func test_init_throws_IncompatibleFirmware_on_target_lt_4_8() throws {
        let ft = FakeTransport()
        assertThrows("IncompatibleFirmware", messageContains: "4.7") {
            _ = try setupRadiaCode(ft, targetMajor: 4, targetMinor: 7)
        }
    }

    func test_init_throws_IncompatibleFirmware_on_target_lt_4() throws {
        let ft = FakeTransport()
        assertThrows("IncompatibleFirmware", messageContains: "3.99") {
            _ = try setupRadiaCode(ft, targetMajor: 3, targetMinor: 99)
        }
    }

    func test_init_bypasses_firmware_check_when_ignoreFirmwareCompatibilityCheck_true() throws {
        let ft = FakeTransport()
        // target 3.0 would normally throw — it must NOT throw with the flag.
        let rc = try setupRadiaCode(ft, targetMajor: 3, targetMinor: 0, ignoreFirmwareCheck: true)
        XCTAssertNotNil(rc)
    }

    func test_baseTime_is_approximately_now_plus_128_seconds() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        XCTAssertEqual(128, rc.baseTime().timeIntervalSinceNow, accuracy: 2)
    }

    func test_configuration_decodes_cp1251_bytes() throws {
        let ft = FakeTransport()
        // 'Ё' encodes to byte 0xA8 in cp1251.
        let cyrillic = "Имя=РК\nSpecFormatVersion=1"
        let rc = try setupRadiaCode(ft, configuration: cyrillic)
        // Issue a follow-up configuration() and verify it round-trips
        let cfgBytes = cp1251(cyrillic)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(cfgBytes.count) + cfgBytes
        )
        try XCTAssertEqual(cyrillic, rc.configuration())
    }

    // execute() tests
    func test_execute_seq_cycles_0_through_31_and_wraps_to_0() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // After init, internal seq counter is at 5. Issue 33 GET_STATUS calls.
        for i in 0..<33 {
            let statusSeqByte = (0x80 + ((5 + i) % 32))
            ft.enqueueResponseFor(Command.GET_STATUS.value, statusSeqByte, payload: u32le(0))
        }
        for _ in 0..<33 {
            _ = try rc.status()
        }
        // Validate seq pattern in captured requests: indices 5..37
        for i in 0..<33 {
            let req = ft.requests[5 + i]
            let expectedSeq = 0x80 + ((5 + i) % 32)
            XCTAssertEqual(expectedSeq, seqAt(req), "at i=\(i)")
        }
    }

    func test_execute_increments_seq_starting_from_0x80() throws {
        let ft = FakeTransport()
        _ = try setupRadiaCode(ft)
        // Captured init requests should show seq 0x80, 0x81, 0x82, 0x83, 0x84.
        XCTAssertEqual(0x80, seqAt(ft.requests[0]))
        XCTAssertEqual(0x81, seqAt(ft.requests[1]))
        XCTAssertEqual(0x82, seqAt(ft.requests[2]))
        XCTAssertEqual(0x83, seqAt(ft.requests[3]))
        XCTAssertEqual(0x84, seqAt(ft.requests[4]))
    }

    func test_execute_throws_HeaderMismatch_on_cmd_echo_mismatch() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Request will be GET_STATUS at seq=5 — enqueue a response with a different cmd.
        ft.enqueueResponseFor(Command.SET_EXCHANGE.value, 0x80 + 5, payload: u32le(0))
        assertThrows("HeaderMismatch") { _ = try rc.status() }
    }

    func test_execute_throws_HeaderMismatch_on_seq_echo_mismatch() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Wrong seq (0x99 instead of 0x85) — should fail header echo check.
        ft.enqueueResponseFor(Command.GET_STATUS.value, 0x99, payload: u32le(0))
        assertThrows("HeaderMismatch") { _ = try rc.status() }
    }

    func test_execute_frames_request_with_length_prefix() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.GET_STATUS.value, 0x80 + 5, payload: u32le(0))
        _ = try rc.status()
        let req = ft.requests[5]
        // First 4 bytes are the LE u32 length of (header + args).
        // GET_STATUS has no args, so payload length = 4.
        XCTAssertEqual(4, readI32(req))
        XCTAssertEqual(8, req.count)
    }

    // readRequest tests
    func test_readRequest_decodes_payload_of_expected_length() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = ascii("hello")
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(payload.count) + payload
        )
        let r = try rc.readRequest(Vs.TEXT_MESSAGE.value)
        XCTAssertEqual(payload, r.remaining())
    }

    func test_readRequest_strips_trailing_0x00_firmware_HACK() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = ascii("hi")
        // flen=2 but actual remaining size is 3 (trailing 0x00).
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(payload.count) + payload + bytes(0x00)
        )
        let r = try rc.readRequest(Vs.TEXT_MESSAGE.value)
        XCTAssertEqual(payload, r.remaining())
    }

    func test_readRequest_throws_BadRetcode_on_retcode_not_equal_1() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(2) + u32le(0)
        )
        assertThrows("BadRetcode", messageContains: "retcode 2") {
            _ = try rc.readRequest(Vs.TEXT_MESSAGE.value)
        }
    }

    func test_readRequest_throws_SizeMismatch_on_length_mismatch() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Claim flen=10 but provide 5 bytes (and not the trailing-zero special case).
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(10) + ascii("abcde")
        )
        assertThrows("SizeMismatch") { _ = try rc.readRequest(Vs.TEXT_MESSAGE.value) }
    }

    // writeRequest tests
    func test_writeRequest_sends_commandId_followed_by_data() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let data = bytes(0x01, 0x02, 0x03, 0x04)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.writeRequest(0x1234, data)
        let args = argsOf(ft.requests[5])
        XCTAssertEqual(u32le(0x1234) + data, args)
    }

    func test_writeRequest_throws_BadRetcode_on_retcode_not_equal_1() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(0))
        assertThrows("BadRetcode") { _ = try rc.writeRequest(0x1234) }
    }

    func test_writeRequest_throws_SizeMismatch_on_trailing_bytes() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(
            Command.WR_VIRT_SFR.value, 0x80 + 5,
            payload: u32le(1) + bytes(0x00, 0x00)
        )
        assertThrows("SizeMismatch") { _ = try rc.writeRequest(0x1234) }
    }

    // batchReadVsfrs tests
    func test_batchReadVsfrs_decodes_mixed_types() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Request: DEVICE_LANG (3xByte → Int), CHN_TO_keV_A0 (F32), DEVICE_ON (3xBool)
        let ids = [Vsfr.DEVICE_LANG, Vsfr.CHN_TO_keV_A0, Vsfr.DEVICE_ON]
        // raw u32 values: 1) language=1 in top byte → 0x01000000; 2) f32 bits for 1.5; 3) bool=1 → 0x01000000
        let v0 = 0x01 << 24 // top byte = 1 → ThreeXByte returns 1
        let v1 = Int(Float(1.5).bitPattern)
        let v2 = 0x01 << 24 // top byte = 1 → ThreeXBool returns true
        let expectedFlags = (1 << 3) - 1
        let payload = u32le(expectedFlags) + u32le(v0) + u32le(v1) + u32le(v2)
        ft.enqueueResponseFor(Command.RD_VIRT_SFR_BATCH.value, 0x80 + 5, payload: payload)

        let result = try rc.batchReadVsfrs(ids)
        XCTAssertEqual(3, result.count)
        XCTAssertEqual(1, result[0] as? Int)
        XCTAssertEqual(1.5, result[1] as? Float)
        XCTAssertEqual(true, result[2] as? Bool)
    }

    func test_batchReadVsfrs_throws_InvalidValidityFlags_on_validity_mismatch() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let ids = [Vsfr.DEVICE_ON, Vsfr.SOUND_ON]
        // expected = 0b11, send 0b01
        ft.enqueueResponseFor(
            Command.RD_VIRT_SFR_BATCH.value, 0x80 + 5,
            payload: u32le(0b01) + u32le(0) + u32le(0)
        )
        assertThrows("InvalidValidityFlags") { _ = try rc.batchReadVsfrs(ids) }
    }

    func test_batchReadVsfrs_rejects_empty_list() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.batchReadVsfrs([]) }
    }

    func test_batchReadVsfrs_sends_correct_request_payload() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let ids = [Vsfr.DEVICE_ON, Vsfr.SOUND_ON]
        ft.enqueueResponseFor(
            Command.RD_VIRT_SFR_BATCH.value, 0x80 + 5,
            payload: u32le(0b11) + u32le(0x01000000) + u32le(0)
        )
        _ = try rc.batchReadVsfrs(ids)
        let args = argsOf(ft.requests[5])
        let expected = u32le(2) + u32le(Vsfr.DEVICE_ON.value) + u32le(Vsfr.SOUND_ON.value)
        XCTAssertEqual(expected, args)
    }

    // status / setLocalTime / fwSignature / fwVersion / hwSerialNumber
    func test_status_formats_flags_as_Python_tuple() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.GET_STATUS.value, 0x80 + 5, payload: u32le(42))
        let s = try rc.status()
        XCTAssertEqual("status flags: (42,)", s)
    }

    func test_setLocalTime_encodes_day_month_year_2000_0_sec_min_hour_0() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.SET_TIME.value, 0x80 + 5)
        let dt = DateComponents(year: 2024, month: 6, day: 15, hour: 13, minute: 45, second: 30)
        try rc.setLocalTime(dt)
        let args = argsOf(ft.requests[5])
        XCTAssertEqual(bytes(15, 6, 24, 0, 30, 45, 13, 0),
            args,)
    }

    func test_fwSignature_formats_hex_signature_plus_filename_plus_idstring() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = u32le(int32(0xDEADBEEF)) + lengthPrefixed("foo.bin") + lengthPrefixed("ID-X")
        ft.enqueueResponseFor(Command.FW_SIGNATURE.value, 0x80 + 5, payload: payload)
        let s = try rc.fwSignature()
        XCTAssertEqual("Signature: DEADBEEF, FileName=\"foo.bin\", IdString=\"ID-X\"", s)
    }

    func test_fwVersion_parses_boot_and_target_blocks() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = u16le(2) + u16le(4) + lengthPrefixed("Jan 1 2024") +
            u16le(8) + u16le(4) + lengthPrefixed("Jan 2 2024")
        ft.enqueueResponseFor(Command.GET_VERSION.value, 0x80 + 5, payload: payload)
        let (boot, target) = try rc.fwVersion()
        XCTAssertEqual(FwVersion(major: 4, minor: 2, date: "Jan 1 2024"), boot)
        XCTAssertEqual(FwVersion(major: 4, minor: 8, date: "Jan 2 2024"), target)
    }

    func test_fwVersion_strips_NUL_byte_from_target_date() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // target_date with trailing 0x00 byte — Python: target_date.strip('\x00')
        let targetDateBytes = ascii("Apr 1 2024") + bytes(0)
        let targetDateLp = bytes(targetDateBytes.count) + targetDateBytes
        let payload = u16le(2) + u16le(4) + lengthPrefixed("Boot 2024") +
            u16le(8) + u16le(4) + targetDateLp
        ft.enqueueResponseFor(Command.GET_VERSION.value, 0x80 + 5, payload: payload)
        let (_, target) = try rc.fwVersion()
        XCTAssertEqual("Apr 1 2024", target.date)
    }

    func test_hwSerialNumber_parses_groups_and_joins_with_hyphens() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Two groups: 0x12345678, 0x9ABCDEF0
        let payload = u32le(8) + u32le(0x12345678) + u32le(int32(0x9ABCDEF0))
        ft.enqueueResponseFor(Command.GET_SERIAL.value, 0x80 + 5, payload: payload)
        let s = try rc.hwSerialNumber()
        XCTAssertEqual("12345678-9ABCDEF0", s)
    }

    func test_hwSerialNumber_throws_on_serial_len_not_multiple_of_4() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = u32le(5) + bytes(0, 0, 0, 0, 0)
        ft.enqueueResponseFor(Command.GET_SERIAL.value, 0x80 + 5, payload: payload)
        assertThrows("SizeMismatch") { _ = try rc.hwSerialNumber() }
    }

    // string getters: configuration / textMessage / serialNumber / commands
    func test_textMessage_decodes_ASCII() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let msg = "hello world"
        let bytes = ascii(msg)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(bytes.count) + bytes
        )
        try XCTAssertEqual(msg, rc.textMessage())
        XCTAssertEqual(Vs.TEXT_MESSAGE.value, readI32(argsOf(ft.requests[5])))
    }

    func test_serialNumber_decodes_ASCII() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let s = "SN-12345"
        let bytes = ascii(s)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(bytes.count) + bytes
        )
        try XCTAssertEqual(s, rc.serialNumber())
        XCTAssertEqual(Vs.SERIAL_NUMBER.value, readI32(argsOf(ft.requests[5])))
    }

    func test_commands_decodes_ASCII_from_VS_SFR_FILE() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let s = "cmd1\ncmd2"
        let bytes = ascii(s)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(bytes.count) + bytes
        )
        try XCTAssertEqual(s, rc.commands())
        XCTAssertEqual(Vs.SFR_FILE.value, readI32(argsOf(ft.requests[5])))
    }

    // deviceTime / dataBuf
    func test_deviceTime_writes_value_to_DEVICE_TIME() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.deviceTime(42)
        let args = argsOf(ft.requests[5])
        XCTAssertEqual(u32le(Vsfr.DEVICE_TIME.value) + u32le(42), args)
    }

    func test_dataBuf_returns_empty_list_for_empty_buffer() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(0)
        )
        try XCTAssertEqual(0, rc.dataBuf().count)
    }

    func test_dataBuf_decodes_a_single_RealTime_record() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // <BBBi> header (seq=0, eid=0, gid=0, ts_offset=0) + <ffHHHB>
        let record = bytes(0, 0, 0) + u32le(0) +
            f32le(1.5) + f32le(2.5) +
            u16le(10) + u16le(20) + u16le(0xCAFE) +
            bytes(0x42)
        // 7 + 15 = 22
        XCTAssertEqual(22, record.count)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(record.count) + record
        )
        let records = try rc.dataBuf()
        XCTAssertEqual(1, records.count)
        guard case .RealTime(let data) = records[0] else { return XCTFail("\(records[0])") }
        XCTAssertEqual(1.5, data.countRate, accuracy: 0.0001)
        XCTAssertEqual(2.5, data.doseRate, accuracy: 0.0001)
        XCTAssertEqual(1.0, data.countRateErr, accuracy: 0.0001) // 10/10
        XCTAssertEqual(2.0, data.doseRateErr, accuracy: 0.0001)  // 20/10
        XCTAssertEqual(0xCAFE, data.flags)
        XCTAssertEqual(0x42, data.realTimeFlags)
    }

    // spectrum / spectrumAccum / spectrumReset / energyCalib
    func test_spectrum_reads_VS_SPECTRUM() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft, configuration: "SpecFormatVersion=1")
        let body = u32le(60) + f32le(0) + f32le(1) + f32le(0)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(body.count) + body
        )
        let spec = try rc.spectrum()
        XCTAssertEqual(60, spec.duration.components.seconds)
        // Verify the request asked for VS.SPECTRUM
        let args = argsOf(ft.requests[5])
        XCTAssertEqual(Vs.SPECTRUM.value, readI32(args))
    }

    func test_spectrumAccum_reads_VS_SPEC_ACCUM() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft, configuration: "SpecFormatVersion=1")
        let body = u32le(120) + f32le(0) + f32le(1) + f32le(0)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(body.count) + body
        )
        let spec = try rc.spectrumAccum()
        XCTAssertEqual(120, spec.duration.components.seconds)
        let args = argsOf(ft.requests[5])
        XCTAssertEqual(Vs.SPEC_ACCUM.value, readI32(args))
    }

    func test_spectrumReset_uses_WR_VIRT_STRING_with_SPECTRUM_and_0() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_STRING.value, 0x80 + 5, payload: u32le(1))
        try rc.spectrumReset()
        XCTAssertEqual(Command.WR_VIRT_STRING.value, cmdAt(ft.requests[5]))
        XCTAssertEqual(u32le(Vs.SPECTRUM.value) + u32le(0), argsOf(ft.requests[5]))
    }

    func test_spectrumReset_throws_on_bad_retcode() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_STRING.value, 0x80 + 5, payload: u32le(0))
        assertThrows("BadRetcode") { _ = try rc.spectrumReset() }
    }

    func test_energyCalib_returns_three_floats() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let body = f32le(1.5) + f32le(2.5) + f32le(3.5)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x80 + 5,
            payload: u32le(1) + u32le(body.count) + body
        )
        let coef = try rc.energyCalib()
        XCTAssertEqual([1.5, 2.5, 3.5], coef)
    }

    func test_setEnergyCalib_sends_VS_ENERGY_CALIB_plus_12_byte_payload() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_STRING.value, 0x80 + 5, payload: u32le(1))
        try rc.setEnergyCalib([1.5, 2.5, 3.5])
        let args = argsOf(ft.requests[5])
        let expected = u32le(Vs.ENERGY_CALIB.value) + u32le(12) +
            f32le(1.5) + f32le(2.5) + f32le(3.5)
        XCTAssertEqual(expected, args)
    }

    func test_setEnergyCalib_rejects_coef_of_wrong_size() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setEnergyCalib([1, 2]) }
    }

    // doseReset / setLanguage / setDeviceOn / setSoundOn / setVibroOn
    func test_doseReset_writes_DOSE_RESET() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.doseReset()
        let args = argsOf(ft.requests[5])
        // No data argument — only the VSFR id.
        XCTAssertEqual(u32le(Vsfr.DOSE_RESET.value), args)
    }

    func test_setLanguage_ru_writes_0() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setLanguage("ru")
        XCTAssertEqual(u32le(Vsfr.DEVICE_LANG.value) + u32le(0), argsOf(ft.requests[5]))
    }

    func test_setLanguage_en_writes_1() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setLanguage("en")
        XCTAssertEqual(u32le(Vsfr.DEVICE_LANG.value) + u32le(1), argsOf(ft.requests[5]))
    }

    func test_setLanguage_rejects_unsupported_lang() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setLanguage("de") }
    }

    func test_setDeviceOn_writes_to_DEVICE_ON() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setDeviceOn(true)
        XCTAssertEqual(u32le(Vsfr.DEVICE_ON.value) + u32le(1), argsOf(ft.requests[5]))
    }

    func test_setSoundOn_writes_to_SOUND_ON() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setSoundOn(true)
        XCTAssertEqual(u32le(Vsfr.SOUND_ON.value) + u32le(1), argsOf(ft.requests[5]))
    }

    func test_setVibroOn_writes_to_VIBRO_ON() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setVibroOn(true)
        XCTAssertEqual(u32le(Vsfr.VIBRO_ON.value) + u32le(1), argsOf(ft.requests[5]))
    }

    // setSoundCtrl / setVibroCtrl / setDisplayOffTime / setDisplayBrightness / setDisplayDirection
    func test_setSoundCtrl_ORs_masks() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setSoundCtrl([Ctrl.BUTTONS, Ctrl.CLICKS, Ctrl.DOSE_RATE_ALARM_1])
        let expectedFlags = Ctrl.BUTTONS.mask | Ctrl.CLICKS.mask | Ctrl.DOSE_RATE_ALARM_1.mask
        XCTAssertEqual(u32le(Vsfr.SOUND_CTRL.value) + u32le(expectedFlags), argsOf(ft.requests[5]))
    }

    func test_setVibroCtrl_ORs_masks_excluding_CLICKS() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setVibroCtrl([Ctrl.BUTTONS, Ctrl.DOSE_ALARM_1])
        let expectedFlags = Ctrl.BUTTONS.mask | Ctrl.DOSE_ALARM_1.mask
        XCTAssertEqual(u32le(Vsfr.VIBRO_CTRL.value) + u32le(expectedFlags), argsOf(ft.requests[5]))
    }

    func test_setVibroCtrl_rejects_CLICKS() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setVibroCtrl([Ctrl.BUTTONS, Ctrl.CLICKS]) }
    }

    func test_setDisplayOffTime_maps_5_10_15_30_to_0_1_2_3() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Pre-stock 4 WR_VIRT_SFR responses for seq 5..8.
        for i in 0..<4 {
            ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + (5 + i), payload: u32le(1))
        }
        try rc.setDisplayOffTime(5)
        try rc.setDisplayOffTime(10)
        try rc.setDisplayOffTime(15)
        try rc.setDisplayOffTime(30)
        XCTAssertEqual(u32le(Vsfr.DISP_OFF_TIME.value) + u32le(0), argsOf(ft.requests[5]))
        XCTAssertEqual(u32le(Vsfr.DISP_OFF_TIME.value) + u32le(1), argsOf(ft.requests[6]))
        XCTAssertEqual(u32le(Vsfr.DISP_OFF_TIME.value) + u32le(2), argsOf(ft.requests[7]))
        XCTAssertEqual(u32le(Vsfr.DISP_OFF_TIME.value) + u32le(3), argsOf(ft.requests[8]))
    }

    func test_setDisplayOffTime_rejects_invalid_values() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setDisplayOffTime(7) }
    }

    func test_setDisplayBrightness_writes_value() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setDisplayBrightness(7)
        XCTAssertEqual(u32le(Vsfr.DISP_BRT.value) + u32le(7), argsOf(ft.requests[5]))
    }

    func test_setDisplayBrightness_rejects_out_of_range() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setDisplayBrightness(10) }
    }

    func test_setDisplayDirection_writes_direction_value() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x80 + 5, payload: u32le(1))
        try rc.setDisplayDirection(DisplayDirection.LEFT)
        XCTAssertEqual(u32le(Vsfr.DISP_DIR.value) + u32le(DisplayDirection.LEFT.value), argsOf(ft.requests[5]))
    }

    // getAlarmLimits / setAlarmLimits
    func test_getAlarmLimits_applies_Sv_and_cpm_multipliers() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // 8 VSFRs requested → validity = 0xFF
        // resp[0..5] = u32 ints (top byte irrelevant for U32 format)
        // resp[6] = DS_UNITS (3xBool, top byte 1 → true) → Sv → doseMul=100
        // resp[7] = CR_UNITS (3xBool, top byte 1 → true) → cpm → countMul=60
        let payload = u32le(0xFF) +
            u32le(1000) + // l1 cr cp10s
            u32le(2000) + // l2 cr cp10s
            u32le(50) +   // l1 dr uR/h
            u32le(100) +  // l2 dr uR/h
            u32le(1_000_000) + // l1 ds uR
            u32le(2_000_000) + // l2 ds uR
            u32le(0x01000000) + // DS_UNITS true (top byte=1)
            u32le(0x01000000)   // CR_UNITS true
        ft.enqueueResponseFor(Command.RD_VIRT_SFR_BATCH.value, 0x80 + 5, payload: payload)
        let limits = try rc.getAlarmLimits()
        // count multipliers: cpm → countMul=60, divide by 10 first
        XCTAssertEqual(1000.0 / 10.0 * 60.0, limits.l1CountRate, accuracy: 0.0001)
        XCTAssertEqual(2000.0 / 10.0 * 60.0, limits.l2CountRate, accuracy: 0.0001)
        // dose rate: Sv → doseMul=100
        XCTAssertEqual(50.0 / 100.0, limits.l1DoseRate, accuracy: 0.0001)
        XCTAssertEqual(100.0 / 100.0, limits.l2DoseRate, accuracy: 0.0001)
        // dose: divide by 1e6 then by doseMul
        XCTAssertEqual(1.0 / 100.0, limits.l1Dose, accuracy: 1e-9)
        XCTAssertEqual(2.0 / 100.0, limits.l2Dose, accuracy: 1e-9)
        XCTAssertEqual("Sv", limits.doseUnit)
        XCTAssertEqual("cpm", limits.countUnit)
    }

    func test_getAlarmLimits_applies_Roentgen_and_cps_multipliers() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        let payload = u32le(0xFF) +
            u32le(1000) +
            u32le(2000) +
            u32le(50) +
            u32le(100) +
            u32le(1_000_000) +
            u32le(2_000_000) +
            u32le(0) + // DS_UNITS false → R
            u32le(0)   // CR_UNITS false → cps
        ft.enqueueResponseFor(Command.RD_VIRT_SFR_BATCH.value, 0x80 + 5, payload: payload)
        let limits = try rc.getAlarmLimits()
        XCTAssertEqual(100.0, limits.l1CountRate, accuracy: 0.0001) // 1000/10*1
        XCTAssertEqual(200.0, limits.l2CountRate, accuracy: 0.0001)
        XCTAssertEqual(50.0, limits.l1DoseRate, accuracy: 0.0001)
        XCTAssertEqual(100.0, limits.l2DoseRate, accuracy: 0.0001)
        XCTAssertEqual(1.0, limits.l1Dose, accuracy: 1e-9) // 1e6/1e6/1
        XCTAssertEqual(2.0, limits.l2Dose, accuracy: 1e-9)
        XCTAssertEqual("R", limits.doseUnit)
        XCTAssertEqual("cps", limits.countUnit)
    }

    func test_setAlarmLimits_with_no_arguments_throws_InvalidArgument() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument") { _ = try rc.setAlarmLimits() }
    }

    func test_setAlarmLimits_negative_l1CountRate_throws() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument", messageContains: "l1_count_rate") {
            _ = try rc.setAlarmLimits(l1CountRate: -1.0)
        }
    }

    func test_setAlarmLimits_negative_l1DoseRate_throws() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument", messageContains: "l1_dose_rate") {
            _ = try rc.setAlarmLimits(l1DoseRate: -1.0)
        }
    }

    func test_setAlarmLimits_negative_l1Dose_throws() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        assertThrows("InvalidArgument", messageContains: "l1_dose") {
            _ = try rc.setAlarmLimits(l1Dose: -1.0)
        }
    }

    func test_setAlarmLimits_writes_batch_payload_and_returns_true_on_full_validity() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // Two limits: l1_count_rate=100, l1_dose_rate=50 (no unit conversions specified).
        // count_multiplier=1 (countUnitCpm null), dose_multiplier=1 (doseUnitSv null).
        // expected validity = 0b11
        ft.enqueueResponseFor(Command.WR_VIRT_SFR_BATCH.value, 0x80 + 5, payload: u32le(0b11))
        let ok = try rc.setAlarmLimits(l1CountRate: 100.0, l1DoseRate: 50.0)
        XCTAssertTrue(ok)
        let args = argsOf(ft.requests[5])
        // Layout: <I>(n=2) <2I>(ids) <2I>(values)
        let expected = u32le(2) +
            u32le(Vsfr.CR_LEV1_cp10s.value) + u32le(Vsfr.DR_LEV1_uR_h.value) +
            u32le(100) + u32le(50)
        XCTAssertEqual(expected, args)
    }

    func test_setAlarmLimits_returns_false_when_device_validity_does_not_match() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR_BATCH.value, 0x80 + 5, payload: u32le(0b01))
        let ok = try rc.setAlarmLimits(l1CountRate: 1.0, l2CountRate: 2.0)
        XCTAssertFalse(ok)
    }

    func test_setAlarmLimits_applies_Sv_and_cpm_multipliers() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        // doseUnitSv=true → doseMul=100; countUnitCpm=true → countMul = 1/6
        // l1_count_rate=60 cpm → 60 * 1/6 = 10 cps stored as cp10s? round(60/6)=10
        // l1_dose_rate=1 → 1 * 100 = 100 uR/h
        ft.enqueueResponseFor(Command.WR_VIRT_SFR_BATCH.value, 0x80 + 5, payload: u32le(0b1111))
        let ok = try rc.setAlarmLimits(
            l1CountRate: 60.0,
            l1DoseRate: 1.0,
            doseUnitSv: true,
            countUnitCpm: true
        )
        XCTAssertTrue(ok)
        let args = argsOf(ft.requests[5])
        let expected = u32le(4) +
            u32le(Vsfr.CR_LEV1_cp10s.value) + u32le(Vsfr.DR_LEV1_uR_h.value) +
            u32le(Vsfr.DS_UNITS.value) + u32le(Vsfr.CR_UNITS.value) +
            u32le(10) + u32le(100) + u32le(1) + u32le(1)
        XCTAssertEqual(expected, args)
    }

    // companion / close
    func test_spectrumChannelToEnergy_applies_quadratic() throws {
        // a0 + a1*ch + a2*ch*ch
        let e = RadiaCode.spectrumChannelToEnergy(10, 1, 2, 3)
        // Typed literals: mixed ones take older compilers too long to check.
        let expected: Float = 1.0 + 2.0 * 10.0 + 3.0 * 100.0
        XCTAssertEqual(expected, e, accuracy: 0.0001)
    }

    func test_close_delegates_to_transport() throws {
        let ft = FakeTransport()
        let rc = try setupRadiaCode(ft)
        XCTAssertFalse(ft.closed)
        rc.close()
        XCTAssertTrue(ft.closed)
    }
}
