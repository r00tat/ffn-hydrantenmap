import XCTest
@testable import AppShellKit

final class OfflineLoadPolicyTests: XCTestCase {
    private func classify(_ code: Int, domain: String = NSURLErrorDomain, network: Bool) -> OfflineLoadPolicy.ErrorKind {
        OfflineLoadPolicy.classify(NSError(domain: domain, code: code), hasNetwork: network)
    }

    func testNetworkErrorsAreConnectivity() {
        for code in [NSURLErrorNotConnectedToInternet, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost,
                     NSURLErrorTimedOut, NSURLErrorNetworkConnectionLost] {
            XCTAssertEqual(classify(code, network: true), .connectivity)
            XCTAssertEqual(classify(code, network: false), .connectivity)
        }
    }

    func testUnknownErrorIsConnectivityOnlyWithoutNetwork() {
        XCTAssertEqual(classify(NSURLErrorUnknown, network: false), .connectivity)
        XCTAssertEqual(classify(NSURLErrorUnknown, network: true), .other)
    }

    func testConfigurationErrorsKeepTheDialog() {
        for code in [NSURLErrorBadURL, NSURLErrorUnsupportedURL, NSURLErrorServerCertificateUntrusted,
                     NSURLErrorHTTPTooManyRedirects] {
            XCTAssertEqual(classify(code, network: false), .other)
        }
    }

    func testReplacedNavigationsAreNoFailure() {
        XCTAssertEqual(classify(NSURLErrorCancelled, network: true), .ignorable)
        XCTAssertEqual(classify(102, domain: "WebKitErrorDomain", network: true), .ignorable)
        XCTAssertEqual(classify(101, domain: "WebKitErrorDomain", network: true), .other)
    }

    func testProbe() {
        XCTAssertEqual(OfflineLoadPolicy.classifyProbe("app", isLoading: true, probesDone: 0), .pageLoaded)
        XCTAssertEqual(OfflineLoadPolicy.classifyProbe("overlay", isLoading: false, probesDone: 0), .overlay)
        XCTAssertEqual(OfflineLoadPolicy.classifyProbe("other:about:blank", isLoading: true, probesDone: 0), .loading)
        XCTAssertEqual(
            OfflineLoadPolicy.classifyProbe("other:about:blank", isLoading: true, probesDone: OfflineLoadPolicy.maxProbes),
            .errorPage
        )
        XCTAssertEqual(OfflineLoadPolicy.classifyProbe(nil, isLoading: false, probesDone: 0), .errorPage)
    }

    func testNeverAutoReloadsALoadedAppPage() {
        XCTAssertFalse(OfflineLoadPolicy.mayAutoReload("app"))
        XCTAssertTrue(OfflineLoadPolicy.mayAutoReload("overlay"))
        XCTAssertTrue(OfflineLoadPolicy.mayAutoReload(nil))
    }

    func testRecognisesTheServiceWorkerFallback() {
        XCTAssertTrue(OfflineLoadPolicy.isOfflineFallbackResponse(headers: ["x-einsatzkarte-offline-fallback": "1"]))
        XCTAssertFalse(OfflineLoadPolicy.isOfflineFallbackResponse(headers: ["Content-Type": "text/html"]))
    }

    func testOverlayNavigatesToTheFailedURL() {
        let html = OfflineLoadPolicy.overlayHTML(
            title: "Keine Verbindung", message: "…", retryLabel: "Jetzt", url: "https://einsatz.ffnd.at/einsatz/abc")
        XCTAssertTrue(html.contains("window.__ffndOfflineOverlay=true"))
        XCTAssertTrue(html.contains("location.replace(\"https://einsatz.ffnd.at/einsatz/abc\")"))
        XCTAssertFalse(html.contains("location.reload()"))
    }

    func testOverlayEscapesURLAndTexts() {
        let html = OfflineLoadPolicy.overlayHTML(
            title: "<b>", message: "a & b", retryLabel: "\"x\"",
            url: "https://einsatz.ffnd.at/?q=\"</script><script>alert(1)</script>")
        XCTAssertFalse(html.contains("</script><script>alert(1)"))
        XCTAssertTrue(html.contains("&lt;b&gt;"))
        XCTAssertTrue(html.contains("a &amp; b"))
        XCTAssertTrue(html.contains("&quot;x&quot;"))
    }

    /// The marker and header are shared with the web app and Android.
    func testSharedContracts() throws {
        let root = URL(fileURLWithPath: #filePath).pathComponents.dropLast(6).joined(separator: "/").dropFirst()
        let java = try String(
            contentsOfFile: "\(root)/capacitor/android/app/src/main/java/at/ffnd/einsatzkarte/OfflineLoadPolicy.java",
            encoding: .utf8)
        XCTAssertTrue(java.contains(OfflineLoadPolicy.overlayMarker))
        XCTAssertTrue(java.contains(OfflineLoadPolicy.offlineFallbackHeader))
    }
}
