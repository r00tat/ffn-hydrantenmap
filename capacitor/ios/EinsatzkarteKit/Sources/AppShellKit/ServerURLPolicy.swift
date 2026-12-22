import Foundation

/// Checks the optional server URL from the iOS settings.
///
/// Android rejects a bad value while the user types it. The iOS settings app
/// cannot do that, so the value is checked at every start and thrown away when
/// it is unusable.
public enum ServerURLPolicy {
    /// Same list as `WKAppBoundDomains` in Info.plist. WebKit only enables
    /// service workers and the native bridge on these domains, therefore a
    /// server elsewhere would come up without offline mode and plugins.
    public static let appBoundDomains = ["ffnd.at", "nip.io"]

    /// WebKit treats these hosts as app-bound without an entry in Info.plist.
    private static let localHosts: Set<String> = ["localhost", "127.0.0.1"]

    public enum Verdict: Equatable {
        /// Nothing entered: the production URL applies.
        case unset
        case usable(String)
        case malformed
        /// A valid address, but outside of the app-bound domains.
        case foreignDomain(String)
    }

    public static func evaluate(_ value: String?) -> Verdict {
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if trimmed.isEmpty { return .unset }
        guard isValidHTTPURL(trimmed), let host = URLComponents(string: trimmed)?.host else {
            return .malformed
        }
        return isAppBound(host: host) ? .usable(trimmed) : .foreignDomain(host)
    }

    public static func isValidHTTPURL(_ value: String?) -> Bool {
        guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines),
              let components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = components.host, !host.isEmpty
        else { return false }
        return true
    }

    public static func isAppBound(host: String) -> Bool {
        let host = host.lowercased()
        return localHosts.contains(host) || appBoundDomains.contains { matches(host, domain: $0) }
    }

    /// Every IP address has a name under `nip.io`, so anybody can serve a page
    /// there. In the app it would get the native bridge. Only an app that is
    /// itself pointed at such a development server may open one.
    public static func mayNavigateInApp(host: String, serverHost: String?) -> Bool {
        guard matches(host.lowercased(), domain: "nip.io") else { return true }
        return matches(serverHost?.lowercased() ?? "", domain: "nip.io")
    }

    /// Self-signed certificates are for development servers only. The
    /// production domain is never exempt, whatever the setting says.
    public static func mayAcceptInvalidCertificate(host: String, settingEnabled: Bool) -> Bool {
        let host = host.lowercased()
        return settingEnabled && (localHosts.contains(host) || matches(host, domain: "nip.io"))
    }

    private static func matches(_ host: String, domain: String) -> Bool {
        host == domain || host.hasSuffix("." + domain)
    }
}
