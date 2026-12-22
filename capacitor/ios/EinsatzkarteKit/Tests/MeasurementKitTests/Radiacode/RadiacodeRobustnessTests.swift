import Foundation
import XCTest
@testable import MeasurementKit

/// Cases without a Kotlin counterpart: the measurement mapping and the places
/// where Swift would trap on malformed data that Kotlin only wraps or throws on.
final class RadiacodeRobustnessTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_704_067_200)

    private func realTime(_ doseRate: Float) -> DataBufRecord {
        .RealTime(RealTimeData(
            dt: now, countRate: 8, countRateErr: 1.5, doseRate: doseRate, doseRateErr: 2.5, flags: 0, realTimeFlags: 0
        ))
    }

    private func rare(duration: Int64) -> DataBufRecord {
        .Rare(RareData(dt: now, duration: duration, dose: 0.5, temperature: 21, chargeLevel: 80, flags: 0))
    }

    /// Transport stocked with a handshake up to and including the configuration string.
    private func stockedTransport(configuration: [UInt8]) -> FakeTransport {
        let ft = FakeTransport()
        ft.enqueueResponseFor(Command.SET_EXCHANGE.value, 0x80)
        ft.enqueueResponseFor(Command.SET_TIME.value, 0x81)
        ft.enqueueResponseFor(Command.WR_VIRT_SFR.value, 0x82, payload: u32le(1))
        let version = u16le(8) + u16le(4) + bytes(0)
        ft.enqueueResponseFor(Command.GET_VERSION.value, 0x83, payload: version + version)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x84, payload: u32le(1) + u32le(configuration.count) + configuration
        )
        return ft
    }

    func test_mapper_returns_nil_without_RealTime_record() {
        XCTAssertNil(MeasurementMapper.map([]))
        XCTAssertNil(MeasurementMapper.map([rare(duration: 1)]))
    }

    func test_mapper_takes_latest_records_and_converts_units() throws {
        let m = try XCTUnwrap(MeasurementMapper.map([
            realTime(1), rare(duration: 1), realTime(0.25), rare(duration: 60),
        ]))
        XCTAssertEqual(2_500, m.dosisleistungUSvH)
        XCTAssertEqual(8, m.cps)
        XCTAssertEqual(500, m.doseUSv)
        XCTAssertEqual(60, m.durationSec)
        XCTAssertEqual(21, m.temperatureC)
        XCTAssertEqual(80, m.chargePct)
        XCTAssertEqual(2.5, m.dosisleistungErrPct)
        XCTAssertEqual(1.5, m.cpsErrPct)
    }

    func test_mapper_leaves_rare_fields_nil_without_Rare_record() throws {
        let m = try XCTUnwrap(MeasurementMapper.map([realTime(1)]))
        XCTAssertNil(m.doseUSv)
        XCTAssertNil(m.durationSec)
        XCTAssertNil(m.temperatureC)
        XCTAssertNil(m.chargePct)
    }

    func test_failed_handshake_closes_the_transport() {
        let ft = FakeTransport()
        XCTAssertThrowsError(try RadiaCode(ft))
        XCTAssertTrue(ft.closed)
    }

    func test_malformed_SpecFormatVersion_throws() {
        for line in ["SpecFormatVersion", "SpecFormatVersion=", "SpecFormatVersion=99999999999"] {
            let ft = stockedTransport(configuration: ascii(line))
            assertThrows("InvalidArgument") { _ = try RadiaCode(ft) }
        }
    }

    func test_configuration_with_CRLF_and_undefined_cp1251_byte() throws {
        let config = ascii("Name=") + bytes(0x98) + ascii("\r\nSpecFormatVersion=1\r\nX=y")
        let ft = stockedTransport(configuration: config)
        let rc = try RadiaCode(ft)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x85, payload: u32le(1) + u32le(config.count) + config
        )
        XCTAssertEqual("Name=\u{FFFD}\r\nSpecFormatVersion=1\r\nX=y", try rc.configuration())
        // One run of two zeros is only valid in format version 1.
        let spectrum = zeros(16) + u16le(2 << 4)
        ft.enqueueResponseFor(
            Command.RD_VIRT_STRING.value, 0x86, payload: u32le(1) + u32le(spectrum.count) + spectrum
        )
        XCTAssertEqual([0, 0], try rc.spectrum().counts)
    }

    func test_huge_lengths_from_the_device_throw() throws {
        let ft = stockedTransport(configuration: [])
        let rc = try RadiaCode(ft)
        ft.enqueueResponseFor(Command.RD_VIRT_STRING.value, 0x85, payload: u32le(1) + u32le(-1))
        assertThrows("SizeMismatch") { _ = try rc.dataBuf() }
        ft.enqueueResponseFor(Command.GET_SERIAL.value, 0x86, payload: u32le(0x7FFF_FFFC) + u32le(1))
        assertThrows("IllegalState") { _ = try rc.hwSerialNumber() }
        ft.enqueueResponse(bytes(0x05))
        assertThrows("IllegalState") { _ = try rc.status() }
    }

    func test_setAlarmLimits_rejects_values_that_do_not_fit_the_register() throws {
        let rc = try RadiaCode(stockedTransport(configuration: []))
        for value in [Double.nan, .infinity, 1e12] {
            assertThrows("InvalidArgument") { _ = try rc.setAlarmLimits(l1CountRate: value) }
        }
    }

    func test_spectrum_deltas_wrap_at_32_bits() throws {
        let run = u16le(2 << 4 | 5) + u32le(0x7FFF_FFFF) + u32le(1)
        let s = try SpectrumDecoder.decode(BytesBuffer(zeros(16) + run), formatVersion: 1)
        XCTAssertEqual([Int(Int32.max), Int(Int32.min)], s.counts)
    }

    func test_negative_counts_throw_instead_of_trapping() {
        let buf = BytesBuffer(zeros(4))
        assertThrows("IllegalArgument") { try buf.skip(-1) }
        assertThrows("IllegalArgument") { _ = try buf.bytes(-1) }
        XCTAssertEqual(4, buf.size())
    }

    func test_huge_declared_frame_length_times_out_without_allocating() throws {
        let io = FakeBleIo()
        let transport = try BluetoothTransport(io)
        DispatchQueue.global().asyncAfter(deadline: .now() + 0.05) {
            io.injectNotification(u32le(0x7FFF_FFFF) + bytes(1, 2, 3))
        }
        assertThrows("TransportTimeout") { _ = try transport.execute([1], timeoutMs: 200) }
        transport.close()
    }

    func test_failed_connect_closes_the_io_and_rethrows() {
        let io = FakeBleIo()
        io.failConnectWith = DeviceNotFound("no adapter")
        assertThrows("DeviceNotFound", messageContains: "no adapter") { _ = try BluetoothTransport(io) }
        XCTAssertTrue(io.isClosed)
    }
}
