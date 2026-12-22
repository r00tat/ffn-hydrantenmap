import AppShellKit
import Foundation

/// Values of the app's page in the iOS settings (`Settings.bundle`).
/// The keys are the same as in the Android preferences.
enum ShellSettings {
    static let serverURLKey = "server_url_override"
    static let allowInsecureKey = "allow_insecure_ssl"

    static var allowInsecureCertificates: Bool {
        UserDefaults.standard.bool(forKey: allowInsecureKey)
    }

    /// Message for the user when the last start dropped an unusable server URL.
    private(set) static var rejectedOverrideMessage: String?

    /// The server URL from the settings, or `nil` for the production URL. An
    /// unusable value is removed, so the next start is clean.
    static func consumeServerURLOverride() -> String? {
        let value = UserDefaults.standard.string(forKey: serverURLKey)
        switch ServerURLPolicy.evaluate(value) {
        case .unset:
            return nil
        case let .usable(url):
            return url
        case .malformed:
            reject("„\(value ?? "")“ ist keine gültige Adresse. Bitte vollständig inkl. https:// eingeben.")
        case let .foreignDomain(host):
            let domains = ServerURLPolicy.appBoundDomains.joined(separator: ", ")
            reject("„\(host)“ ist in der iOS-App nicht erlaubt. Möglich sind Adressen unter \(domains).")
        }
        return nil
    }

    static func takeRejectedOverrideMessage() -> String? {
        defer { rejectedOverrideMessage = nil }
        return rejectedOverrideMessage
    }

    private static func reject(_ reason: String) {
        rejectedOverrideMessage = reason + "\n\nDie Einsatzkarte verwendet die Produktions-URL."
        UserDefaults.standard.removeObject(forKey: serverURLKey)
    }
}
