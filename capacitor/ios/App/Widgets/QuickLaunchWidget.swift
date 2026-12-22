import AppIntents
import HomeScreenKit
import SwiftUI
import WidgetKit

/// A choice of the Schnellstart widget. WidgetKit stores the ID; label, path
/// and icon come from `LaunchCatalogStore`.
struct LaunchEntity: AppEntity {
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Seite")
    static let defaultQuery = LaunchQuery()

    let id: String
    let label: String

    init(_ item: LaunchMenuItem) {
        id = item.id
        label = item.label
    }

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(label)") }
}

struct LaunchQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [LaunchEntity] {
        let store = LaunchCatalogStore()
        return identifiers.compactMap { store.item(id: $0).map(LaunchEntity.init) }
    }

    func entities(matching string: String) async throws -> IntentItemCollection<LaunchEntity> {
        collection { string.isEmpty || $0.label.localizedCaseInsensitiveContains(string) }
    }

    func suggestedEntities() async throws -> IntentItemCollection<LaunchEntity> {
        collection { _ in true }
    }

    func defaultResult() async -> LaunchEntity? { LaunchEntity(LaunchTarget.map) }

    private func collection(_ matches: (LaunchMenuItem) -> Bool) -> IntentItemCollection<LaunchEntity> {
        let sections = LaunchCatalogStore().sections().compactMap { section -> IntentItemSection<LaunchEntity>? in
            let items = section.items.filter(matches).map(LaunchEntity.init)
            return items.isEmpty ? nil : IntentItemSection("\(section.title)", items: items)
        }
        return IntentItemCollection(sections: sections)
    }
}

struct QuickLaunchConfiguration: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Schnellstart"

    @Parameter(title: "Seite") var target: LaunchEntity?
}

struct QuickLaunchEntry: TimelineEntry {
    let date: Date
    let item: LaunchMenuItem
}

struct QuickLaunchProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> QuickLaunchEntry { QuickLaunchEntry(date: Date(), item: LaunchTarget.map) }

    func snapshot(for configuration: QuickLaunchConfiguration, in context: Context) async -> QuickLaunchEntry {
        let item = configuration.target.flatMap { LaunchCatalogStore().item(id: $0.id) }
        return QuickLaunchEntry(date: Date(), item: item ?? LaunchTarget.map)
    }

    func timeline(for configuration: QuickLaunchConfiguration, in context: Context) async -> Timeline<QuickLaunchEntry> {
        Timeline(entries: [await snapshot(for: configuration, in: context)], policy: .never)
    }
}

struct QuickLaunchWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: WidgetKind.quickLaunch, intent: QuickLaunchConfiguration.self, provider: QuickLaunchProvider()
        ) { entry in
            Themed { palette in
                VStack(spacing: 10) {
                    MenuIcon(data: entry.item.iconPath)
                        .fill(.white)
                        .frame(width: 40, height: 40)
                        .padding(16)
                        .background(palette.launcher, in: Circle())
                    Text(entry.item.label)
                        .font(.system(size: 14, weight: .medium))
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .widgetURL(HomeScreenLink.open(path: entry.item.path).url)
            }
        }
        .configurationDisplayName(WidgetText.quickLaunchName)
        .description(WidgetText.quickLaunchDescription)
        .supportedFamilies([.systemSmall])
    }
}
