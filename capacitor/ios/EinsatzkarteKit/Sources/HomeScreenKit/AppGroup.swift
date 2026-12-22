import Foundation

/// Storage shared by the app and the widget extension.
public enum AppGroup {
    public static let identifier = "group.at.ffnd.einsatzkarte"

    /// Falls back to the standard defaults when the entitlement is missing
    /// (unsigned builds), so the app keeps working without its widgets.
    public static var defaults: UserDefaults {
        UserDefaults(suiteName: identifier) ?? .standard
    }
}

/// `kind` of the widgets. The two data widgets use the type names of the
/// server registration (`WIDGET_TYPES` in src/common/widgetPush.ts).
public enum WidgetKind {
    public static let einsatz = "einsatz"
    public static let quickLaunch = "quickLaunch"
    public static let atemschutz = "atemschutz"
    public static let zusagen = "zusagen"

    /// Types the server sends push messages for.
    public static let dataKinds = [atemschutz, zusagen]
}

/// Pages of the web app the widgets open.
public enum WidgetPath {
    public static let map = "/map"
    public static let diary = "/tagebuch?start=diary"
    public static let assistant = "/map?start=assistant"
    public static let einteilung = "/einteilung"
    public static let ueberwachung = "/atemschutzueberwachung"
    public static let einsaetze = "/einsaetze"
}

/// Serializes read-modify-write on the stores within one process (push
/// handler, plugin). The extension only reads.
enum StoreLock {
    private static let lock = NSRecursiveLock()

    static func sync<T>(_ body: () throws -> T) rethrows -> T {
        lock.lock()
        defer { lock.unlock() }
        return try body()
    }
}
