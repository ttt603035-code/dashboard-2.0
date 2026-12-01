import SwiftUI
import UIKit

// MARK: - Native TabView using iOS 26+ system Liquid Glass
// Kumone v0.3.38 reference: IOSMainWindow.iOS26TabView with TabView + Tab(value:)
// For iOS 26+ we use the system tab bar which automatically renders Liquid Glass.
// For older iOS we fall back to the custom GlassTabBar capsule.

struct NativeTabView: View {
    @ObservedObject var state: NativeNavState
    var onSelect: (AppTab) -> Void

    @State private var selectedTab: AppTab = .home

    var body: some View {
        Group {
            if #available(iOS 26.0, *) {
                iOS26TabView
            } else {
                legacyTabView
            }
        }
        // Sync SwiftUI selectedTab -> navState (JS -> Swift)
        .onReceive(state.$selected) { newValue in
            if selectedTab != newValue {
                selectedTab = newValue
            }
        }
        // Sync SwiftUI tab change -> JS
        .onChange(of: selectedTab) { newValue in
            onSelect(newValue)
        }
        .onAppear {
            selectedTab = state.selected
        }
    }

    // MARK: - iOS 26+ native Liquid Glass TabView
    // System renders Liquid Glass automatically on iOS 26 — no manual glassEffect.
    // Each tab's content is the SHARED WKWebView (no reload, preserves HTML state).
    @available(iOS 26.0, *)
    private var iOS26TabView: some View {
        TabView(selection: $selectedTab) {
            Tab("Home", systemImage: AppTab.home.systemImage, value: .home) {
                tabContent(for: .home)
            }
            Tab("Study", systemImage: AppTab.study.systemImage, value: .study) {
                tabContent(for: .study)
            }
            Tab("Practice", systemImage: AppTab.practice.systemImage, value: .practice) {
                tabContent(for: .practice)
            }
            Tab("Planner", systemImage: AppTab.planner.systemImage, value: .planner) {
                tabContent(for: .planner)
            }
        }
        .tabBarMinimizeBehavior(.never)
        .tint(Color.accentColor)
        // Force bottom bar on iPad — default sidebarAdaptable puts tabs at top
        .maybeTabBarOnly()
    }

    // Only the selected tab hosts the WebView; inactive tabs show empty placeholder
    // This prevents 4 containers from fighting over the same WKWebView instance
    @ViewBuilder
    private func tabContent(for tab: AppTab) -> some View {
        if selectedTab == tab {
            SharedWebViewContainer(tab: tab, isActive: true)
                .ignoresSafeArea(.all, edges: .all)
        } else {
            Color.clear
                .ignoresSafeArea(.all, edges: .all)
                .accessibilityHidden(true)
        }
    }

    // Kept for reference
    private func tabPlaceholder(for tab: AppTab) -> some View {
        Color.clear.ignoresSafeArea(.all, edges: .all).accessibilityLabel(tab.title)
    }

    private var legacyTabView: some View {
        ZStack(alignment: .bottom) {
            // Legacy: WebView full-screen behind capsule
            if #available(iOS 16.0, *) {
                // Use same active-tab container for consistency
                SharedWebViewContainer(tab: selectedTab, isActive: true)
                    .ignoresSafeArea()
            } else {
                Color.clear
            }
            LegacyGlassTabHost(state: state, onSelect: { tab in
                selectedTab = tab
                onSelect(tab)
            })
            .padding(.bottom, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Wrapper for legacy GlassTabBar to adapt to AppTab
private struct LegacyGlassTabHost: View {
    @ObservedObject var state: NativeNavState
    var onSelect: (AppTab) -> Void

    var body: some View {
        // Bridge from AppTab to the legacy string-based NativeGlassTabBar
        // LegacyGlassTabBar expects NativeNavState with selected as String, so we need adapter.
        // Instead, we create a temporary state adapter.
        LegacyTabBarBridge(state: state, onSelect: onSelect)
    }
}

private struct LegacyTabBarBridge: View {
    @ObservedObject var state: NativeNavState
    var onSelect: (AppTab) -> Void

    // Adapter to convert AppTab.selected to String for legacy bar
    private var legacyState: NativeGlassLegacyState {
        let s = NativeGlassLegacyState()
        s.selected = state.selected.rawValue
        s.isKeyboardVisible = state.isKeyboardVisible
        s.sidebarOffset = state.sidebarOffset
        return s
    }

    var body: some View {
        // We need to observe changes to state and update legacy state
        // But NativeGlassTabBar uses its own NativeNavState (string-based) — we shim it.
        // To avoid two sources of truth, we directly use the legacy component
        // with a converted state and forward selections.
        // Note: This is a lightweight bridge; for iOS <26 the native TabView is not used,
        // so the legacy bar is the primary UI.
        Color.clear.frame(height: 0) // placeholder, actual legacy bar is below

        // Instead, we directly embed NativeGlassTabBar by converting types
        // We create a string-based state wrapper
        NativeGlassTabBarWrapper(state: state, onSelect: onSelect)
    }
}

// Wrapper that hosts the original NativeGlassTabBar but with AppTab
private struct NativeGlassTabBarWrapper: View {
    @ObservedObject var state: NativeNavState
    var onSelect: (AppTab) -> Void

    var body: some View {
        // Create a string-based observable for the legacy view
        // We use a computed view that reads from AppTab state
        LegacyGlassContent(state: state, onSelect: onSelect)
    }
}

private struct LegacyGlassContent: View {
    @ObservedObject var state: NativeNavState
    var onSelect: (AppTab) -> Void

    @State private var dragState: CGFloat = 0

    var body: some View {
        // Recreate the legacy UI directly here to avoid type mismatch
        // We duplicate the legacy bar's UI but driven by AppTab
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(AppTab.allCases) { tab in
                    Button(action: {
                        let g = UIImpactFeedbackGenerator(style: .light)
                        g.prepare()
                        g.impactOccurred()
                        onSelect(tab)
                    }) {
                        VStack(spacing: 3) {
                            Image(systemName: tab.systemImage)
                                .font(.system(size: 22, weight: .semibold))
                                .frame(width: 26, height: 26)
                            Text(tab.title)
                                .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                        .foregroundColor(state.selected == tab ? Color.accentColor : Color.primary.opacity(0.72))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(tab.title)
                    .accessibilityAddTraits(state.selected == tab ? .isSelected : [])
                }
            }
            .frame(width: min(screenWidth - 32, 420))
            .frame(height: 62)
            .padding(5)
            .background {
                Capsule()
                    .fill(.ultraThinMaterial)
                    .overlay(Capsule().stroke(Color.white.opacity(0.32), lineWidth: 0.5))
                    .overlay(
                        LinearGradient(colors: [Color.white.opacity(0.42), Color.white.opacity(0.06)], startPoint: .top, endPoint: .bottom)
                            .clipShape(Capsule()).opacity(0.5)
                    )
                    .shadow(color: .black.opacity(0.10), radius: 14, x: 0, y: 8)
                    .shadow(color: .black.opacity(0.06), radius: 2, x: 0, y: 1)
            }
            .clipShape(Capsule())
            .shadow(color: .black.opacity(0.14), radius: 16, x: 0, y: 10)
            .padding(.horizontal, 12)
            .padding(.bottom, bottomPadding)
        }
        .offset(x: state.sidebarOffset)
        .opacity(state.isKeyboardVisible ? 0 : 1)
        .offset(y: state.isKeyboardVisible ? 80 : 0)
        .animation(.spring(response: 0.36, dampingFraction: 0.84), value: state.selected)
        .animation(.spring(response: 0.32, dampingFraction: 0.86), value: state.sidebarOffset)
        .animation(.easeInOut(duration: 0.26), value: state.isKeyboardVisible)
    }

    private var bottomPadding: CGFloat {
        let bottom = (UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }.first?.windows.first?.safeAreaInsets.bottom)
            ?? (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.windows.first?.safeAreaInsets.bottom ?? 0
        return bottom + 10
    }

    private var screenWidth: CGFloat {
        if let w = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.screen.bounds.width }).first { return w }
        return 390
    }
}

// Force bottom tab bar on iPad — iOS 18+ TabView defaults to top sidebar on iPad
private extension View {
    @ViewBuilder
    func maybeTabBarOnly() -> some View {
        if #available(iOS 18.0, *) {
            self.tabViewStyle(.tabBarOnly)
        } else {
            self
        }
    }
}

/*
 NOTES ON WKWebView INTEGRATION CONFLICTS (as requested):

 1. System TabView minimize on scroll (.tabBarMinimizeBehavior) relies on SwiftUI's
    ScrollView scroll offset. WKWebView's internal UIScrollView is not a SwiftUI
    ScrollView, so the system cannot auto-minimize the tab bar. We disable
    minimize (.never) and keep the bar always visible. A future enhancement could
    bridge JS scroll events via postMessage to trigger a manual minimize animation.

 2. tabViewBottomAccessory is designed for SwiftUI content above the tab bar
    (e.g., Kumone's mini-player). Our content is HTML, so we leave the accessory
    empty. If we need a native accessory (e.g., now-playing), we can add it via
    .tabViewBottomAccessory without touching the WebView.

 3. Single WKWebView reuse: The TabView's four tabs all share the same underlying
    WKWebView instance hosted behind the TabView. Switching tabs does NOT recreate
    or reload the WebView — it just sends a JS message (window.__lgShell.go) to
    switch the HTML's module. This preserves scroll position, form state, and
    localStorage.

 4. Safe area: The system TabView automatically insets its content by the tab bar
    height. Our WebView behind it would be obscured, so we inject a bottom inset
    via JS (document.documentElement.style.setProperty('--native-tab-bar-inset')).
 */
