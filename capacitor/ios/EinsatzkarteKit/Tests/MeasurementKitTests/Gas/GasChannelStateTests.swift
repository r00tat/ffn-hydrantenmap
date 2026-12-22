import XCTest
@testable import MeasurementKit

/// Same cases as `GasChannelStateTest.kt`.
final class GasChannelStateTests: XCTestCase {
    private func info(_ unit: String) -> GasProtocol.ChannelInfo {
        GasProtocol.ChannelInfo(id: 1, gas: "ch4", cas: "", unit: unit)
    }

    private func value(_ v: Double) -> GasProtocol.Value { GasProtocol.Value(value: v, decimals: 0) }

    func testIgnoresValuesUntilTheChangedUnitIsKnown() {
        var channel = GasChannelState(info("%UEG"))
        channel.setValue(value(90), nowMs: 1)
        channel.infoChanged()
        channel.setValue(value(5), nowMs: 2)
        XCTAssertNil(channel.data.value)

        channel.infoLoaded(info("Vol%"), value(5), nowMs: 3)
        XCTAssertEqual("Vol%", channel.data.unit)
        XCTAssertEqual(5, channel.data.value)
        channel.setValue(value(6), nowMs: 4)
        XCTAssertEqual(6, channel.data.value)
    }

    func testWaitsForTheLastOfSeveralChanges() {
        var channel = GasChannelState(info("%UEG"))
        channel.infoChanged()
        channel.infoChanged()
        channel.infoLoaded(info("Vol%"), value(5), nowMs: 1)
        XCTAssertNil(channel.data.value)
        channel.infoLoaded(info("%UEG"), value(80), nowMs: 2)
        XCTAssertEqual("%UEG", channel.data.unit)
        XCTAssertEqual(80, channel.data.value)
    }
}
