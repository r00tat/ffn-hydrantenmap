import Foundation
import XCTest
@testable import MeasurementKit

final class TypesConstructionTests: XCTestCase {
    private let sampleInstant = Date(timeIntervalSince1970: 1_777_284_930) // 2026-04-27T10:15:30Z

    func test_RealTimeData_fields() throws {
        let rtd = RealTimeData(
            dt: sampleInstant,
            countRate: 12.5,
            countRateErr: 1.5,
            doseRate: 0.25,
            doseRateErr: 2.5,
            flags: 0x1234,
            realTimeFlags: 0xAB
        )
        XCTAssertEqual(sampleInstant, rtd.dt)
        XCTAssertEqual(12.5, rtd.countRate)
        XCTAssertEqual(1.5, rtd.countRateErr)
        XCTAssertEqual(0.25, rtd.doseRate)
        XCTAssertEqual(2.5, rtd.doseRateErr)
        XCTAssertEqual(0x1234, rtd.flags)
        XCTAssertEqual(0xAB, rtd.realTimeFlags)
    }

    func test_RealTimeData_equals_and_hashCode() throws {
        let a = RealTimeData(dt: sampleInstant, countRate: 1.0, countRateErr: 2.0, doseRate: 3.0, doseRateErr: 4.0, flags: 5, realTimeFlags: 6)
        let b = RealTimeData(dt: sampleInstant, countRate: 1.0, countRateErr: 2.0, doseRate: 3.0, doseRateErr: 4.0, flags: 5, realTimeFlags: 6)
        let c = RealTimeData(dt: sampleInstant, countRate: 1.0, countRateErr: 2.0, doseRate: 3.0, doseRateErr: 4.0, flags: 5, realTimeFlags: 7)
        XCTAssertEqual(a, b)
        XCTAssertEqual(a.hashValue, b.hashValue)
        XCTAssertNotEqual(a, c)
    }

    func test_RawData_fields() throws {
        let r = RawData(dt: sampleInstant, countRate: 10.0, doseRate: 0.1)
        XCTAssertEqual(sampleInstant, r.dt)
        XCTAssertEqual(10.0, r.countRate)
        XCTAssertEqual(0.1, r.doseRate)
    }

    func test_DoseRateDB_fields() throws {
        let d = DoseRateDB(
            dt: sampleInstant,
            count: 4_000_000_000,
            countRate: 8.0,
            doseRate: 0.5,
            doseRateErr: 1.2,
            flags: 0xFFFF
        )
        XCTAssertEqual(sampleInstant, d.dt)
        XCTAssertEqual(4_000_000_000, d.count)
        XCTAssertEqual(8.0, d.countRate)
        XCTAssertEqual(0.5, d.doseRate)
        XCTAssertEqual(1.2, d.doseRateErr)
        XCTAssertEqual(0xFFFF, d.flags)
    }

    func test_RareData_fields() throws {
        let r = RareData(
            dt: sampleInstant,
            duration: 86_400,
            dose: 0.001,
            temperature: 22.5,
            chargeLevel: 0.83,
            flags: 0
        )
        XCTAssertEqual(sampleInstant, r.dt)
        XCTAssertEqual(86_400, r.duration)
        XCTAssertEqual(0.001, r.dose)
        XCTAssertEqual(22.5, r.temperature)
        XCTAssertEqual(0.83, r.chargeLevel)
        XCTAssertEqual(0, r.flags)
    }

    func test_Event_fields() throws {
        let e = Event(
            dt: sampleInstant,
            event: EventId.USER_EVENT,
            eventParam1: 42,
            flags: 7
        )
        XCTAssertEqual(sampleInstant, e.dt)
        XCTAssertEqual(EventId.USER_EVENT, e.event)
        XCTAssertEqual(42, e.eventParam1)
        XCTAssertEqual(7, e.flags)
    }

    func test_Spectrum_fields() throws {
        let s = Spectrum(
            duration: .seconds(60),
            a0: 0.0,
            a1: 1.5,
            a2: 0.0001,
            counts: [0, 1, 2, 3, 4]
        )
        XCTAssertEqual(.seconds(60), s.duration)
        XCTAssertEqual(0.0, s.a0)
        XCTAssertEqual(1.5, s.a1)
        XCTAssertEqual(0.0001, s.a2)
        XCTAssertEqual([0, 1, 2, 3, 4], s.counts)
    }

    func test_AlarmLimits_fields() throws {
        let a = AlarmLimits(
            l1CountRate: 60.0,
            l2CountRate: 600.0,
            countUnit: "cps",
            l1DoseRate: 1.0,
            l2DoseRate: 10.0,
            l1Dose: 100.0,
            l2Dose: 1000.0,
            doseUnit: "uSv"
        )
        XCTAssertEqual(60.0, a.l1CountRate)
        XCTAssertEqual(600.0, a.l2CountRate)
        XCTAssertEqual("cps", a.countUnit)
        XCTAssertEqual(1.0, a.l1DoseRate)
        XCTAssertEqual(10.0, a.l2DoseRate)
        XCTAssertEqual(100.0, a.l1Dose)
        XCTAssertEqual(1000.0, a.l2Dose)
        XCTAssertEqual("uSv", a.doseUnit)
    }

    func test_AlarmLimits_equals_and_hashCode() throws {
        let a = AlarmLimits(l1CountRate: 1.0, l2CountRate: 2.0, countUnit: "cps", l1DoseRate: 3.0, l2DoseRate: 4.0, l1Dose: 5.0, l2Dose: 6.0, doseUnit: "uSv")
        let b = AlarmLimits(l1CountRate: 1.0, l2CountRate: 2.0, countUnit: "cps", l1DoseRate: 3.0, l2DoseRate: 4.0, l1Dose: 5.0, l2Dose: 6.0, doseUnit: "uSv")
        let c = AlarmLimits(l1CountRate: 1.0, l2CountRate: 2.0, countUnit: "cps", l1DoseRate: 3.0, l2DoseRate: 4.0, l1Dose: 5.0, l2Dose: 6.0, doseUnit: "uR")
        XCTAssertEqual(a, b)
        XCTAssertEqual(a.hashValue, b.hashValue)
        XCTAssertNotEqual(a, c)
    }
}
