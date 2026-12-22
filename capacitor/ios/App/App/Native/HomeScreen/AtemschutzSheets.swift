import HomeScreenKit
import SwiftUI

/// Abmarsch, Druckabfrage, Rückkehr and "wieder bereit" of a team. Only
/// collects the input; the web app saves with the functions of its own dialogs.
struct TruppActionSheet: View {
    @ObservedObject var model: WidgetRequestModel
    let action: TruppAction
    let firecallId: String
    let truppId: String
    let truppName: String

    private enum Field { case zeit, druck, text }

    private let openedAt: Int64
    private let prefill: String
    @State private var zeit: String
    @State private var druck = ""
    @State private var amZiel = false
    @State private var rueckzug = false
    @State private var bemerkung = ""
    @State private var auftrag = ""
    @State private var einsatzziel = ""
    @State private var zeitError: String?
    @State private var druckError: String?
    @FocusState private var focus: Field?

    init(model: WidgetRequestModel, action: TruppAction, firecallId: String, truppId: String, truppName: String) {
        self.model = model
        self.action = action
        self.firecallId = firecallId
        self.truppId = truppId
        self.truppName = truppName
        openedAt = Date().ms
        prefill = AtemschutzActionInput.formatTime(openedAt)
        _zeit = State(initialValue: prefill)
    }

    var body: some View {
        let fields = AtemschutzActionInput.fields(for: action)
        WidgetRequestSheet(
            model: model,
            title: WidgetText.actionTitle(action, truppName),
            save: .init(title: action == .bereit ? WidgetText.confirm : WidgetText.save, perform: submit)
        ) {
            Section {
                if fields.druck {
                    LabeledContent(WidgetText.druck) {
                        TextField(WidgetText.druck, text: $druck, prompt: Text(verbatim: "0–400"))
                            .keyboardType(.numberPad)
                            .multilineTextAlignment(.trailing)
                            .focused($focus, equals: .druck)
                    }
                    FieldError(text: druckError)
                }
                if fields.zeit {
                    LabeledContent(WidgetText.zeit) {
                        TextField(WidgetText.zeit, text: $zeit)
                            .keyboardType(.numbersAndPunctuation)
                            .multilineTextAlignment(.trailing)
                            .focused($focus, equals: .zeit)
                    }
                    FieldError(text: zeitError)
                }
                if fields.amZiel { Toggle(WidgetText.amZiel, isOn: $amZiel) }
                if fields.rueckzug { Toggle(WidgetText.rueckzug, isOn: $rueckzug) }
                if fields.auftrag { TextField(WidgetText.auftrag, text: $auftrag).focused($focus, equals: .text) }
                if fields.einsatzziel { TextField(WidgetText.einsatzziel, text: $einsatzziel).focused($focus, equals: .text) }
                if fields.bemerkung { TextField(WidgetText.bemerkung, text: $bemerkung).focused($focus, equals: .text) }
            }
        }
        .onAppear { if fields.druck { focus = .druck } }
    }

    private func submit() {
        zeitError = nil
        druckError = nil
        let fields = AtemschutzActionInput.fields(for: action)
        var bar: Int?
        if fields.druck {
            switch AtemschutzActionInput.parseDruck(druck) {
            case .empty: break
            case let .value(value): bar = value
            case .invalid:
                druckError = WidgetText.druckInvalid
                focus = .druck
                return
            }
        }
        var zeitpunkt: Int64?
        if fields.zeit {
            zeitpunkt = AtemschutzActionInput.resolveTime(zeit, prefill: prefill, openedAtMs: openedAt, nowMs: Date().ms)
            if zeitpunkt == nil {
                zeitError = WidgetText.zeitInvalid
                focus = .zeit
                return
            }
        }
        focus = nil
        model.send(WidgetActionRequest(
            type: AtemschutzActionInput.widgetType, firecallId: firecallId, action: action.rawValue, targetId: truppId,
            values: AtemschutzActionInput.values(
                action, zeitpunktMs: zeitpunkt, druck: bar, amZiel: amZiel, rueckzug: rueckzug,
                bemerkung: bemerkung, auftrag: auftrag, einsatzziel: einsatzziel
            )
        ))
    }
}

/// "Neuer Trupp" with the suggestions the open app stored.
struct CreateTruppSheet: View {
    @ObservedObject var model: WidgetRequestModel
    let firecallId: String
    let hints: AtemschutzHints

    private enum Field: Hashable { case truppName, feuerwehr, name(Int), einheit }

    @State private var truppName = ""
    @State private var feuerwehr: String
    @State private var names = Array(repeating: "", count: AtemschutzCreateInput.nameFields)
    @State private var einheit: String
    @State private var feuerwehrError: String?
    @State private var namesError: String?
    @FocusState private var focus: Field?

    init(model: WidgetRequestModel, firecallId: String, hints: AtemschutzHints) {
        self.model = model
        self.firecallId = firecallId
        self.hints = hints
        _feuerwehr = State(initialValue: AtemschutzCreateInput.defaultFeuerwehr(hints) ?? "")
        _einheit = State(initialValue: hints.einheit ?? "")
    }

    var body: some View {
        WidgetRequestSheet(
            model: model, title: WidgetText.createTitle, save: .init(title: WidgetText.createSave, perform: submit)
        ) {
            Section {
                TextField(WidgetText.createTruppName, text: $truppName).focused($focus, equals: .truppName)
                field(WidgetText.createFeuerwehr, $feuerwehr, .feuerwehr, hints.feuerwehren)
                FieldError(text: feuerwehrError)
            }
            Section {
                ForEach(names.indices, id: \.self) { index in
                    field(WidgetText.createNames[index], $names[index], .name(index), hints.names)
                        .textInputAutocapitalization(.words)
                    if index == 0 { FieldError(text: namesError) }
                }
            }
            Section {
                // The few units are offered without typing.
                field(WidgetText.createEinheit, $einheit, .einheit, hints.einheiten, minLength: 0)
            }
        }
        .autocorrectionDisabled()
        .onAppear { focus = .name(0) }
    }

    @ViewBuilder
    private func field(
        _ title: String, _ text: Binding<String>, _ field: Field, _ values: [String], minLength: Int = 2
    ) -> some View {
        TextField(title, text: text).focused($focus, equals: field)
        if focus == field {
            ForEach(
                AtemschutzCreateInput.suggestions(values, for: text.wrappedValue, minLength: minLength), id: \.self
            ) { value in
                Button(value) { text.wrappedValue = value }.padding(.leading, 12)
            }
        }
    }

    private func submit() {
        feuerwehrError = nil
        namesError = nil
        switch AtemschutzCreateInput.values(truppName: truppName, feuerwehr: feuerwehr, names: names, einheit: einheit) {
        case .missingFeuerwehr:
            feuerwehrError = WidgetText.createFeuerwehrMissing
            focus = .feuerwehr
        case .missingNames:
            namesError = WidgetText.createNamesMissing
            focus = .name(0)
        case let .ok(values):
            focus = nil
            model.send(WidgetActionRequest(
                type: AtemschutzActionInput.widgetType, firecallId: firecallId, action: AtemschutzCreateInput.action,
                values: values
            ))
        }
    }
}
