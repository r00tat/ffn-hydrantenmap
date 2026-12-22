import AppShellKit
import Network
import WebKit

/// Overlay and automatic retries when the main page does not load. Mirrors the
/// state machine of Android's `MainActivity`, see docs/offline-modus.md.
final class OfflineRecovery {
    private unowned let webView: WKWebView
    private let monitor = NWPathMonitor()
    private var probe: DispatchWorkItem?
    private var retry: DispatchWorkItem?

    /// Address of the main page that failed on the network, otherwise `nil`.
    private var failedURL: URL?
    private var probesDone = 0
    private var loadingOverlay = false
    private var overlayVisible = false
    private var firstRetryDone = false
    private(set) var hasNetwork = true

    init(webView: WKWebView) {
        self.webView = webView
        monitor.pathUpdateHandler = { [weak self] path in
            self?.networkChanged(connected: path.status == .satisfied)
        }
        monitor.start(queue: .main)
    }

    deinit {
        monitor.cancel()
        probe?.cancel()
        retry?.cancel()
    }

    func failed(url: URL) {
        failedURL = url
        probesDone = 0
        scheduleProbe(after: OfflineLoadPolicy.probeDelay)
    }

    func finished() {
        if loadingOverlay {
            loadingOverlay = false
            overlayVisible = true
        } else {
            reset()
        }
    }

    /// Pull to refresh: a plain reload would only reload the overlay itself.
    func reload() {
        if overlayVisible, failedURL != nil {
            loadFailedURL()
        } else {
            webView.reload()
        }
    }

    private func reset() {
        failedURL = nil
        overlayVisible = false
        firstRetryDone = false
        probesDone = 0
        probe?.cancel()
        retry?.cancel()
    }

    private func networkChanged(connected: Bool) {
        hasNetwork = connected
        if connected, overlayVisible, failedURL != nil { reloadIfNoAppPage() }
    }

    private func scheduleProbe(after delay: TimeInterval) {
        probe?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.runProbe() }
        probe = item
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: item)
    }

    private func readPage(_ completion: @escaping (String?) -> Void) {
        webView.evaluateJavaScript(OfflineLoadPolicy.probeScript) { result, _ in
            completion(result as? String)
        }
    }

    private func runProbe() {
        readPage { [weak self] result in
            guard let self, self.failedURL != nil else { return }
            switch OfflineLoadPolicy.classifyProbe(result, isLoading: self.webView.isLoading, probesDone: self.probesDone) {
            case .pageLoaded:
                self.reset()
            case .loading:
                self.probesDone += 1
                self.scheduleProbe(after: OfflineLoadPolicy.probeInterval)
            case .errorPage:
                self.showOverlay()
            case .overlay:
                self.overlayVisible = true
                self.scheduleRetry()
            }
        }
    }

    private func showOverlay() {
        guard let failedURL else { return }
        loadingOverlay = true
        webView.loadHTMLString(
            OfflineLoadPolicy.overlayHTML(
                title: "Keine Verbindung",
                message: "Einsatzkarte wartet auf Netzwerk…",
                retryLabel: "Jetzt erneut versuchen",
                url: failedURL.absoluteString
            ),
            baseURL: failedURL
        )
        scheduleRetry()
    }

    private func scheduleRetry() {
        retry?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.retryFailedLoad() }
        retry = item
        let delay = firstRetryDone ? OfflineLoadPolicy.connectedRetryInterval : OfflineLoadPolicy.firstRetryDelay
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: item)
    }

    private func retryFailedLoad() {
        guard failedURL != nil, overlayVisible || loadingOverlay else { return }
        if firstRetryDone, !hasNetwork {
            // The network monitor reports back; no blind attempts meanwhile.
            scheduleRetry()
            return
        }
        reloadIfNoAppPage()
    }

    private func reloadIfNoAppPage() {
        readPage { [weak self] result in
            guard let self, self.failedURL != nil else { return }
            if OfflineLoadPolicy.mayAutoReload(result) {
                self.loadFailedURL()
            } else {
                self.reset()
            }
        }
    }

    private func loadFailedURL() {
        guard let failedURL else { return }
        firstRetryDone = true
        overlayVisible = false
        loadingOverlay = false
        retry?.cancel()
        webView.load(URLRequest(url: failedURL))
    }
}
