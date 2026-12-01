import WebKit
import Capacitor
import SwiftUI

// Shared WKWebView manager — single instance across all tabs to preserve HTML state
final class SharedWebViewManager {
    static let shared = SharedWebViewManager()
    private init() {}
    var bridgeVC: CAPBridgeViewController?
    var webView: WKWebView? { bridgeVC?.webView }
    func setBridge(_ vc: CAPBridgeViewController) {
        bridgeVC = vc
        _ = vc.view // force webView creation
    }
}

// UIViewControllerRepresentable that hosts the shared WKWebView
struct SharedWebViewContainer: UIViewControllerRepresentable {
    let appTab: AppTab
    let isActive: Bool

    func makeUIViewController(context: Context) -> SharedWebViewController {
        SharedWebViewController(appTab: appTab)
    }

    func updateUIViewController(_ uiViewController: SharedWebViewController, context: Context) {
        if isActive {
            uiViewController.attachWebView()
        } else {
            // If this inactive container somehow still holds the webView, release it
            // (the active tab will re-attach shortly)
            if uiViewController.ownsWebView {
                uiViewController.detachWebView()
            }
        }
    }
}

class SharedWebViewController: UIViewController {
    let appTab: AppTab
    var ownsWebView: Bool {
        guard let webView = SharedWebViewManager.shared.webView else { return false }
        return webView.superview == view
    }

    init(appTab: AppTab) {
        self.appTab = appTab
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.systemBackground
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // Only attach if we are the active tab — checked via parent TabView logic
        // We don't auto-attach here; updateUIViewController drives it
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // If we own the webView, keep it filling bounds
        if ownsWebView, let webView = SharedWebViewManager.shared.webView {
            webView.frame = view.bounds
        }
    }

    func attachWebView() {
        guard let webView = SharedWebViewManager.shared.webView else {
            showPlaceholder()
            return
        }
        // Remove any placeholder
        view.subviews.filter { $0 is UILabel }.forEach { $0.removeFromSuperview() }
        if webView.superview != view {
            webView.removeFromSuperview()
            webView.translatesAutoresizingMaskIntoConstraints = false
            // Use frame-based for simplicity inside UIViewController's view
            view.addSubview(webView)
            webView.frame = view.bounds
            webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        }
        webView.isHidden = false
    }

    func detachWebView() {
        // Don't remove if we are active — but this is called only for inactive
        // We just remove from superview; webView will be re-parented to active tab
        if let webView = SharedWebViewManager.shared.webView, webView.superview == view {
            webView.removeFromSuperview()
        }
    }

    private func showPlaceholder() {
        if view.subviews.isEmpty {
            let label = UILabel()
            label.text = "Loading Study Dashboard…"
            label.textAlignment = .center
            label.textColor = .secondaryLabel
            label.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(label)
            NSLayoutConstraint.activate([
                label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                label.centerYAnchor.constraint(equalTo: view.centerYAnchor)
            ])
        }
    }
}
