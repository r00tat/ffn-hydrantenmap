import Foundation

/// Decisions of the app shell when the main page does not load. Counterpart of
/// `OfflineLoadPolicy.java`.
///
/// A failed navigation does not always leave an empty web view: WebKit keeps
/// the previous page when a provisional navigation fails. So before the overlay
/// replaces anything, `probeScript` checks what is actually on screen.
public enum OfflineLoadPolicy {
    /// Unlike Chromium, WebKit does not race the network request against the
    /// service worker, so a short wait for the navigation to settle is enough.
    public static let probeDelay: TimeInterval = 0.3
    public static let probeInterval: TimeInterval = 1
    public static let maxProbes = 10
    /// First automatic retry from the overlay, now with a running service worker.
    public static let firstRetryDelay: TimeInterval = 2
    /// Retry with a working network when the server itself did not answer.
    public static let connectedRetryInterval: TimeInterval = 30

    public static let overlayMarker = "__ffndOfflineOverlay"
    /// `OFFLINE_FALLBACK_HEADER` in `src/worker/appShell.ts`.
    public static let offlineFallbackHeader = "X-Einsatzkarte-Offline-Fallback"

    /// Returns `overlay`, `app` (a page of the app or the built-in offline page
    /// of the service worker) or `other:<address>`.
    public static let probeScript = """
    (function(){try{\
    if(window.\(overlayMarker))return 'overlay';\
    if(document.querySelector('script[src*="/_next/"],meta[name="einsatzkarte-offline"]'))return 'app';\
    return 'other:'+location.href;\
    }catch(e){return 'error';}})()
    """

    public enum ErrorKind: Equatable {
        /// Not a failure: a newer navigation took over, or a link was handed to
        /// another app.
        case ignorable
        /// No connection: overlay with automatic retry.
        case connectivity
        /// Anything else: dialog with "URL ändern".
        case other
    }

    public static func classify(_ error: NSError, hasNetwork: Bool) -> ErrorKind {
        // 102: frame load interrupted by a policy decision, 204: handled elsewhere.
        if error.domain == "WebKitErrorDomain" {
            return [102, 204].contains(error.code) ? .ignorable : .other
        }
        guard error.domain == NSURLErrorDomain else { return .other }
        switch error.code {
        case NSURLErrorCancelled:
            return .ignorable
        case NSURLErrorNotConnectedToInternet,
             NSURLErrorNetworkConnectionLost,
             NSURLErrorCannotFindHost,
             NSURLErrorCannotConnectToHost,
             NSURLErrorDNSLookupFailed,
             NSURLErrorTimedOut,
             NSURLErrorResourceUnavailable,
             NSURLErrorInternationalRoamingOff,
             NSURLErrorCallIsActive,
             NSURLErrorDataNotAllowed:
            return .connectivity
        case NSURLErrorUnknown, NSURLErrorBadServerResponse, NSURLErrorSecureConnectionFailed:
            return hasNetwork ? .other : .connectivity
        default:
            return .other
        }
    }

    public enum ProbeOutcome: Equatable {
        case pageLoaded, overlay, loading, errorPage
    }

    public static func classifyProbe(_ result: String?, isLoading: Bool, probesDone: Int) -> ProbeOutcome {
        if result == "overlay" { return .overlay }
        if result == "app" { return .pageLoaded }
        return isLoading && probesDone < maxProbes ? .loading : .errorPage
    }

    /// Never reload automatically over a page of the app: its state would be lost.
    public static func mayAutoReload(_ result: String?) -> Bool {
        result != "app"
    }

    public static func isOfflineFallbackResponse(headers: [AnyHashable: Any]) -> Bool {
        headers.contains { key, value in
            (key as? String)?.caseInsensitiveCompare(offlineFallbackHeader) == .orderedSame
                && (value as? String) == "1"
        }
    }

    /// "Erneut versuchen" navigates to the failed address; `location.reload()`
    /// would only reload the overlay itself.
    public static func overlayHTML(title: String, message: String, retryLabel: String, url: String) -> String {
        """
        <!DOCTYPE html><html><head><meta charset="utf-8">\
        <meta name="viewport" content="width=device-width,initial-scale=1">\
        <style>body{font-family:system-ui,-apple-system,sans-serif;\
        background:#111;color:#eee;display:flex;flex-direction:column;\
        align-items:center;justify-content:center;height:100vh;margin:0;\
        padding:16px;box-sizing:border-box;text-align:center}\
        h1{font-size:20px;margin:0 0 8px}\
        p{margin:0 0 24px;opacity:.8}\
        button{background:#d32f2f;color:#fff;border:0;border-radius:8px;\
        padding:12px 24px;font-size:16px}</style>\
        <script>window.\(overlayMarker)=true;\
        function retry(){location.replace(\(jsString(url)))}</script>\
        </head><body>\
        <h1>\(escapeHTML(title))</h1>\
        <p>\(escapeHTML(message))</p>\
        <button onclick="retry()">\(escapeHTML(retryLabel))</button>\
        </body></html>
        """
    }

    /// JavaScript string literal, safe inside a `<script>` element.
    static func jsString(_ value: String) -> String {
        var out = "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "<", ">", "&", "\u{2028}", "\u{2029}":
                out += String(format: "\\u%04x", scalar.value)
            default:
                if scalar.value < 0x20 {
                    out += String(format: "\\u%04x", scalar.value)
                } else {
                    out.unicodeScalars.append(scalar)
                }
            }
        }
        return out + "\""
    }

    static func escapeHTML(_ value: String) -> String {
        value
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "'", with: "&#39;")
    }
}
