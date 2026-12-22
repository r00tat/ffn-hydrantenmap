import AppIntents
import HomeScreenKit
import SwiftUI
import WidgetKit

struct AtemschutzConfiguration: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Atemschutz-Trupps"
    static let description = IntentDescription(
        "Ein Balken je Trupp zeigt, wie viel der Luft bis zum Rückzugsdruck verbraucht ist."
    )

    @Parameter(title: "Fortschrittsbalken zeigen", default: false) var showProgress: Bool
}

struct AtemschutzEntry: TimelineEntry {
    let date: Date
    let state: AtemschutzWidgetState?
    let showProgress: Bool
}

struct AtemschutzProvider: AppIntentTimelineProvider {
    private func current(_ context: Context) -> AtemschutzWidgetState? {
        AtemschutzWidgetStore().load() ?? (context.isPreview ? SampleData.atemschutz : nil)
    }

    func placeholder(in context: Context) -> AtemschutzEntry {
        AtemschutzEntry(date: Date(), state: SampleData.atemschutz, showProgress: true)
    }

    func snapshot(for configuration: AtemschutzConfiguration, in context: Context) async -> AtemschutzEntry {
        AtemschutzEntry(date: Date(), state: current(context), showProgress: configuration.showProgress)
    }

    /// All color changes, the stale limit and the estimated pressure are
    /// prepared as entries, so nothing depends on a network or a reload.
    func timeline(for configuration: AtemschutzConfiguration, in context: Context) async -> Timeline<AtemschutzEntry> {
        let now = Date.nowMs
        let state = current(context)
        let dates = state.map { AtemschutzWidgetModel.timeline($0, nowMs: now) } ?? [now]
        return Timeline(
            entries: dates.map {
                AtemschutzEntry(date: Date(ms: $0), state: state, showProgress: configuration.showProgress)
            },
            policy: .never
        )
    }
}

struct AtemschutzWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: WidgetKind.atemschutz, intent: AtemschutzConfiguration.self, provider: AtemschutzProvider()
        ) { entry in
            Themed { AtemschutzView(entry: entry, palette: $0) }
        }
        .configurationDisplayName(WidgetText.atemschutzName)
        .description(WidgetText.atemschutzDescription)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}

private struct AtemschutzView: View {
    @Environment(\.widgetFamily) private var family
    let entry: AtemschutzEntry
    let palette: Palette

    private static let overview = HomeScreenLink.open(path: WidgetPath.ueberwachung).url
    private var now: Int64 { entry.date.ms }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            header
            if let state = entry.state {
                if state.trupps.isEmpty {
                    MessageText(text: WidgetText.atemschutzEmpty, palette: palette)
                } else {
                    GeometryReader { list(state, size: $0.size) }
                }
            } else {
                MessageText(text: WidgetText.atemschutzNoState, palette: palette)
            }
        }
        .widgetURL(Self.overview)
    }

    @ViewBuilder
    private var header: some View {
        let title = VStack(alignment: .leading, spacing: 0) {
            Text(entry.state.map(\.firecallName).flatMap { $0.isEmpty ? nil : $0 } ?? WidgetText.atemschutzName)
                .font(.system(size: 14, weight: .bold))
                .lineLimit(1)
            if let state = entry.state {
                StandText(
                    generatedAt: state.generatedAt, now: now,
                    stale: AtemschutzWidgetModel.isStale(state, nowMs: now), palette: palette
                )
            }
        }
        if family == .systemSmall {
            title
        } else {
            HStack(spacing: 4) {
                Link(destination: Self.overview) {
                    title.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                }
                if let state = entry.state, state.canWrite {
                    Link(destination: HomeScreenLink.createTrupp(firecallId: state.firecallId).url) {
                        IconLabel(symbol: "plus", title: WidgetText.createTitle, palette: palette, filled: true)
                    }
                }
                Link(destination: HomeScreenLink.open(path: WidgetPath.einsaetze).url) {
                    IconLabel(symbol: "arrow.left.arrow.right", title: WidgetText.atemschutzSwitch, palette: palette)
                }
            }
        }
    }

    // MARK: List

    private enum Density {
        case small, compact, full
    }

    private func rowHeight(_ density: Density) -> CGFloat {
        let progress: CGFloat = entry.showProgress ? 6 : 0
        switch density {
        case .small: return 24 + progress
        case .compact: return 37 + progress
        case .full: return 74 + progress
        }
    }

    private static let spacing: CGFloat = 4

    /// Buttons with text as long as all teams fit that way, otherwise icons:
    /// seeing one more team is worth more than the wording.
    private func list(_ state: AtemschutzWidgetState, size: CGSize) -> some View {
        let columns = family == .systemExtraLarge ? 2 : 1
        func capacity(_ density: Density, more: Bool) -> Int {
            let height = size.height + (more ? -MoreLabel.height : Self.spacing)
            return max(Int(height / (rowHeight(density) + Self.spacing)), 1) * columns
        }
        let fitsFull = capacity(.full, more: state.more > 0) >= state.trupps.count
        let density: Density = family == .systemSmall ? .small : fitsFull ? .full : .compact
        let visible = AtemschutzWidgetModel.visible(
            state, nowMs: now, capacity: capacity(density, more: false),
            capacityWithMore: capacity(density, more: true)
        )
        let grid = Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .topLeading), count: columns)
        return LazyVGrid(columns: grid, alignment: .leading, spacing: Self.spacing) {
            ForEach(visible.trupps) { trupp in
                row(trupp, state, density).frame(height: rowHeight(density), alignment: .top)
            }
            if visible.hidden > 0 { more(visible.hidden) }
        }
    }

    @ViewBuilder
    private func more(_ count: Int) -> some View {
        let label = MoreLabel(text: WidgetText.atemschutzMore(count), palette: palette)
        if family == .systemSmall { label } else { Link(destination: Self.overview) { label } }
    }

    private func row(_ trupp: AtemschutzWidgetTrupp, _ state: AtemschutzWidgetState, _ density: Density) -> some View {
        let color = AtemschutzWidgetModel.color(of: trupp, at: now)
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                if density == .small {
                    title(trupp, color, density)
                } else {
                    Link(destination: Self.overview) {
                        VStack(alignment: .leading, spacing: 1) {
                            title(trupp, color, density)
                            detail(trupp, state)
                        }
                        .contentShape(Rectangle())
                    }
                }
                if density == .compact { buttons(trupp, state, density) }
            }
            if entry.showProgress { progress(trupp, color) }
            if density == .full { buttons(trupp, state, density).padding(.top, 2) }
        }
    }

    private func title(_ trupp: AtemschutzWidgetTrupp, _ color: WidgetColor, _ density: Density) -> some View {
        HStack(spacing: density == .small ? 4 : 6) {
            marker(color)
            Text(trupp.name)
                .font(.system(size: density == .small ? 12 : 14, weight: .semibold))
                .lineLimit(1)
                // "FF Muster Trupp 2": the end tells the teams apart.
                .truncationMode(density == .small ? .head : .middle)
                .frame(maxWidth: .infinity, alignment: .leading)
            countdown(trupp, color)
        }
    }

    /// Without colors (tinted home screen) the shape has to carry the warning.
    @ViewBuilder
    private func marker(_ color: WidgetColor) -> some View {
        let warns = [.achtung, .kritisch, .ueberschritten].contains(color)
        if palette.fullColor || !warns {
            Circle().fill(palette.color(color)).frame(width: 10, height: 10)
        } else {
            Image(systemName: color == .achtung ? "exclamationmark.circle" : "exclamationmark.triangle.fill")
                .font(.system(size: 11, weight: .bold))
        }
    }

    private func detail(_ trupp: AtemschutzWidgetTrupp, _ state: AtemschutzWidgetState) -> some View {
        let detail = AtemschutzWidgetModel.detail(trupp, generatedAt: state.generatedAt, nowMs: now)
        let status = trupp.rueckzugSeit == nil || trupp.status != .imEinsatz
            ? WidgetText.truppStatus(trupp.status) : WidgetText.atemschutzRueckzug
        // While deployed the clock already says so; the room belongs to the pressure.
        let showsStatus = trupp.status != .imEinsatz || trupp.rueckzugSeit != nil || detail.isEmpty
        return Text([showsStatus ? status : "", detail].filter { !$0.isEmpty }.joined(separator: WidgetText.separator))
            .font(.system(size: 12))
            .foregroundStyle(palette.onSurfaceVariant)
            .lineLimit(1)
            .minimumScaleFactor(0.85)
    }

    /// Counts down to the retreat, then on into the negative. The entry at
    /// `rueckzugAt` switches between the two, because a timer interval stops at 0.
    @ViewBuilder
    private func countdown(_ trupp: AtemschutzWidgetTrupp, _ color: WidgetColor) -> some View {
        if trupp.status == .imEinsatz {
            let clock: Text? = {
                if let since = trupp.rueckzugSeit { return Text(Date(ms: since), style: .timer) }
                guard let until = trupp.rueckzugAt else { return nil }
                if until > now { return Text(timerInterval: entry.date...Date(ms: until), countsDown: true) }
                return Text("-") + Text(Date(ms: until), style: .timer)
            }()
            if let clock {
                clock
                    .font(.system(size: family == .systemSmall ? 13 : 16, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(color == .ok || trupp.rueckzugSeit != nil ? palette.onSurface : palette.color(color))
                    .multilineTextAlignment(.trailing)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    // Timer texts claim all the width they can get.
                    .frame(width: family == .systemSmall ? 46 : 66, alignment: .trailing)
            }
        }
    }

    @ViewBuilder
    private func progress(_ trupp: AtemschutzWidgetTrupp, _ color: WidgetColor) -> some View {
        if let percent = trupp.fortschritt {
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule().fill(palette.button)
                    Capsule().fill(palette.color(color)).frame(width: geometry.size.width * Double(percent) / 100)
                }
            }
            .frame(height: 4)
        }
    }

    private func buttons(_ trupp: AtemschutzWidgetTrupp, _ state: AtemschutzWidgetState, _ density: Density) -> some View {
        HStack(spacing: 6) {
            ForEach(AtemschutzWidgetModel.actions(for: trupp, canWrite: state.canWrite), id: \.self) { action in
                if action == .bereit {
                    Button(intent: TruppReadyIntent(firecallId: state.firecallId, truppId: trupp.id)) {
                        label(action, density)
                    }
                    .buttonStyle(.plain)
                } else {
                    let link = HomeScreenLink.trupp(
                        action: action, firecallId: state.firecallId, truppId: trupp.id, truppName: trupp.name
                    )
                    Link(destination: link.url) { label(action, density) }
                }
            }
        }
    }

    @ViewBuilder
    private func label(_ action: TruppAction, _ density: Density) -> some View {
        if density == .full {
            ChipLabel(text: WidgetText.truppAction(action), palette: palette)
        } else {
            IconLabel(
                symbol: symbol(action), title: WidgetText.truppAction(action), palette: palette, filled: true, size: 36
            )
        }
    }

    private func symbol(_ action: TruppAction) -> String {
        switch action {
        case .abmarsch: return "play.fill"
        case .druckabfrage: return "plus"
        case .rueckkehr: return "stop.fill"
        case .bereit: return "arrow.counterclockwise"
        }
    }
}
