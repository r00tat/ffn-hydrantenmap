import Foundation

/// The queue that owns the state of both measurement services, the recorders
/// and the location consumers. Nothing on it may block; Bluetooth requests that
/// wait for an answer run on worker queues and report back here.
enum MeasurementQueue {
    static let shared = DispatchQueue(label: "at.ffnd.einsatzkarte.measurement", qos: .userInitiated)
}

/// Settings of @capacitor/preferences, shared with `devicePreference.ts`.
enum WebPreferences {
    /// The app must not reconnect on the next start after the user disconnected
    /// from the notification, even if no page is alive to store that.
    static func disableAutoConnect(_ device: String) {
        UserDefaults.standard.set("false", forKey: "CapacitorStorage.\(device).autoConnect")
    }
}
