import Foundation

/// German texts of widgets and sheets, the same as Android's
/// `res/values/strings.xml` unless marked otherwise.
public enum WidgetText {
    public static let separator = " · "
    public static func stand(_ time: String) -> String { "Stand \(time)" }
    public static func time(_ ms: Int64, _ zone: TimeZone = .current) -> String { AtemschutzActionInput.formatTime(ms, zone: zone) }

    // Schnellstart
    public static let quickLaunchName = "Schnellstart"
    public static let quickLaunchDescription = "Ein Symbol für eine Seite der Einsatzkarte: Sprach-Assistent, Tagebucheintrag oder ein beliebiger Menüpunkt."
    public static let quickLaunchActions = "Aktionen"
    public static let quickLaunchMenuHint = "Alle Menüpunkte erscheinen hier, sobald die Einsatzkarte einmal angemeldet geöffnet war."
    // iOS only: pinned pages are choices of the widget instead of icons of their own.
    public static let quickLaunchPinned = "Angeheftete Seiten"
    public static func pinTitle(_ label: String) -> String { "„\(label)“ ist vorgemerkt" }
    public static let pinHint = "Halte den Startbildschirm lange gedrückt, tippe auf „Bearbeiten“ und füge das Widget „Schnellstart“ der Einsatzkarte hinzu. Halte danach das Widget gedrückt, tippe auf „Widget bearbeiten“ und wähle die Seite unter „Angeheftete Seiten“."
    public static let ok = "OK"

    // Einsatz-Status
    public static let einsatzName = "Einsatz-Status"
    public static let einsatzDescription = "Der laufende Einsatz mit Stichwort, Alarmzeit und Dauer."
    public static let einsatzRunning = "Laufender Einsatz"
    public static let einsatzLast = "Letzter Einsatz"
    public static let einsatzRunningUebung = "Laufende Übung"
    public static let einsatzLastUebung = "Letzte Übung"
    public static let einsatzEmpty = "Noch kein Einsatz bekannt. Einmal die App öffnen."
    public static func einsatzAlarm(_ time: String) -> String { "Alarm \(time)" }
    public static let einsatzElapsedPrefix = "seit "
    public static func einsatzDuration(_ duration: String) -> String { "Dauer \(duration)" }
    public static let refresh = "Aktualisieren"
    public static let diaryButton = "Tagebuch"
    public static let einteilungButton = "Einteilung"
    public static let assistantButton = "Assistent"

    // Atemschutz
    public static let atemschutzName = "Atemschutz-Trupps"
    public static let atemschutzDescription = "Restzeit, Druck und Ziel je Trupp, mit Knöpfen für Abmarsch, Druckabfrage und Rückkehr"
    public static let atemschutzEmpty = "Keine Trupps in diesem Einsatz"
    public static let atemschutzNoState = "Öffne die Atemschutzüberwachung einmal in der App"
    public static func atemschutzMore(_ count: Int) -> String { count == 1 ? "+1 weiterer" : "+\(count) weitere" }
    public static let atemschutzRueckzug = "Rückzug"
    public static let atemschutzSwitch = "Einsatz wechseln"
    public static func truppStatus(_ status: TruppStatus) -> String {
        switch status {
        case .bereit: return "In Bereitschaft"
        case .zugeteilt: return "Zugeteilt"
        case .imEinsatz: return "Im Einsatz"
        case .zurueck: return "Zurück & Regeneration"
        }
    }

    public static func truppAction(_ action: TruppAction) -> String {
        switch action {
        case .abmarsch: return "Abmarsch"
        case .druckabfrage: return "Druckabfrage"
        case .rueckkehr: return "Rückkehr"
        case .bereit: return "Wieder bereit"
        }
    }

    // Sheets
    public static func actionTitle(_ action: TruppAction, _ name: String) -> String {
        action == .bereit ? "\(name) wieder bereitstellen?" : truppAction(action) + separator + name
    }

    public static let zeit = "Uhrzeit"
    public static let druck = "Druck in bar"
    public static let amZiel = "Am Einsatzziel"
    public static let rueckzug = "Rückzug angetreten"
    public static let bemerkung = "Bemerkung"
    public static let auftrag = "Auftrag"
    public static let einsatzziel = "Einsatzziel"
    public static let cancel = "Abbrechen"
    public static let save = "Speichern"
    public static let confirm = "Bestätigen"
    public static let saved = "Gespeichert"
    public static let failed = "Speichern fehlgeschlagen"
    public static let druckInvalid = "Druck zwischen 0 und 400 bar"
    public static let zeitInvalid = "Uhrzeit als hh:mm"
    public static let openingApp = "Die App übernimmt den Auftrag …"

    public static let createTitle = "Neuer Trupp"
    public static let createTruppName = "Truppname (optional)"
    public static let createFeuerwehr = "Feuerwehr"
    public static let createNames = ["Truppführer", "Truppmann 1", "Truppmann 2"]
    public static let createEinheit = "Einheit (optional)"
    public static let createSave = "Anlegen"
    public static let createFeuerwehrMissing = "Feuerwehr fehlt"
    public static let createNamesMissing = "Mindestens ein Name"

    // Zusagen
    public static let zusagenName = "Zusagen & Einteilung"
    public static let zusagenDescription = "Wer für den laufenden Alarm zugesagt hat und wer auf welchem Fahrzeug sitzt, mit Einteilen direkt aus dem Widget"
    public static let zusagenNoState = "Öffne die Fahrzeugeinteilung einmal in der App"
    public static let zusagenNoAlarm = "Kein laufender Alarm"
    public static let zusagenEmpty = "Noch keine Zusagen und keine Fahrzeuge"
    public static func zusagenCount(_ count: Int) -> String { count == 1 ? "1 Zusage" : "\(count) Zusagen" }
    public static func zusagenCounts(_ counts: ZusagenCounts) -> String {
        [zusagenCount(counts.zusagen), "\(counts.ats) ATS", "\(counts.assigned)/\(counts.zusagen) eingeteilt"]
            .joined(separator: separator)
    }

    public static func propose(_ label: ProposeLabel?) -> String { label == .auffuellen ? "Fahrzeuge auffüllen" : "Vorschlag" }
    public static let proposeDisabled = "Vorschlag nicht möglich: keine Einteilungsregeln"
    public static let proposing = "Vorschlag wird berechnet …"
    public static let openEinteilung = "Fahrzeugeinteilung öffnen"
    public static func unassignedHeader(_ count: Int) -> String { "Noch nicht eingeteilt (\(count))" }
    public static func morePersons(_ count: Int) -> String { count == 1 ? "+1 weitere Zusage" : "+\(count) weitere Zusagen" }
    // iOS only: the widget cannot scroll, so vehicles can be missing too.
    public static func moreVehicles(_ count: Int) -> String { count == 1 ? "+1 weiteres Fahrzeug" : "+\(count) weitere Fahrzeuge" }
    public static func missing(_ short: String) -> String { "\(short) fehlt" }
    public static let vehicleEmpty = "niemand eingeteilt"
    public static func personTitle(_ name: String) -> String { "\(name): Fahrzeug" }
    public static func functionTitle(_ name: String, _ vehicle: String) -> String { "\(name) · \(vehicle): Funktion" }
    public static func vehicleTitle(_ name: String) -> String { "\(name): Besatzung" }
    public static let unassigned = "nicht eingeteilt"
    public static func current(_ name: String) -> String { "\(name) (aktuell)" }
    public static let assign = "Einteilen"
    public static func quickTitle(_ person: String, _ vehicle: String) -> String { "\(person) → \(vehicle)" }
    public static func quickChip(_ vehicle: String) -> String { "\(vehicle) als FM einteilen" }
    public static func onVehicle(_ person: String, _ vehicle: String) -> String { "\(person) · auf \(vehicle)" }
    public static let noPersons = "Keine Zusagen"
    public static let back = "Zurück"
    public static let targetGone = "Der Stand hat sich geändert, bitte erneut wählen"
}
