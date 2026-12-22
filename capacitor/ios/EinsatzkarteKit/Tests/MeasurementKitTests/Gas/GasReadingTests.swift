import XCTest
@testable import MeasurementKit

/// Same cases as `gasdetector/protocol.test.ts`, `reading.test.ts` and `GasReadingTest.kt`.
final class GasReadingTests: XCTestCase {
    private let t: Int64 = 1_000_000

    private func bytes(_ hex: String) -> Data {
        Data(hex.split(separator: "-").map { UInt8($0, radix: 16)! })
    }

    private func channel(
        id: Int64 = 0, gas: String = "CO", unit: String = "ppm", value: Double? = 5,
        decimals: Int = 0, state: Int = 0, updatedAt: Int64? = nil
    ) -> GasChannel {
        GasChannel(
            id: id, gas: gas, cas: "", unit: unit, value: value, decimals: decimals, state: state,
            updatedAt: updatedAt ?? t
        )
    }

    private var o2: GasChannel { channel(id: 2, gas: "O2", unit: "Vol%", value: 20.9, decimals: 1) }

    private func reading(_ channels: GasChannel...) -> GasReading {
        GasReading(timestampMs: t, channels: channels)
    }

    func testDecodesValues() throws {
        XCTAssertEqual(GasProtocol.Value(value: 20.9, decimals: 1), try GasProtocol.parseValue(bytes("D1-00-00-FF")))
        XCTAssertEqual(GasProtocol.Value(value: 0, decimals: 1), try GasProtocol.parseValue(bytes("00-00-00-FF")))
        XCTAssertEqual(GasProtocol.Value(value: 123_000, decimals: 0), try GasProtocol.parseValue(bytes("7B-00-00-03")))
        XCTAssertEqual(GasProtocol.Value(value: -1, decimals: 0), try GasProtocol.parseValue(bytes("FF-FF-FF-00")))
    }

    func testInvalidMarkerIsNeverANumber() throws {
        XCTAssertNil(try GasProtocol.parseValue(bytes("FF-FF-7F-7F")).value)
    }

    func testDecodesChannelInfo() throws {
        XCTAssertEqual(
            GasProtocol.ChannelInfo(id: 0, gas: "ch4", cas: "74-82-8", unit: "%UEG"),
            try GasProtocol.parseChannelInfo(
                bytes("00-00-00-00-63-68-34-00-37-34-2D-38-32-2D-38-00-25-55-45-47-00")
            )
        )
        XCTAssertEqual(
            GasProtocol.ChannelInfo(id: 4, gas: "H2S", cas: "7783-06-4", unit: "ppm"),
            try GasProtocol.parseChannelInfo(
                bytes("04-00-00-00-48-32-53-00-37-37-38-33-2D-30-36-2D-34-00-70-70-6D")
            )
        )
    }

    func testFieldKeysMatchTheWebApp() {
        let keys = reading(
            channel(), channel(id: 1, gas: "ch4", unit: "%LEL"), o2, channel(id: 7), channel(id: 3, gas: "")
        ).fieldKeys()
        XCTAssertEqual(["co_ppm", "ch4_ueg", "o2_vol", "co_ppm_7", "ch3_ppm"], keys)
    }

    func testStatusTextMatchesTheWebApp() {
        XCTAssertEqual("OK", reading(channel(), o2).statusText())
        XCTAssertEqual(
            "CO: A1 + A2, CH4: Kanalfehler + kein Messwert",
            reading(
                channel(state: 0x000a), channel(id: 1, gas: "ch4", unit: "%UEG", value: nil, state: 0x0100)
            ).statusText()
        )
        var broken = reading(o2)
        broken.deviceState = 1
        XCTAssertEqual("Gerätefehler", broken.statusText())
    }

    func testInvalidAndStaleValuesAreLeftOut() {
        let r = reading(channel(updatedAt: t - 16_000), o2).withoutStaleValues(nowMs: t)
        XCTAssertEqual("O2 20.9 Vol%", r.valuesText())
        XCTAssertEqual(
            ["o2_vol": 20.9, "status": "CO: kein Messwert", "device": "X-am"] as NSDictionary,
            r.fieldData(deviceLabel: "X-am") as NSDictionary
        )
    }

    func testRecorderWaitsForTheIntervalButNotForAlarms() {
        final class Writer: GasMarkerWriter {
            var written: [String] = []
            func write(config: TrackConfig, reading: GasReading, position: LatLng) {
                written.append(reading.statusText())
            }
        }
        var now = t
        let writer = Writer()
        let recorder = GasTrackRecorder(
            TrackConfig(
                firecallId: "fc", layerId: "layer", sampleRate: .normal, deviceLabel: "X-am", creator: "", firestoreDb: ""
            ),
            writer, nowMs: { now }
        )
        func send(state: Int = 0) {
            recorder.onReading(reading(channel(state: state, updatedAt: now)), LatLng(lat: 47.9, lng: 16.8))
        }

        recorder.onReading(reading(channel()), nil)
        XCTAssertEqual(0, writer.written.count)
        send()
        now += 3_000
        send()
        XCTAssertEqual(["OK"], writer.written)
        now += 1_000
        send(state: 2)
        XCTAssertEqual(["OK", "CO: A1"], writer.written)
        now += 15_000
        send(state: 2)
        XCTAssertEqual(3, writer.written.count)
    }

    func testTruncatedDataIsAnErrorAndNotAValue() {
        XCTAssertThrowsError(try GasProtocol.parseValue(Data([1, 0, 0])))
        XCTAssertThrowsError(try GasProtocol.parseFlags(Data()))
        XCTAssertThrowsError(try GasProtocol.parseChannelInfo(Data([1])))
    }

    func testDecodesSlicedData() throws {
        let sliced = bytes("AA-D1-00-00-FF").dropFirst()
        XCTAssertEqual(20.9, try GasProtocol.parseValue(sliced).value)
    }
}
