import WebKit
import Capacitor

// Shared WKWebView manager — ensures a single WKWebView instance across all tabs
// Kumone's approach keeps separate NavigationStacks per tab, but our HTML app
// must preserve localStorage/scroll/form state, so we reuse one WebView.

final class SharedWebViewManager: ObservableObject {
    static let shared = SharedWebViewManager()
    var bridgeVC: CAPBridgeViewController?
    var webView: WKWebView? { bridgeVC?.webView }

    func setBridge(_ vc: CAPBridgeViewController) {
        bridgeVC = vc
        // Ensure webView is loaded
        _ = vc.view
    }
}

// MARK: - UIViewControllerRepresentable that hosts the shared CAPBridgeViewController's view
// Each tab's content is this wrapper; switching tabs re-parents the same WKWebView
// without reload, preserving all JS state.

import SwiftUI

struct SharedWebViewContainer: UIViewControllerRepresentable {
    let tab: AppTab

    func makeUIViewController(context: Context) -> SharedWebViewController {
        SharedWebViewController(tab: tab)
    }

    func updateUIViewController(_ uiViewController: SharedWebViewController, context: Context) {
        // No-op — WebView is shared and lives in SharedWebViewManager
        // When tab changes, the system will call make/update and we ensure
        // the webView is still visible.
        uiViewController.updateTab(tab)
    }
}

class SharedWebViewController: UIViewController {
    let tab: AppTab
   private var hasLaidOut = false

    init(tab: AppTab) {
        self.tab = tab
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.systemBackground
        attachWebViewIfNeeded()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        attachWebViewIfNeeded()
    }

    func updateTab(_ newTab: AppTab) {
        // No reload — JS will handle module switch via __lgShell.go
    }

    private func attachWebViewIfNeeded() {
        guard let webView = SharedWebViewManager.shared.webView else {
            // Fallback placeholder if bridge not ready yet
            if view.subviews.isEmpty {
                let label = UILabel()
                label.text = "Loading Study Dashboard..."
                label.textAlignment = .center
                label.textColor = .secondaryLabel
                label.translatesAutoresizingMaskIntoConstraints = false
                view.addSubview(label)
                NSLayoutConstraint.activate([
                    label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                    label.centerYAnchor.constraint(equalTo: view.centerYAnchor)
                ])
            }
            return
        }

        if webView.superview != view {
            // Remove from previous parent and add to this tab's view
            webView.removeFromSuperview()
            webView.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(webView)
            NSLayoutConstraint.activate([
                webView.topAnchor.constraint(equalTo: view.topAnchor),
                webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
            ])
            // Ensure scrollView insets account for tab bar automatically via safeArea
            webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        }
    }
}
