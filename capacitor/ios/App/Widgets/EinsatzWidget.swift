import AppIntents
import HomeScreenKit
import SwiftUI
import WidgetKit

struct EinsatzEntry: TimelineEntry {
    let date: Date
    let data: EinsatzWidgetData?
}

struct EinsatzProvider: TimelineProvider {
    private func current(_ context: Context) -> EinsatzWidgetData? {
        EinsatzWidgetStore().load() ?? (context.isPreview ? SampleData.einsatz : nil)
    }

    func placeholder(in context: Context) -> EinsatzEntry { EinsatzEntry(date: Date(), data: SampleData.einsatz) }

    func getSnapshot(in context: Context, completion: @escaping (EinsatzEntry) -> Void) {
        completion(EinsatzEntry(date: Date(), data: current(context)))
    }

    /// `.never`: new states come from the app, which reloads the timeline.
    func getTimeline(in context: Context, completion: @escaping (Timeline<EinsatzEntry>) -> Void) {
        let now = Date.nowMs
        let data = current(context)
        let dates = data.map { EinsatzWidgetModel.timeline($0, nowMs: now) } ?? [now]
        completion(Timeline(entries: dates.map { EinsatzEntry(date: Date(ms: $0), data: data) }, policy: .never))
    }
}

struct EinsatzWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.einsatz, provider: EinsatzProvider()) { entry in
            Themed { EinsatzView(entry: entry, palette: $0) }
        }
        .configurationDisplayName(WidgetText.einsatzName)
        .description(WidgetText.einsatzDescription)
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct EinsatzView: View {
    @Environment(\.widgetFamily) private var family
    let entry: EinsatzEntry
    let palette: Palette

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let data = entry.data {
                state(data)
            } else {
                header(status: WidgetText.einsatzName, color: palette.onSurfaceVariant)
                MessageText(text: WidgetText.einsatzEmpty, palette: palette)
            }
            if family == .systemMedium { buttons }
        }
        .widgetURL(HomeScreenLink.open(path: WidgetPath.map).url)
    }

    @ViewBuilder
    private func state(_ data: EinsatzWidgetData) -> some View {
        let now = entry.date.ms
        let running = EinsatzWidgetModel.phase(data, nowMs: now) == .running
        header(
            status: EinsatzWidgetModel.statusText(data, nowMs: now),
            color: running ? palette.running : palette.onSurfaceVariant
        )
        Text(data.name)
            .font(.system(size: 17, weight: .bold))
            .lineLimit(family == .systemSmall ? 3 : 1)
            .minimumScaleFactor(0.8)
        if family == .systemMedium, !data.description.isEmpty {
            Text(data.description)
                .font(.system(size: 12))
                .foregroundStyle(palette.onSurfaceVariant)
                .lineLimit(1)
        }
        Spacer(minLength: 0)
        let stand = StandText(generatedAt: data.updatedAtMs, now: now, stale: false, palette: palette)
        if family == .systemSmall {
            times(data, now: now, running: running)
            stand
        } else {
            HStack(spacing: 4) {
                times(data, now: now, running: running)
                Spacer(minLength: 4)
                stand.fixedSize()
            }
        }
    }

    private func header(status: String, color: Color) -> some View {
        HStack(spacing: 0) {
            Text(status)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 2)
            Button(intent: RefreshEinsatzIntent()) {
                IconLabel(symbol: "arrow.clockwise", title: WidgetText.refresh, palette: palette, size: 26)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func times(_ data: EinsatzWidgetData, now: Int64, running: Bool) -> some View {
        if let dateMs = data.dateMs {
            let alarm = Text(WidgetText.einsatzAlarm(EinsatzWidgetModel.formatAlarmTime(dateMs, nowMs: now)))
            let layout = family == .systemSmall
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 1)) : AnyLayout(HStackLayout(spacing: 4))
            layout {
                alarm
                if family != .systemSmall, running || data.abrueckenMs != nil { Text("·") }
                if running {
                    (Text(WidgetText.einsatzElapsedPrefix) + Text(Date(ms: dateMs), style: .timer))
                        .monospacedDigit()
                } else if let abrueckenMs = data.abrueckenMs {
                    Text(WidgetText.einsatzDuration(EinsatzWidgetModel.formatDuration(abrueckenMs - dateMs)))
                }
            }
            .font(.system(size: 13))
            .lineLimit(1)
        }
    }

    private var buttons: some View {
        HStack(spacing: 6) {
            link(WidgetText.diaryButton, WidgetPath.diary)
            link(WidgetText.einteilungButton, WidgetPath.einteilung)
            link(WidgetText.assistantButton, WidgetPath.assistant)
        }
    }

    private func link(_ title: String, _ path: String) -> some View {
        Link(destination: HomeScreenLink.open(path: path).url) { ChipLabel(text: title, palette: palette) }
    }
}
