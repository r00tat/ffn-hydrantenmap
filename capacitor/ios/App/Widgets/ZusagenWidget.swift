import AppIntents
import HomeScreenKit
import SwiftUI
import WidgetKit

struct ZusagenEntry: TimelineEntry {
    let date: Date
    let state: ZusagenWidgetState?
}

struct ZusagenProvider: TimelineProvider {
    private func current(_ context: Context) -> ZusagenWidgetState? {
        ZusagenWidgetStore().load() ?? (context.isPreview ? SampleData.zusagen : nil)
    }

    func placeholder(in context: Context) -> ZusagenEntry { ZusagenEntry(date: Date(), state: SampleData.zusagen) }

    func getSnapshot(in context: Context, completion: @escaping (ZusagenEntry) -> Void) {
        completion(ZusagenEntry(date: Date(), state: current(context)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ZusagenEntry>) -> Void) {
        let now = Date.nowMs
        let state = current(context)
        let dates = state.map { ZusagenWidgetModel.timeline($0, nowMs: now) } ?? [now]
        completion(Timeline(entries: dates.map { ZusagenEntry(date: Date(ms: $0), state: state) }, policy: .never))
    }
}

struct ZusagenWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.zusagen, provider: ZusagenProvider()) { entry in
            Themed { ZusagenView(entry: entry, palette: $0) }
        }
        .configurationDisplayName(WidgetText.zusagenName)
        .description(WidgetText.zusagenDescription)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}

private struct ZusagenView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ZusagenEntry
    let palette: Palette

    private static let overview = HomeScreenLink.open(path: WidgetPath.einteilung).url
    private var now: Int64 { entry.date.ms }

    var body: some View {
        Group {
            if family == .systemSmall { small } else { regular }
        }
        .widgetURL(Self.overview)
    }

    private var title: some View {
        Text(entry.state.map(\.firecallName).flatMap { $0.isEmpty ? nil : $0 } ?? WidgetText.zusagenName)
            .font(.system(size: 14, weight: .bold))
            .lineLimit(family == .systemSmall ? 2 : 1)
    }

    /// Clock since the alarm, after 24 hours date and time.
    @ViewBuilder
    private func alarm(_ state: ZusagenWidgetState) -> some View {
        if ZusagenWidgetModel.countsElapsed(state, nowMs: now) {
            Text(Date(ms: state.alarmAt), style: .timer)
                .font(.system(size: 14, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(palette.running)
                .lineLimit(1)
                .multilineTextAlignment(family == .systemSmall ? .leading : .trailing)
        } else if state.hasAlarm, state.alarmAt > 0 {
            Text(EinsatzWidgetModel.formatAlarmTime(state.alarmAt, nowMs: now))
                .font(.system(size: 12))
                .foregroundStyle(palette.onSurfaceVariant)
                .lineLimit(1)
        }
    }

    private func stand(_ state: ZusagenWidgetState) -> some View {
        StandText(
            generatedAt: state.generatedAt, now: now, stale: ZusagenWidgetModel.isStale(state, nowMs: now),
            palette: palette
        )
    }

    // MARK: Small

    private var small: some View {
        VStack(alignment: .leading, spacing: 2) {
            title
            if let state = entry.state, state.hasAlarm {
                let counts = ZusagenWidgetModel.counts(state)
                alarm(state)
                Spacer(minLength: 0)
                Text(WidgetText.zusagenCount(counts.zusagen)).font(.system(size: 17, weight: .bold))
                Text("\(counts.ats) ATS").font(.system(size: 13))
                Text("\(counts.assigned)/\(counts.zusagen) eingeteilt").font(.system(size: 13))
                stand(state)
            } else {
                MessageText(
                    text: entry.state == nil ? WidgetText.zusagenNoState : WidgetText.zusagenNoAlarm, palette: palette
                )
            }
        }
    }

    // MARK: Regular

    private var regular: some View {
        VStack(alignment: .leading, spacing: 4) {
            header
            if let state = entry.state {
                if !state.hasAlarm {
                    MessageText(text: WidgetText.zusagenNoAlarm, palette: palette)
                } else if ZusagenWidgetModel.rows(state).isEmpty {
                    MessageText(text: WidgetText.zusagenEmpty, palette: palette)
                } else {
                    GeometryReader { list(state, size: $0.size) }
                }
            } else {
                MessageText(text: WidgetText.zusagenNoState, palette: palette)
            }
        }
    }

    /// Medium has no height to spare: two lines next to icons. Above that the
    /// counts get a line of their own and "Vorschlag" its label.
    private var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Link(destination: Self.overview) {
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(spacing: 6) {
                            title.layoutPriority(1)
                            if family == .systemMedium, let state = entry.state { clock(state) }
                            Spacer(minLength: 0)
                        }
                        if family == .systemMedium, let state = entry.state { summary(state) }
                    }
                    .contentShape(Rectangle())
                }
                if let state = entry.state, state.hasAlarm, state.canWrite { propose(state) }
                Button(intent: RefreshZusagenIntent()) {
                    IconLabel(symbol: "arrow.clockwise", title: WidgetText.refresh, palette: palette)
                }
                .buttonStyle(.plain)
                if family != .systemMedium {
                    Link(destination: Self.overview) {
                        IconLabel(symbol: "arrow.up.forward.square", title: WidgetText.openEinteilung, palette: palette)
                    }
                }
            }
            if family != .systemMedium, let state = entry.state {
                HStack(spacing: 6) {
                    clock(state)
                    summary(state)
                }
            }
        }
    }

    /// Timer texts claim all the width they can get.
    private func clock(_ state: ZusagenWidgetState) -> some View {
        alarm(state).minimumScaleFactor(0.8).frame(maxWidth: 66, alignment: .leading)
    }

    private func summary(_ state: ZusagenWidgetState) -> some View {
        HStack(spacing: 6) {
            if state.hasAlarm {
                Text(WidgetText.zusagenCounts(ZusagenWidgetModel.counts(state)))
                    .font(.system(size: 11))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
            stand(state).fixedSize()
        }
    }

    @ViewBuilder
    private func propose(_ state: ZusagenWidgetState) -> some View {
        if state.proposeLabel == nil {
            proposeLabel(state, color: palette.disabled).accessibilityLabel(WidgetText.proposeDisabled)
        } else {
            Button(intent: ProposeCrewIntent()) { proposeLabel(state, color: nil) }.buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func proposeLabel(_ state: ZusagenWidgetState, color: Color?) -> some View {
        let text = WidgetText.propose(state.proposeLabel)
        if family == .systemMedium {
            IconLabel(symbol: "wand.and.stars", title: text, palette: palette, color: color, filled: true)
        } else {
            ChipLabel(text: text, palette: palette, color: color, lines: 2).frame(width: 90)
        }
    }

    // MARK: List

    private static let spacing: CGFloat = 4
    private static let crewLine: CGFloat = 15

    private func personHeight(_ state: ZusagenWidgetState) -> CGFloat {
        (state.canWrite && !state.vehicles.isEmpty ? 56 : 28) + Self.spacing
    }

    private func crewText(_ state: ZusagenWidgetState, _ index: Int) -> String {
        ZusagenWidgetModel.crew(state, vehicle: index)
            .map { [$0.function, $0.name].compactMap { $0 }.joined(separator: " ") }
            .joined(separator: ", ")
    }

    /// Estimated, because the number of cards is decided before the layout. The
    /// card gets exactly this height, so a wrong estimate only cuts the names off.
    private func crewLines(_ state: ZusagenWidgetState, _ index: Int, width: CGFloat) -> Int {
        let measured = Double(crewText(state, index).count) * 6.4 / max(width - 24, 60)
        return min(max(Int(measured.rounded(.up)), 1), family == .systemMedium ? 1 : 3)
    }

    private func list(_ state: ZusagenWidgetState, size: CGSize) -> some View {
        let columns = family == .systemExtraLarge
        let width = columns ? (size.width - 12) / 2 : size.width
        let heights = ZusagenLayout.Heights(person: personHeight(state), label: MoreLabel.height + Self.spacing) { index in
            28 + CGFloat(crewLines(state, index, width: width)) * Self.crewLine + Self.spacing
        }
        // The last row needs no spacing below it.
        let height = size.height + Self.spacing
        return Group {
            if columns {
                HStack(alignment: .top, spacing: 12) {
                    vehicles(state, ZusagenLayout.vehicles(state, height: height, heights: heights), width: width)
                        .frame(width: width, alignment: .topLeading)
                    persons(state, ZusagenLayout.persons(state, height: height - heights.label, heights: heights))
                        .frame(width: width, alignment: .topLeading)
                }
            } else {
                let content = ZusagenLayout.column(state, height: height, heights: heights)
                VStack(alignment: .leading, spacing: Self.spacing) {
                    vehicles(state, content.vehicles, width: width)
                    persons(state, content.persons)
                }
            }
        }
    }

    private func vehicles(_ state: ZusagenWidgetState, _ content: ZusagenLayout.Vehicles, width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: Self.spacing) {
            ForEach(content.shown, id: \.self) { index in
                vehicle(state, index, lines: crewLines(state, index, width: width))
            }
            if content.hidden > 0 { more(WidgetText.moreVehicles(content.hidden)) }
        }
    }

    @ViewBuilder
    private func vehicle(_ state: ZusagenWidgetState, _ index: Int, lines: Int) -> some View {
        let vehicle = state.vehicles[index]
        let card = HStack(spacing: 8) {
            RoundedRectangle(cornerRadius: 2)
                .fill(vehicle.missing == nil ? palette.ok : palette.critical)
                .frame(width: 4)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) {
                    Text(vehicle.name).font(.system(size: 13, weight: .bold)).layoutPriority(1)
                    Text(vehicle.summary).font(.system(size: 12)).foregroundStyle(palette.onSurfaceVariant)
                    Spacer(minLength: 0)
                    if let missing = vehicle.missing {
                        Text(WidgetText.missing(missing))
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(palette.critical)
                            .layoutPriority(1)
                    }
                }
                .lineLimit(1)
                crew(ZusagenWidgetModel.crew(state, vehicle: index)).lineLimit(lines)
            }
        }
        .padding(.vertical, 5)
        .padding(.horizontal, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: 28 + CGFloat(lines) * Self.crewLine)
        .background(palette.card, in: RoundedRectangle(cornerRadius: 8))
        // Without write access there is nothing to choose, only something to look at.
        let link: HomeScreenLink = state.canWrite
            ? .vehicleCrew(firecallId: state.firecallId, vehicleId: vehicle.id) : .open(path: WidgetPath.einteilung)
        Link(destination: link.url) { card }
    }

    private func crew(_ persons: [ZusagenPerson]) -> Text {
        guard !persons.isEmpty else {
            return Text(WidgetText.vehicleEmpty).font(.system(size: 12)).foregroundStyle(palette.onSurfaceVariant)
        }
        return persons.enumerated().reduce(Text("")) { text, element in
            let (index, person) = element
            let function = person.function.map { Text($0 + " ").font(.system(size: 12, weight: .bold)) } ?? Text("")
            return text + Text(index == 0 ? "" : ", ").font(.system(size: 12)) + function
                + Text(person.name).font(.system(size: 12))
        }
    }

    @ViewBuilder
    private func persons(_ state: ZusagenWidgetState, _ content: ZusagenLayout.Persons) -> some View {
        let total = ZusagenWidgetModel.unassigned(state).count + state.more
        if total > 0 {
            VStack(alignment: .leading, spacing: Self.spacing) {
                Link(destination: Self.overview) {
                    MoreLabel(text: WidgetText.unassignedHeader(total), palette: palette).fontWeight(.semibold)
                }
                ForEach(content.shown) { person(state, $0) }
                // Without a single card the heading already names the number.
                if content.hidden > 0, !content.shown.isEmpty { more(WidgetText.morePersons(content.hidden)) }
            }
        }
    }

    private func person(_ state: ZusagenWidgetState, _ person: ZusagenPerson) -> some View {
        let link: HomeScreenLink = state.canWrite
            ? .assignPerson(firecallId: state.firecallId, personId: person.id) : .open(path: WidgetPath.einteilung)
        return VStack(alignment: .leading, spacing: 3) {
            Link(destination: link.url) {
                HStack(spacing: 6) {
                    Text(person.name).font(.system(size: 13, weight: .medium)).layoutPriority(1)
                    Spacer(minLength: 0)
                    Text(person.qualifications ?? "")
                        .font(.system(size: 11))
                        .foregroundStyle(palette.onSurfaceVariant)
                }
                .lineLimit(1)
                .contentShape(Rectangle())
            }
            if state.canWrite, !state.vehicles.isEmpty {
                HStack(spacing: 4) {
                    ForEach(ZusagenActionInput.quickVehicles(state)) { vehicle in
                        Button(intent: QuickAssignIntent(
                            firecallId: state.firecallId, personId: person.id, vehicleId: vehicle.id
                        )) {
                            ChipLabel(
                                text: vehicle.name, palette: palette,
                                color: vehicle.missing == nil ? nil : palette.critical, height: 26
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(WidgetText.quickChip(vehicle.name))
                    }
                }
            }
        }
        .padding(.horizontal, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: personHeight(state) - Self.spacing)
        .background(palette.card, in: RoundedRectangle(cornerRadius: 8))
    }

    private func more(_ text: String) -> some View {
        Link(destination: Self.overview) { MoreLabel(text: text, palette: palette) }
    }
}
