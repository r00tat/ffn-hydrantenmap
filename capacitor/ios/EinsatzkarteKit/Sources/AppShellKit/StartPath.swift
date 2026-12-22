import Foundation

/// Start path of a quick action or widget (for example `/einteilung`).
///
/// Only the path travels, not the whole address: the server URL may be
/// overridden in the settings. A path of the server URL itself is dropped.
public enum StartPath {
    /// The full address, or `nil` when path or server URL are unusable. A path
    /// starting with `//` or `/\` would be a foreign address in the browser.
    public static func resolve(serverURL: String?, path: String?) -> URL? {
        guard let path, path.hasPrefix("/"), !path.hasPrefix("//"), !path.hasPrefix("/\\"),
              let serverURL = serverURL?.trimmingCharacters(in: .whitespacesAndNewlines),
              ServerURLPolicy.isValidHTTPURL(serverURL),
              let server = URLComponents(string: serverURL),
              let scheme = server.scheme, let host = server.host
        else { return nil }
        let port = server.port.map { ":\($0)" } ?? ""
        return URL(string: "\(scheme)://\(host)\(port)\(path)")
    }
}
