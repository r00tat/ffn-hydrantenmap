import AppShellKit
import Capacitor
import UIKit
import WebKit

/// The web view with the Einsatzkarte. Counterpart of Android's `MainActivity`.
final class ShellViewController: CAPBridgeViewController {
    private var navigationProxy: NavigationDelegateProxy?
    private var recovery: OfflineRecovery?
    private var errorDialogShown = false
    private var webViewReady = false
    private var pendingStartURL: String?

    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        if let override = ShellSettings.consumeServerURLOverride() {
            descriptor.serverURL = override
        }
        return descriptor
    }

    override func capacitorDidLoad() {
        guard let bridge, let webView else { return }
        bridge.registerPluginInstance(AppPermissionsPlugin())
        bridge.registerPluginInstance(RadiacodeNotificationPlugin())
        bridge.registerPluginInstance(GasDetectorPlugin())
        bridge.registerPluginInstance(HomeScreenPlugin())

        recovery = OfflineRecovery(webView: webView)
        if let base = webView.navigationDelegate as? NSObject & WKNavigationDelegate {
            let proxy = NavigationDelegateProxy(base: base, owner: self)
            navigationProxy = proxy
            webView.navigationDelegate = proxy
        }
        ShellNotificationRouter.shared.takeOverFromCapacitor()

        // iOS has no back button; the edge swipe is its counterpart.
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.bounces = true
        webView.scrollView.alwaysBounceVertical = true
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pulledToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webViewReady = true
        if let path = pendingStartURL {
            pendingStartURL = nil
            openStartPath(path)
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if let message = ShellSettings.takeRejectedOverrideMessage() {
            let alert = UIAlertController(title: "Server-URL verworfen", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            present(alert, animated: true)
        }
    }

    /// Opens a page of the app from a quick action, a widget or a notification.
    func openStartPath(_ path: String) {
        guard webViewReady, let bridge else {
            pendingStartURL = path
            return
        }
        guard let url = StartPath.resolve(serverURL: bridge.config.serverURL.absoluteString, path: path) else { return }
        webView?.load(URLRequest(url: url))
    }

    @objc private func pulledToRefresh() {
        recovery?.reload()
    }

    private func showLoadErrorDialog(url: String, details: String) {
        guard !errorDialogShown, presentedViewController == nil else { return }
        errorDialogShown = true
        let alert = UIAlertController(
            title: "Seite konnte nicht geladen werden",
            message: "URL: \(url)\n\n\(details)",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Erneut versuchen", style: .default) { [weak self] _ in
            self?.errorDialogShown = false
            guard let target = URL(string: url) else { return }
            self?.webView?.load(URLRequest(url: target))
        })
        alert.addAction(UIAlertAction(title: "URL ändern", style: .default) { _ in
            if let settings = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(settings)
            }
        })
        alert.addAction(UIAlertAction(title: "Schließen", style: .cancel))
        present(alert, animated: true)
    }
}

extension ShellViewController: MainFrameObserver {
    var serverHost: String? { bridge?.config.serverURL.host }

    func mainFrameStarted() {
        errorDialogShown = false
    }

    func mainFrameFinished() {
        webView?.scrollView.refreshControl?.endRefreshing()
        recovery?.finished()
    }

    func mainFrameFailed(_ error: NSError) {
        webView?.scrollView.refreshControl?.endRefreshing()
        let kind = OfflineLoadPolicy.classify(error, hasNetwork: recovery?.hasNetwork ?? true)
        guard kind != .ignorable else { return }
        CrashReporter.log("main frame error \(error.domain) \(error.code)")
        let url = (error.userInfo[NSURLErrorFailingURLErrorKey] as? URL) ?? webView?.url ?? bridge?.config.serverURL
        guard let url else { return }
        if kind == .connectivity {
            recovery?.failed(url: url)
        } else {
            showLoadErrorDialog(url: url.absoluteString, details: "\(error.localizedDescription) (Code \(error.code))")
        }
    }

    func mainFrameResponded(_ response: HTTPURLResponse) {
        guard response.statusCode >= 400,
              !OfflineLoadPolicy.isOfflineFallbackResponse(headers: response.allHeaderFields) else { return }
        showLoadErrorDialog(url: response.url?.absoluteString ?? "", details: "HTTP \(response.statusCode)")
    }

    func webContentProcessTerminated() {
        CrashReporter.record("web content process terminated")
    }

    func acceptsInvalidCertificate(host: String) -> Bool {
        ServerURLPolicy.mayAcceptInvalidCertificate(
            host: host, settingEnabled: ShellSettings.allowInsecureCertificates)
    }
}
