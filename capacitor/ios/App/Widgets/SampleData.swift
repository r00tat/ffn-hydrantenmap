import Foundation
import HomeScreenKit

/// Invented states for the widget gallery, shown until a real one exists.
enum SampleData {
    private static let minute: Int64 = 60_000

    static var einsatz: EinsatzWidgetData {
        let now = Date.nowMs
        return EinsatzWidgetData(
            id: "sample", name: "B2 Musterstraße 1", description: "Brand eines Nebengebäudes",
            dateMs: now - 42 * minute, updatedAtMs: now
        )
    }

    static var atemschutz: AtemschutzWidgetState {
        let now = Date.nowMs
        return AtemschutzWidgetState(
            firecallId: "sample", firecallName: "B2 Musterstraße 1", generatedAt: now, canWrite: true, more: 0,
            trupps: [
                AtemschutzWidgetTrupp(
                    id: "1", name: "FF Muster Trupp 1", status: .imEinsatz, rueckzugAt: now + 14 * minute,
                    achtungAt: now + 6 * minute, kritischAt: now + 11 * minute, dringlichkeit: .ok, druck: 280,
                    druckAt: now - 2 * minute, vermutet: 265, barProMin: 7.5, ziel: "OG 2", fortschritt: 35
                ),
                AtemschutzWidgetTrupp(id: "2", name: "FF Muster Trupp 2", status: .bereit, druck: 300),
            ]
        )
    }

    static var zusagen: ZusagenWidgetState {
        let now = Date.nowMs
        return ZusagenWidgetState(
            firecallId: "sample", firecallName: "B2 Musterstraße 1", alarmAt: now - 6 * minute, generatedAt: now,
            canWrite: true, proposeLabel: .vorschlag,
            vehicles: [
                ZusagenVehicle(id: "1", name: "RLF", summary: "2/7 GK MA"),
                ZusagenVehicle(id: "2", name: "TLF", summary: "0/3", missing: "MA"),
            ],
            persons: [
                ZusagenPerson(id: "1", name: "Muster Max", vehicle: 0, function: "GK", qualifications: "GK ATS"),
                ZusagenPerson(id: "2", name: "Beispiel Eva", vehicle: 0, function: "MA", qualifications: "MA"),
                ZusagenPerson(id: "3", name: "Test Tom", qualifications: "MA ATS"),
            ],
            functions: [ZusagenFunction(id: "Feuerwehrmann", short: "FM")], more: 0
        )
    }
}
