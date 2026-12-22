import Foundation

/// A target of the Schnellstart widget: a fixed target, a menu item of the web
/// app (`src/common/launchMenu.ts`) or a pinned page.
public struct LaunchMenuItem: Codable, Equatable, Identifiable {
    public let id: String
    public let label: String
    public let path: String
    /// SVG path data in a 24 grid; without it `LaunchIcon` draws a substitute.
    public let iconPath: String?

    public init(id: String, label: String, path: String, iconPath: String? = nil) {
        self.id = id
        self.label = label
        self.path = path
        self.iconPath = iconPath
    }

    /// `nil` for incomplete entries or foreign paths.
    init?(fields: JSONFields) {
        guard let id = fields.nonBlank("id"), let label = fields.nonBlank("label"),
              let path = fields.string("path"), isOwnPath(path)
        else { return nil }
        self.init(id: id, label: label, path: path, iconPath: fields.nonBlank("iconPath"))
    }
}

public struct LaunchMenuSection: Codable, Equatable {
    public let title: String
    public let items: [LaunchMenuItem]

    public init(title: String, items: [LaunchMenuItem]) {
        self.title = title
        self.items = items
    }
}

/// Fixed targets, the same in the same order as `src/common/launchTargets.ts`
/// (LaunchCatalogTests compares them). The icons are those of Android's
/// `ic_shortcut_*.xml`.
public enum LaunchTarget {
    public static let all: [LaunchMenuItem] = [
        LaunchMenuItem(
            id: "assistant",
            label: "Assistent",
            path: "/map?start=assistant",
            iconPath: "M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3m5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72z"
        ),
        LaunchMenuItem(
            id: "diary",
            label: "Tagebucheintrag",
            path: "/tagebuch?start=diary",
            iconPath: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75z"
        ),
        LaunchMenuItem(
            id: "map",
            label: "Karte",
            path: "/map",
            iconPath: "M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5M15 19l-6-2.11V5l6 2.11z"
        ),
        LaunchMenuItem(
            id: "einteilung",
            label: "Einteilung",
            path: "/einteilung",
            iconPath: "M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2m-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1m0 4c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3m6 12H6v-1.4c0-2 4-3.1 6-3.1s6 1.1 6 3.1z"
        ),
        LaunchMenuItem(
            id: "fahrtenbuch",
            label: "Fahrtenbuch",
            path: "/fahrtenbuch",
            iconPath: "M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16m11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5M5 11l1.5-4.5h11L19 11z"
        ),
        LaunchMenuItem(
            id: "lager",
            label: "Lager",
            path: "/geraete",
            iconPath: "M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2m-5 12H9v-2h6zm5-7H4V4l16-.02z"
        ),
    ]

    /// Targets that start something instead of only opening a page.
    public static let actions = all.filter { $0.path.contains("?start=") }
    public static let pages = all.filter { !$0.path.contains("?start=") }
    public static let map = all.first { $0.id == "map" }!

    /// Icon of a pinned page by its area.
    static func iconPath(forPath path: String) -> String? {
        let area = ["/fahrtenbuch", "/geraete", "/einteilung"].first(where: path.hasPrefix) ?? map.path
        return all.first { $0.path == area }?.iconPath
    }
}

/// Everything the Schnellstart widget offers: the menu the web app passed last,
/// the pinned pages and the fixed targets.
public final class LaunchCatalogStore {
    private let defaults: UserDefaults
    private let menuKey = "quick_launch.menu"
    private let knownKey = "quick_launch.known"
    private let pinnedKey = "quick_launch.pinned"
    static let pinPrefix = "pin:"

    public init(defaults: UserDefaults = AppGroup.defaults) {
        self.defaults = defaults
    }

    /// Reads the sections and drops what does not fit.
    public static func parse(_ sections: [Any]?) -> [LaunchMenuSection] {
        (sections ?? []).compactMap { entry in
            guard let object = entry as? [String: Any] else { return nil }
            let fields = JSONFields(object)
            let items = fields.objects("items").compactMap(LaunchMenuItem.init(fields:))
            return items.isEmpty ? nil : LaunchMenuSection(title: fields.text("title"), items: items)
        }
    }

    /// WidgetKit stores only the ID of the chosen item. Items that are missing
    /// in the new menu (such as after losing a permission) are therefore
    /// remembered, so a placed widget stays as it is; the page checks the
    /// permission itself. Known items get the new name and icon.
    public func saveMenu(_ sections: [LaunchMenuSection]) {
        StoreLock.sync {
            var known: [String: LaunchMenuItem] = read(knownKey) ?? [:]
            for item in sections.flatMap(\.items) { known[item.id] = item }
            write(sections, menuKey)
            write(known, knownKey)
        }
    }

    public func menu() -> [LaunchMenuSection] { read(menuKey) ?? [] }

    public func pinned() -> [LaunchMenuItem] { read(pinnedKey) ?? [] }

    /// Pinning the same ID again replaces the entry. `false` for foreign paths or missing values.
    @discardableResult
    public func pin(id: String, label: String, path: String) -> Bool {
        guard !id.isBlank, !label.isBlank, isOwnPath(path) else { return false }
        let item = LaunchMenuItem(
            id: Self.pinPrefix + id, label: label, path: path, iconPath: LaunchTarget.iconPath(forPath: path)
        )
        StoreLock.sync {
            var items = pinned()
            if let index = items.firstIndex(where: { $0.id == item.id }) {
                items[index] = item
            } else {
                items.append(item)
            }
            write(items, pinnedKey)
        }
        return true
    }

    /// The choices of the configuration: actions first, then the pinned pages
    /// and the menu. Until the app was opened signed in, only the fixed targets.
    public func sections() -> [LaunchMenuSection] {
        let menu = menu()
        let pinned = pinned()
        let hint = LaunchMenuSection(title: WidgetText.quickLaunchMenuHint, items: LaunchTarget.pages)
        return [LaunchMenuSection(title: WidgetText.quickLaunchActions, items: LaunchTarget.actions)]
            + (pinned.isEmpty ? [] : [LaunchMenuSection(title: WidgetText.quickLaunchPinned, items: pinned)])
            + (menu.isEmpty ? [hint] : menu)
    }

    public func item(id: String) -> LaunchMenuItem? {
        if let target = LaunchTarget.all.first(where: { $0.id == id }) { return target }
        if id.hasPrefix(Self.pinPrefix) { return pinned().first { $0.id == id } }
        let known: [String: LaunchMenuItem] = read(knownKey) ?? [:]
        return known[id]
    }

    private func read<T: Decodable>(_ key: String) -> T? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    private func write<T: Encodable>(_ value: T, _ key: String) {
        defaults.set(try? JSONEncoder().encode(value), forKey: key)
    }
}
