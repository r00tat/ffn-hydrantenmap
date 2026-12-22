import AppShellKit
import UIKit
import WebKit

/// Sits in front of Capacitor's navigation delegate, which the bridge creates
/// itself and which therefore cannot be subclassed. Everything not handled here
/// reaches Capacitor unchanged through message forwarding.
final class NavigationDelegateProxy: NSObject, WKNavigationDelegate {
    private let base: NSObject & WKNavigationDelegate
    private weak var owner: MainFrameObserver?

    init(base: NSObject & WKNavigationDelegate, owner: MainFrameObserver) {
        self.base = base
        self.owner = owner
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || base.responds(to: selector)
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        base.responds(to: selector) ? base : super.forwardingTarget(for: selector)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if let url = navigationAction.request.url, let host = url.host,
           !ServerURLPolicy.mayNavigateInApp(host: host, serverHost: owner?.serverHost) {
            decisionHandler(.cancel)
            if navigationAction.targetFrame?.isMainFrame != false { UIApplication.shared.open(url) }
            return
        }
        guard base.webView?(
            webView, decidePolicyFor: navigationAction, decisionHandler: decisionHandler
        ) != nil else { return decisionHandler(.allow) }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        base.webView?(webView, didStartProvisionalNavigation: navigation)
        owner?.mainFrameStarted()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        base.webView?(webView, didFinish: navigation)
        owner?.mainFrameFinished()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        base.webView?(webView, didFail: navigation, withError: error)
        owner?.mainFrameFailed(error as NSError)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        base.webView?(webView, didFailProvisionalNavigation: navigation, withError: error)
        owner?.mainFrameFailed(error as NSError)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if navigationResponse.isForMainFrame, let response = navigationResponse.response as? HTTPURLResponse {
            owner?.mainFrameResponded(response)
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        owner?.webContentProcessTerminated()
        // Capacitor resets the bridge and reloads the page.
        base.webViewWebContentProcessDidTerminate?(webView)
    }

    func webView(
        _ webView: WKWebView,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping @MainActor (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
           let trust = challenge.protectionSpace.serverTrust,
           owner?.acceptsInvalidCertificate(host: challenge.protectionSpace.host) == true {
            completionHandler(.useCredential, URLCredential(trust: trust))
            return
        }
        completionHandler(.performDefaultHandling, nil)
    }
}

protocol MainFrameObserver: AnyObject {
    var serverHost: String? { get }
    func mainFrameStarted()
    func mainFrameFinished()
    func mainFrameFailed(_ error: NSError)
    func mainFrameResponded(_ response: HTTPURLResponse)
    func webContentProcessTerminated()
    func acceptsInvalidCertificate(host: String) -> Bool
}
