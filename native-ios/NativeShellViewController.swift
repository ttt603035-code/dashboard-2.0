import UIKit
import SwiftUI
import WebKit
import Capacitor

// Container that hosts Capacitor WebView + SwiftUI Liquid Glass bottom nav
class NativeShellViewController: UIViewController, WKScriptMessageHandler {

    private let bridgeVC = CAPBridgeViewController()
    private var hostingController: UIHostingController<NativeGlassTabBar>?
    private let navState = NativeNavState()
    private var barHeightConstraint: NSLayoutConstraint?
    private var containerView: UIView?

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.systemBackground

        // ---- 1. Embed Capacitor bridge as child ----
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

        // Ensure bridge view loads so webView exists
        // Force loadView if needed
        _ = bridgeVC.view

        // ---- 2. Create bottom bar container (only bottom strip, not full screen) ----
        let container = UIView()
        container.backgroundColor = .clear
        container.translatesAutoresizingMaskIntoConstraints = false
        container.isOpaque = false
        // Allow interaction inside container (buttons), but container itself is clear
        view.addSubview(container)
        self.containerView = container

        // Height will be updated when safe area changes
        let height = barContainerHeight()
        let hConstraint = container.heightAnchor.constraint(equalToConstant: height)
        hConstraint.priority = .defaultHigh
        self.barHeightConstraint = hConstraint

        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            container.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            hConstraint
        ])

        // ---- 3. SwiftUI hosting controller inside container ----
        let tabBar = NativeGlassTabBar(state: navState, onSelect: { [weak self] group in
            self?.handleTabSelection(group)
        })
        let hosting = UIHostingController(rootView: tabBar)
        hosting.view.backgroundColor = .clear
        hosting.view.translatesAutoresizingMaskIntoConstraints = false
        hosting.view.isOpaque = false
        // hosting view should fill container
        addChild(hosting)
        container.addSubview(hosting.view)
        NSLayoutConstraint.activate([
            hosting.view.topAnchor.constraint(equalTo: container.topAnchor),
            hosting.view.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            hosting.view.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            hosting.view.bottomAnchor.constraint(equalTo: container.bottomAnchor)
        ])
        hosting.didMove(toParent: self)
        self.hostingController = hosting

        // Ensure container is on top of webView
        view.bringSubviewToFront(container)

        // ---- 4. Bridge setup (try now and shortly after) ----
        setupWebViewBridge()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
            self?.setupWebViewBridge()
        }
        // Also retry after 1.5s for slow loads
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            self?.setupWebViewBridge()
        }

        // ---- 5. Keyboard observers ----
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillShow(_:)), name: UIResponder.keyboardWillShowNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillHide(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillChangeFrame(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)

        // Ensure view respects safe area changes
        // Update height when insets change
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        updateBarHeight()
    }

    private func barContainerHeight() -> CGFloat {
        let bottom = view.safeAreaInsets.bottom
        // 62 (pill) + 10 gap + safeBottom + 16 outer padding approximated
        // Container holds bottom padding inside SwiftUI, so just need enough to show bar
        // Use 62 + 10 + bottom + 16 = 88 + bottom
        // Use minimal 76 for iPhone SE (bottom 0)
        return 62 + 10 + max(bottom, 0) + 16
    }

    private func updateBarHeight() {
        let newHeight = barContainerHeight()
        if barHeightConstraint?.constant != newHeight {
            barHeightConstraint?.constant = newHeight
            // animate with next layout pass
            UIView.animate(withDuration: 0.25) {
                self.view.layoutIfNeeded()
            }
        }
    }

    // MARK: - WebView bridge
    private var hasRegisteredHandler = false

    private func setupWebViewBridge() {
        guard let webView = bridgeVC.webView else {
            // WebView not ready yet; retry
            print("[NativeShell] webView not ready yet")
            return
        }
        if hasRegisteredHandler { return }
        let controller = webView.configuration.userContentController
        // Remove previous to avoid duplicate if called multiple times (safe if not exists -> no throw)
        // WKUserContentController remove is available iOS 11+
        // We skip removal because adding duplicate name causes exception.
        // Check flag first.
        controller.add(self, name: "nativeNav")
        hasRegisteredHandler = true
        print("[NativeShell] registered nativeNav message handler")

        // Inject helper to ensure JS posts ready? The JS sync will handle posting.
        // Also we can evaluate JS to confirm native mode is active (sets attribute)
        let jsCheck = """
        (function(){
          try{
            document.documentElement.setAttribute('data-native-shell','true');
            document.documentElement.classList.add('native-shell');
            // Notify native of current state after a short delay (allow appState to init)
            setTimeout(function(){
              try{
                var cur=null,g=null;
                try{cur=appState.currentModule}catch(e){}
                try{
                  if(window.__lgShell && window.__lgShell.sync) window.__lgShell.sync();
                }catch(e){}
                // trigger sync post to native if handler exists
              }catch(e){}
            }, 400);
          }catch(e){}
        })();
        """
        webView.evaluateJavaScript(jsCheck, completionHandler: nil)
    }

    // MARK: - Tab selection -> JS
    private func handleTabSelection(_ group: String) {
        // All navigation goes through the single source of truth in JS: __lgShell.go()
        // That function implements: same-tab scrollToTop, Study keeps subject, Practice/Planner keep last subpage
        let escaped = group.replacingOccurrences(of: "'", with: "\\'")
        let js = "window.__lgShell && window.__lgShell.go && window.__lgShell.go('\(escaped)')"
        bridgeVC.webView?.evaluateJavaScript(js) { result, error in
            if let error = error {
                print("[NativeShell] go('\(group)') error: \(error)")
                // Fallback direct calls (should rarely happen)
                let fallbackJS: String
                switch group {
                case "home":
                    fallbackJS = "typeof switchModule==='function' && switchModule('home')"
                case "study":
                    fallbackJS = "typeof switchStudyResource==='function' && switchStudyResource()"
                case "practice":
                    // use last practice or quiz
                    fallbackJS = "try{ if(window.__lgShell && window.__lgShell.go) window.__lgShell.go('practice'); else switchModule('quiz'); }catch(e){switchModule('quiz')}"
                case "planner":
                    fallbackJS = "try{ if(window.__lgShell && window.__lgShell.go) window.__lgShell.go('planner'); else switchModule('study_calendar'); }catch(e){switchModule('study_calendar')}"
                default:
                    fallbackJS = ""
                }
                if !fallbackJS.isEmpty {
                    self.bridgeVC.webView?.evaluateJavaScript(fallbackJS, completionHandler: nil)
                }
            }
        }
    }

    // MARK: - WKScriptMessageHandler (JS -> Native)
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "nativeNav" else { return }
        guard let body = message.body as? [String: Any] else {
            print("[NativeShell] invalid message body \(message.body)")
            return
        }
        guard let type = body["type"] as? String else { return }
        if type == "navSync" {
            let group = body["group"] as? String
            DispatchQueue.main.async {
                if let g = group as? String, !g.isEmpty {
                    if self.navState.selected != g {
                        withAnimation(.spring(response: 0.36, dampingFraction: 0.84)) {
                            self.navState.selected = g
                        }
                    }
                }
            }
        } else if type == "sidebarSync" {
            // iPad layout: offset the native bar when sidebar is visible
            let collapsed = body["collapsed"] as? Bool ?? true
            let isMobile = body["isMobile"] as? Bool ?? true
            DispatchQueue.main.async {
                let offset: CGFloat
                if isMobile {
                    offset = 0
                } else if collapsed {
                    offset = 0
                } else {
                    // Sidebar width from CSS is 240px (220 on iPad), offset half for centering over content
                    offset = 120
                }
                if self.navState.sidebarOffset != offset {
                    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        self.navState.sidebarOffset = offset
                    }
                }
            }
        } else if type == "log" {
            print("[NativeShell][JS] \(body)")
        }
    }

    // MARK: - Keyboard handling
    @objc private func keyboardWillShow(_ notification: Notification) {
        DispatchQueue.main.async {
            withAnimation(.easeInOut(duration: 0.25)) {
                self.navState.isKeyboardVisible = true
            }
        }
    }

    @objc private func keyboardWillHide(_ notification: Notification) {
        DispatchQueue.main.async {
            withAnimation(.easeInOut(duration: 0.25)) {
                self.navState.isKeyboardVisible = false
            }
        }
    }

    @objc private func keyboardWillChangeFrame(_ notification: Notification) {
        // Could update bar position if keyboard overlaps, but we just hide when visible
        if let frame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect {
            let isVisible = frame.origin.y < UIScreen.main.bounds.height - 10
            if isVisible != navState.isKeyboardVisible {
                DispatchQueue.main.async {
                    withAnimation(.easeInOut(duration: 0.25)) {
                        self.navState.isKeyboardVisible = isVisible
                    }
                }
            }
        }
    }

    // MARK: - Forward traits
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        return bridgeVC.supportedInterfaceOrientations
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return bridgeVC.preferredStatusBarStyle
    }

    override var prefersStatusBarHidden: Bool {
        return bridgeVC.prefersStatusBarHidden
    }

    override var prefersHomeIndicatorAutoHidden: Bool { false }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        bridgeVC.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: { _ in
            self.updateBarHeight()
        })
    }
}

// Associated storage key for handler flag (alternative to property)
private struct AssociatedKeys {
    static var hasRegistered = "nativeNav_hasRegistered"
}
