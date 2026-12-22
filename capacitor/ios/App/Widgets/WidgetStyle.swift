import HomeScreenKit
import SwiftUI
import WidgetKit

/// Colors of the Android widgets (`res/values/colors.xml`, `values-night`).
struct Palette {
    let dark: Bool
    /// Tinted and clear home screens keep only the opacity of each color.
    /// Opaque cards would swallow their text there.
    let fullColor: Bool

    var surface: Color { pick(0xFFFFFF, 0x2B2930) }
    var onSurface: Color { pick(0x1C1B1F, 0xE6E1E5) }
    var onSurfaceVariant: Color { pick(0x49454F, 0xCAC4D0) }
    var button: Color { fullColor ? pick(0xE3EEFA, 0x3A4A5E) : .white.opacity(0.2) }
    var card: Color { fullColor ? pick(0xF2EFF6, 0x36343B) : .white.opacity(0.1) }
    var launcher: Color { fullColor ? Color(hex: 0x1976D2) : .white.opacity(0.2) }
    var running: Color { pick(0xD32F2F, 0xFF8A80) }
    var stale: Color { pick(0xEF6C00, 0xFFA726) }
    var disabled: Color { pick(0x9E9E9E, 0x757575) }
    var ok: Color { pick(0x2E7D32, 0x66BB6A) }
    var critical: Color { pick(0xC62828, 0xEF5350) }

    func color(_ color: WidgetColor) -> Color {
        switch color {
        case .neutral: return Color(hex: 0x9E9E9E)
        case .ok: return ok
        case .achtung: return pick(0xF9A825, 0xFDD835)
        case .kritisch, .ueberschritten: return critical
        }
    }

    private func pick(_ light: UInt32, _ night: UInt32) -> Color { Color(hex: dark ? night : light) }
}

private extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255
        )
    }
}

/// Hands the palette for the current appearance to its content.
struct Themed<Content: View>: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.widgetRenderingMode) private var renderingMode
    @ViewBuilder let content: (Palette) -> Content

    var body: some View {
        let palette = Palette(dark: colorScheme == .dark, fullColor: renderingMode == .fullColor)
        content(palette)
            .foregroundStyle(palette.onSurface)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .containerBackground(palette.surface, for: .widget)
    }
}

/// Icon of the launch menu: SVG path data in the 24 grid of Material icons.
struct MenuIcon: Shape {
    let data: String?

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / 24
        let transform = CGAffineTransform(translationX: rect.midX - 12 * scale, y: rect.midY - 12 * scale)
            .scaledBy(x: scale, y: scale)
        return Path(SVGPath.icon(data)).applying(transform)
    }
}

/// Look of all buttons with text, for `Link` and `Button(intent:)` alike.
struct ChipLabel: View {
    let text: String
    let palette: Palette
    var color: Color?
    var height: CGFloat = 30
    var lines = 1

    var body: some View {
        Text(text)
            .font(.system(size: 13, weight: .medium))
            .lineLimit(lines)
            .multilineTextAlignment(.center)
            .minimumScaleFactor(0.75)
            .foregroundStyle(color ?? palette.onSurface)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity, minHeight: height, maxHeight: height)
            .background(palette.button, in: RoundedRectangle(cornerRadius: 8))
    }
}

struct IconLabel: View {
    let symbol: String
    let title: String
    let palette: Palette
    var color: Color?
    var filled = false
    var size: CGFloat = 30

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(color ?? palette.onSurface)
            .frame(width: size, height: size)
            .background(filled ? palette.button : .clear, in: RoundedRectangle(cornerRadius: 8))
            .contentShape(Rectangle())
            .accessibilityLabel(title)
    }
}

/// "Stand 10:38", on another day with the date, orange once the state is old.
struct StandText: View {
    let generatedAt: Int64
    let now: Int64
    let stale: Bool
    let palette: Palette

    var body: some View {
        Text(WidgetText.stand(EinsatzWidgetModel.formatAlarmTime(generatedAt, nowMs: now)))
            .font(.system(size: 11, weight: stale ? .semibold : .regular))
            .foregroundStyle(stale ? palette.stale : palette.onSurfaceVariant)
            .lineLimit(1)
    }
}

struct MessageText: View {
    let text: String
    let palette: Palette

    var body: some View {
        Text(text)
            .font(.system(size: 13))
            .foregroundStyle(palette.onSurfaceVariant)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// "+3 weitere".
struct MoreLabel: View {
    static let height: CGFloat = 20
    let text: String
    let palette: Palette

    var body: some View {
        Text(text)
            .font(.system(size: 12))
            .foregroundStyle(palette.onSurfaceVariant)
            .frame(maxWidth: .infinity, minHeight: Self.height, maxHeight: Self.height, alignment: .leading)
            .contentShape(Rectangle())
    }
}

extension Date {
    static var nowMs: Int64 { Date().ms }
}
