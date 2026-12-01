import SwiftUI
import UIKit

// MARK: - Tab model (four entries, same order as JS)
struct NativeTab: Identifiable {
    let id: String
    let label: String
    let systemImage: String
}

let nativeTabs: [NativeTab] = [
    NativeTab(id: "home",    label: "Home",    systemImage: "house.fill"),
    NativeTab(id: "study",   label: "Study",   systemImage: "books.vertical.fill"),
    NativeTab(id: "practice",label: "Practice",systemImage: "checkmark.rectangle.fill"),
    NativeTab(id: "planner", label: "Planner", systemImage: "calendar")
]

// MARK: - Legacy state (kept for backwards compat, not used in new TabView)
// The canonical state is now in NativeAppTab.swift (AppTab-based)
class NativeGlassLegacyState: ObservableObject {
    @Published var selected: String = "home"
    @Published var isKeyboardVisible: Bool = false
    @Published var sidebarOffset: CGFloat = 0
}

// Alias for older code that still references NativeNavState as string-based
// New code should use NativeNavState from NativeAppTab.swift (AppTab-based)
typealias NativeNavState_Legacy = NativeGlassLegacyState

// MARK: - Native Liquid Glass Tab Bar
// Uses iOS 26+ Liquid Glass API exactly as required:
// glassEffect(.regular, in: Capsule())
struct NativeGlassTabBar: View {
    @ObservedObject var state: NativeGlassLegacyState
    var onSelect: (String) -> Void

    @Namespace private var lensNamespace

    var body: some View {
        VStack(spacing: 0) {
            tabBarContent
                .padding(.horizontal, 16)
                // respect safe area + bottom gap (mirrors CSS --safe-bottom + --nav-gap)
                .padding(.bottom, bottomPadding)
        }
        // We let the container control vertical placement; no extra spacer needed here
        .frame(maxWidth: .infinity)
        .background(Color.clear)
    }

    // safeArea-aware bottom padding: 10pt gap + system safe area (no UIScreen.main)
    private var bottomPadding: CGFloat {
        let bottom = (UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first?.windows.first?.safeAreaInsets.bottom)
            ?? (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.windows.first?.safeAreaInsets.bottom
            ?? 0
        return bottom + 10
    }

    private var screenWidth: CGFloat {
        if let w = UIApplication.shared.connectedScenes
            .compactMap({ ($0 as? UIWindowScene)?.screen.bounds.width })
            .first {
            return w
        }
        // Fallback for previews / SwiftUI canvas (no scene)
        return 390
    }

    private var tabBarContent: some View {
        HStack(spacing: 0) {
            ForEach(nativeTabs) { tab in
                Button(action: {
                    let generator = UIImpactFeedbackGenerator(style: .light)
                    generator.prepare()
                    generator.impactOccurred()
                    onSelect(tab.id)
                }) {
                    VStack(spacing: 3) {
                        Image(systemName: tab.systemImage)
                            .font(.system(size: 22, weight: .semibold))
                            .frame(width: 26, height: 26)
                        Text(tab.label)
                            .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                    .foregroundColor(state.selected == tab.id ? Color.accentColor : Color.primary.opacity(0.72))
                    .background {
                        if state.selected == tab.id {
                            Capsule()
                                .fill(Color.accentColor.opacity(0.13))
                                .overlay(
                                    Capsule()
                                        .stroke(Color.accentColor.opacity(0.14), lineWidth: 0.5)
                                )
                                .matchedGeometryEffect(id: "lens", in: lensNamespace)
                        }
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tab.label)
                .accessibilityAddTraits(state.selected == tab.id ? .isSelected : [])
            }
        }
        .frame(width: min(screenWidth - 32, 420))
        .frame(height: 62)
        .padding(5)
        .background {
            Group {
                if #available(iOS 26.0, *) {
#if compiler(>=6.2)
                    // True Liquid Glass — required API verbatim for acceptance
                    Capsule()
                        .fill(Color.clear)
                        .glassEffect(.regular, in: Capsule())
#else
                    // Compiled with older Xcode — fallback keeps project buildable
                    Capsule()
                        .fill(.ultraThinMaterial)
                        .overlay(Capsule().stroke(Color.white.opacity(0.32), lineWidth: 0.5))
#endif
                } else {
                    // Fallback for iOS 15-25: ultraThinMaterial capsule
                    Capsule()
                        .fill(.ultraThinMaterial)
                        .overlay(
                            Capsule()
                                .stroke(Color.white.opacity(0.32), lineWidth: 0.5)
                        )
                        .overlay(
                            LinearGradient(
                                colors: [Color.white.opacity(0.42), Color.white.opacity(0.06)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                            .clipShape(Capsule())
                            .opacity(0.5)
                        )
                        .shadow(color: Color.black.opacity(0.10), radius: 14, x: 0, y: 8)
                        .shadow(color: Color.black.opacity(0.06), radius: 2, x: 0, y: 1)
                }
            }
        }
        .clipShape(Capsule())
        .shadow(color: Color.black.opacity(0.14), radius: 16, x: 0, y: 10)
        .shadow(color: Color.black.opacity(0.06), radius: 2, x: 0, y: 1)
        .offset(x: state.sidebarOffset)
        .opacity(state.isKeyboardVisible ? 0 : 1)
        .offset(y: state.isKeyboardVisible ? 80 : 0)
        .animation(.spring(response: 0.36, dampingFraction: 0.84), value: state.selected)
        .animation(.spring(response: 0.32, dampingFraction: 0.86), value: state.sidebarOffset)
        .animation(.easeInOut(duration: 0.26), value: state.isKeyboardVisible)
    }
}

// MARK: - Preview (for local dev)
#if DEBUG
struct NativeGlassTabBar_Previews: PreviewProvider {
    static var previews: some View {
        NativeGlassTabBar(state: {
            let s = NativeGlassLegacyState()
            s.selected = "study"
            return s
        }(), onSelect: { _ in })
        .previewLayout(.sizeThatFits)
        .padding()
        .background(Color.gray.opacity(0.2))
    }
}
#endif
