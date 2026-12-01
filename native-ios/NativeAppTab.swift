import SwiftUI

// MARK: - App Tab model (single source of truth for order + icons)
// Order must match nav-shell.js ORDER = ['home','study','practice','planner']
enum AppTab: String, CaseIterable, Identifiable, Hashable {
    case home
    case study
    case practice
    case planner

    var id: String { rawValue }

    var title: String {
        switch self {
        case .home: return "Home"
        case .study: return "Study"
        case .practice: return "Practice"
        case .planner: return "Planner"
        }
    }

    var systemImage: String {
        switch self {
        case .home: return "house.fill"
        case .study: return "books.vertical.fill"
        case .practice: return "checkmark.rectangle.fill"
        case .planner: return "calendar"
        }
    }

    // Map to JS groups (same as nav-shell.js GROUPS)
    var jsGroup: String { rawValue }

    // Default JS module for each group (used when tapping tab)
    var defaultModule: String {
        switch self {
        case .home: return "home"
        case .study: return "resources"
        case .practice: return "quiz"
        case .planner: return "study_calendar"
        }
    }

    static func from(group: String) -> AppTab? {
        AppTab(rawValue: group)
    }

    static func from(module: String) -> AppTab? {
        // Reverse map from JS module to tab – mirrors nav-shell.js groupOf()
        switch module {
        case "home": return .home
        case "resources": return .study
        case "quiz", "reading", "progress_check", "review", "translation_journal": return .practice
        case "study_calendar", "weekly_planner", "roadmap": return .planner
        default: return nil
        }
    }
}

// MARK: - Shared navigation state (observed by SwiftUI, updated by UIKit bridge)
class NativeNavState: ObservableObject {
    @Published var selected: AppTab = .home
    @Published var isKeyboardVisible: Bool = false
    @Published var sidebarOffset: CGFloat = 0
}
