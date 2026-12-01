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
        // Sync SwiftUI tab change -> navState + JS
        .onChange(of: selectedTab) { _, newValue in
            if state.selected != newValue {
                // Optimistically update navState (JS will confirm via navSync)
                // We don't animate here; navSync from JS will animate the lens if needed
            }
            onSelect(newValue)
        }
        .onAppear {
            selectedTab = state.selected
        }
    }

    // MARK: - iOS 26+ native Liquid Glass TabView
    // This is the system's own tab bar — no custom capsule, no manual glassEffect.
    // The system renders Liquid Glass automatically on iOS 26.
    @available(iOS 26.0, *)
    private var iOS26TabView: some View {
        TabView(selection: $selectedTab) {
            // Each tab's content is a transparent placeholder.
            // The actual WKWebView is hosted behind the TabView as a full-screen background
            // (see NativeShellViewController). This keeps a single WKWebView instance
            // and avoids reloads — we just notify JS to switch modules.
            // The placeholder exists so TabView can manage safe area and tab bar layout.
            Tab("Home", systemImage: AppTab.home.systemImage, value: .home) {
                tabPlaceholder(for: .home)
            }
            Tab("Study", systemImage: AppTab.study.systemImage, value: .study) {
                tabPlaceholder(for: .study)
            }
            Tab("Practice", systemImage: AppTab.practice.systemImage, value: .practice) {
                tabPlaceholder(for: .practice)
            }
            Tab("Planner", systemImage: AppTab.planner.systemImage, value: .planner) {
                tabPlaceholder(for: .planner)
            }
        }
        // Kumone uses .tabBarMinimizeBehavior(.onScrollDown) with ScrollView content.
        // For WKWebView, the scroll is inside the WebView, not SwiftUI, so the system
        // cannot detect scroll to auto-minimize. We keep the bar always visible to
        // avoid a broken minimize animation. See NOTES below.
        .tabBarMinimizeBehavior(.never)
        // Kumone also uses .tabViewBottomAccessory for the mini-player.
        // We don't need a bottom accessory for the study app, but we keep the
        // modifier available for future use (e.g., now-playing or quick actions).
        // Leaving it empty means no extra accessory — just the tab bar itself.
        .tint(Color.accentColor)
    }

    // Transparent placeholder for each tab.
    // The system needs some view to define the tab's content area.
    // We use a clear background so the underlying WKWebView shows through.
    // Safe area is handled by the TabView's own layout; we don't add extra padding.
    private func tabPlaceholder(for tab: AppTab) -> some View {
        Color.clear
            .ignoresSafeArea(.all, edges: .all)
            .contentShape(Rectangle())
            // Allow the tab to be interactive for accessibility
            .accessibilityLabel(tab.title)
            .accessibilityAddTraits(tab == selectedTab ? .isSelected : [])
    }

    // MARK: - Legacy fallback for iOS 15–25
    // Reuses the existing custom GlassTabBar capsule (not native Liquid Glass).
    // On iOS 26 this fallback is never shown.
    private var legacyTabView: some View {
        ZStack(alignment: .bottom) {
            // Same placeholder as above — WebView behind shows through
            Color.clear

            // Floating custom capsule
            LegacyGlassTabHost(state: state, onSelect: { tab in
                selectedTab = tab
                onSelect(tab)
            })
            .padding(.bottom, 8)
        }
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
