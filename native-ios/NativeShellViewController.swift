import UIKit
import SwiftUI
import WebKit
import Capacitor

// MARK: - Native Shell with iOS 26+ System TabView (Kumone-style)
// Architecture inspired by Kumone v0.3.38 IOSMainWindow:
// - iOS 26+: native TabView with system Liquid Glass (no custom capsule)
// - < iOS 26: fallback to custom GlassTabBar
// - Single WKWebView instance reused across all tabs (no reload on switch)

class NativeShellViewController: UIViewController, WKScriptMessageHandler {

    private let bridgeVC = CAPBridgeViewController()
    private var hostingController: UIHostingController<NativeTabView>?
    private let navState = NativeNavState()
    private var hasRegisteredHandler = false

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.systemBackground

        // ---- 1. Embed Capacitor bridge as full-screen background ----
        // This hosts the WKWebView with all plugins. It stays alive for the app lifetime.
        // Switching tabs does NOT recreate it — we just notify JS to change modules.
        addChild(bridgeVC)
        view.addSubview(bridgeVC.view)
        bridgeVC.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            bridgeVC.view.topAnchor.constraint(equalTo: view.topAnchor),
            bridgeVC.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bridgeVC.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bridgeVC.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        bridgeVC.didMove(toParent: self)
        _ = bridgeVC.view // force load

        // ---- 2. Overlay native TabView (transparent, tab bar at bottom) ----
        // The TabView's content is Color.clear so the WebView behind shows through.
        // The system renders the tab bar with Liquid Glass automatically on iOS 26.
        let tabView = NativeTabView(state: navState, onSelect: { [weak self] tab in
            self?.handleTabSelection(tab)
        })
        let hosting = UIHostingController(rootView: tabView)
        hosting.view.backgroundColor = .clear
        hosting.view.translatesAutoresizingMaskIntoConstraints = false
        hosting.view.isOpaque = false
        addChild(hosting)
        view.addSubview(hosting.view)
        NSLayoutConstraint.activate([
            hosting.view.topAnchor.constraint(equalTo: view.topAnchor),
            hosting.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            hosting.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hosting.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        hosting.didMove(toParent: self)
        self.hostingController = hosting
        view.bringSubviewToFront(hosting.view)

        // ---- 3. Bridge setup (JS -> Native) ----
        setupWebViewBridge()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in self?.setupWebViewBridge() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.setupWebViewBridge() }

        // ---- 4. Keyboard observers (for legacy fallback) ----
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillShow(_:)), name: UIResponder.keyboardWillShowNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillHide(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillChangeFrame(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    }

    // MARK: - WebView bridge (JS -> Native)

    private func setupWebViewBridge() {
        guard let webView = bridgeVC.webView else {
            print("[NativeShell] webView not ready yet")
            return
        }
        if hasRegisteredHandler { return }
        let controller = webView.configuration.userContentController
        controller.add(self, name: "nativeNav")
        hasRegisteredHandler = true
        print("[NativeShell] registered nativeNav handler")

        // Mark native shell for CSS and sync initial state
        let js = """
        (function(){
          try{
            document.documentElement.setAttribute('data-native-shell','true');
            document.documentElement.classList.add('native-shell');
            document.documentElement.style.setProperty('--native-tab-bar-inset', '88px');
            setTimeout(function(){
              try{ if(window.__lgShell && window.__lgShell.sync) window.__lgShell.sync(); }catch(e){}
            }, 400);
          }catch(e){}
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - Tab selection (Native -> JS)

    private func handleTabSelection(_ tab: AppTab) {
        // All navigation is single source of truth in JS: __lgShell.go(group)
        // That handles: same-tab scroll-to-top, Study keeps subject, Practice/Planner keep last subpage
        let group = tab.jsGroup
        let escaped = group.replacingOccurrences(of: "'", with: "\\'")
        let js = "window.__lgShell && window.__lgShell.go && window.__lgShell.go('\(escaped)')"
        bridgeVC.webView?.evaluateJavaScript(js) { [weak self] _, error in
            if let error = error {
                print("[NativeShell] go('\(group)') error: \(error)")
                // Fallback direct calls
                let fallback: String
                switch tab {
                case .home: fallback = "typeof switchModule==='function' && switchModule('home')"
                case .study: fallback = "typeof switchStudyResource==='function' && switchStudyResource()"
                case .practice: fallback = "try{ if(window.__lgShell && window.__lgShell.go) window.__lgShell.go('practice'); else switchModule('quiz'); }catch(e){switchModule('quiz')}"
                case .planner: fallback = "try{ if(window.__lgShell && window.__lgShell.go) window.__lgShell.go('planner'); else switchModule('study_calendar'); }catch(e){switchModule('study_calendar')}"
                }
                self?.bridgeVC.webView?.evaluateJavaScript(fallback, completionHandler: nil)
            }
        }
    }

    // MARK: - WKScriptMessageHandler (JS -> Native)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "nativeNav" else { return }
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        if type == "navSync" {
            let group = body["group"] as? String
            DispatchQueue.main.async {
                if let g = group, let tab = AppTab.from(group: g), self.navState.selected != tab {
                    SwiftUI.withAnimation(.spring(response: 0.36, dampingFraction: 0.84)) {
                        self.navState.selected = tab
                    }
                }
            }
        } else if type == "sidebarSync" {
            let collapsed = body["collapsed"] as? Bool ?? true
            let isMobile = body["isMobile"] as? Bool ?? true
            DispatchQueue.main.async {
                let offset: CGFloat
                if isMobile { offset = 0 }
                else if collapsed { offset = 0 }
                else { offset = 120 }
                if self.navState.sidebarOffset != offset {
                    SwiftUI.withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        self.navState.sidebarOffset = offset
                    }
                }
            }
        } else if type == "log" {
            print("[NativeShell][JS] \(body)")
        }
    }

    // MARK: - Keyboard handling (only affects legacy fallback bar)

    @objc private func keyboardWillShow(_ notification: Notification) {
        DispatchQueue.main.async {
            SwiftUI.withAnimation(.easeInOut(duration: 0.25)) { self.navState.isKeyboardVisible = true }
        }
    }

    @objc private func keyboardWillHide(_ notification: Notification) {
        DispatchQueue.main.async {
            SwiftUI.withAnimation(.easeInOut(duration: 0.25)) { self.navState.isKeyboardVisible = false }
        }
    }

    @objc private func keyboardWillChangeFrame(_ notification: Notification) {
        if let frame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect {
            let screenH = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen.bounds.height }.first ?? 812
            let isVisible = frame.origin.y < screenH - 10
            if isVisible != navState.isKeyboardVisible {
                DispatchQueue.main.async {
                    SwiftUI.withAnimation(.easeInOut(duration: 0.25)) { self.navState.isKeyboardVisible = isVisible }
                }
            }
        }
    }

    // MARK: - Forward traits to bridge

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { bridgeVC.supportedInterfaceOrientations }
    override var preferredStatusBarStyle: UIStatusBarStyle { bridgeVC.preferredStatusBarStyle }
    override var prefersStatusBarHidden: Bool { bridgeVC.prefersStatusBarHidden }
    override var prefersHomeIndicatorAutoHidden: Bool { false }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        bridgeVC.viewWillTransition(to: size, with: coordinator)
    }
}
