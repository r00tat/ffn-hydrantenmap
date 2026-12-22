import FirebaseCore
import FirebaseCrashlytics
import Foundation

/// Crashlytics behind one guard: without a configured Firebase app every call
/// into it would crash instead of report.
enum CrashReporter {
    static func log(_ message: String) {
        guard FirebaseApp.app() != nil else { return }
        Crashlytics.crashlytics().log(message)
    }

    static func record(_ reason: String) {
        guard FirebaseApp.app() != nil else { return }
        Crashlytics.crashlytics().record(
            error: NSError(domain: "at.ffnd.einsatzkarte.shell", code: 1, userInfo: [NSLocalizedDescriptionKey: reason])
        )
    }
}
