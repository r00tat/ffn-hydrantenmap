import AppIntents
import Foundation

/// Actions of the widget buttons without input.
public enum WidgetIntentAction: Equatable, Sendable {
    case refreshEinsatz
    case bereit(firecallId: String, truppId: String)
    case quickAssign(firecallId: String, personId: String, vehicleId: String)
    case propose
    case refreshZusagen
}

/// Connects the intents, which both targets have to know, with the app, which
/// alone can execute them.
@MainActor
public enum WidgetIntentBridge {
    public static var handler: ((WidgetIntentAction) async -> Void)?

    /// Returns when the action is finished: WidgetKit reloads the timeline
    /// right afterwards and should then find the new state.
    static func perform(_ action: WidgetIntentAction) async {
        // On a cold start the intent can run before the app has set the handler.
        for _ in 0..<50 where handler == nil {
            try? await Task.sleep(for: .milliseconds(100))
        }
        await handler?(action)
    }
}

/// Makes the intents of this package visible to the targets that link it.
public struct HomeScreenKitPackage: AppIntentsPackage {}

// Saving goes through the web app, and iOS suspends the web view as soon as the
// app leaves the foreground. An intent in the background would therefore run
// into the 4 s timeout almost every time. `openAppWhenRun` makes the system
// open the app and run `perform` there instead of in the extension.

public struct QuickAssignIntent: AppIntent {
    public static let title: LocalizedStringResource = "Zusage einteilen"
    public static let isDiscoverable = false
    public static let openAppWhenRun = true

    @Parameter(title: "Einsatz") public var firecallId: String
    @Parameter(title: "Person") public var personId: String
    @Parameter(title: "Fahrzeug") public var vehicleId: String

    public init() {}

    public init(firecallId: String, personId: String, vehicleId: String) {
        self.firecallId = firecallId
        self.personId = personId
        self.vehicleId = vehicleId
    }

    public func perform() async throws -> some IntentResult {
        await WidgetIntentBridge.perform(.quickAssign(firecallId: firecallId, personId: personId, vehicleId: vehicleId))
        return .result()
    }
}

public struct ProposeCrewIntent: AppIntent {
    public static let title: LocalizedStringResource = "Vorschlag"
    public static let isDiscoverable = false
    public static let openAppWhenRun = true

    public init() {}

    public func perform() async throws -> some IntentResult {
        await WidgetIntentBridge.perform(.propose)
        return .result()
    }
}

public struct RefreshZusagenIntent: AppIntent {
    public static let title: LocalizedStringResource = "Aktualisieren"
    public static let isDiscoverable = false
    public static let openAppWhenRun = true

    public init() {}

    public func perform() async throws -> some IntentResult {
        await WidgetIntentBridge.perform(.refreshZusagen)
        return .result()
    }
}

public struct TruppReadyIntent: AppIntent {
    public static let title: LocalizedStringResource = "Wieder bereit"
    public static let isDiscoverable = false
    public static let openAppWhenRun = true

    @Parameter(title: "Einsatz") public var firecallId: String
    @Parameter(title: "Trupp") public var truppId: String

    public init() {}

    public init(firecallId: String, truppId: String) {
        self.firecallId = firecallId
        self.truppId = truppId
    }

    public func perform() async throws -> some IntentResult {
        await WidgetIntentBridge.perform(.bereit(firecallId: firecallId, truppId: truppId))
        return .result()
    }
}

/// Reads Firestore natively and needs no web view, so the app stays in the
/// background. `ForegroundContinuableIntent` makes the system run it in the
/// process of the app; the extension has no Firebase.
public struct RefreshEinsatzIntent: AppIntent {
    public static let title: LocalizedStringResource = "Aktualisieren"
    public static let isDiscoverable = false

    public init() {}

    public func perform() async throws -> some IntentResult {
        await WidgetIntentBridge.perform(.refreshEinsatz)
        return .result()
    }
}

@available(*, deprecated, message: "Needed for iOS 17 to 25; `allowedExecutionTargets` replaces it from iOS 27 on")
@available(iOSApplicationExtension, unavailable)
@available(macOSApplicationExtension, unavailable)
extension RefreshEinsatzIntent: ForegroundContinuableIntent {}

#if compiler(>=6.4)
@available(iOS 27.0, macOS 27.0, *)
extension RefreshEinsatzIntent {
    public static var allowedExecutionTargets: IntentExecutionTargets { .main }
}
#endif
