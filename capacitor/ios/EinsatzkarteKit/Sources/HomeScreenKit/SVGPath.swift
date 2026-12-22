import CoreGraphics
import Foundation

/// Parser for the `d` attribute of an SVG path: M L H V C S Q T A Z, absolute
/// and relative, including the compact notations of the Material icons
/// (`1.5.5`, `-.5`, arc flags without separators).
public enum SVGPath {
    /// Substitute "Open in new" if a path is missing or unreadable.
    static let fallback = "M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.59"
        + "l-9.83 9.83 1.41 1.41L19 6.41V10h2V3z"

    /// Path of a menu icon in its 24 grid, the substitute if it is not readable.
    public static func icon(_ data: String?) -> CGPath {
        data.flatMap(parse) ?? parse(fallback)!
    }

    /// `nil` when the data is empty or not a valid path.
    public static func parse(_ data: String) -> CGPath? {
        var scanner = Scanner(data)
        let path = CGMutablePath()
        var current = CGPoint.zero
        var start = CGPoint.zero
        // Control point of the previous curve, for the reflection of S and T.
        var lastCubic: CGPoint?
        var lastQuad: CGPoint?
        var command: Character?

        while !scanner.atEnd {
            if let letter = scanner.command() {
                command = letter
            } else if command == nil || command == "Z" || command == "z" {
                return nil // numbers without a command
            }
            guard let active = command else { return nil }
            // A path has to start with a move.
            if path.isEmpty, active != "M", active != "m" { return nil }
            let origin = active.isLowercase ? current : .zero
            func point() -> CGPoint? {
                guard let x = scanner.number(), let y = scanner.number() else { return nil }
                return CGPoint(x: origin.x + x, y: origin.y + y)
            }
            var cubic: CGPoint?
            var quad: CGPoint?

            switch active.uppercased() {
            case "M":
                guard let to = point() else { return nil }
                path.move(to: to)
                current = to
                start = to
                // Further pairs after a move are lines.
                command = active == "m" ? "l" : "L"
            case "L":
                guard let to = point() else { return nil }
                path.addLine(to: to)
                current = to
            case "H":
                guard let x = scanner.number() else { return nil }
                current.x = origin.x + x
                path.addLine(to: current)
            case "V":
                guard let y = scanner.number() else { return nil }
                current.y = origin.y + y
                path.addLine(to: current)
            case "C":
                guard let c1 = point(), let c2 = point(), let to = point() else { return nil }
                path.addCurve(to: to, control1: c1, control2: c2)
                current = to
                cubic = c2
            case "S":
                guard let c2 = point(), let to = point() else { return nil }
                path.addCurve(to: to, control1: lastCubic.map { reflect($0, at: current) } ?? current, control2: c2)
                current = to
                cubic = c2
            case "Q":
                guard let control = point(), let to = point() else { return nil }
                path.addQuadCurve(to: to, control: control)
                current = to
                quad = control
            case "T":
                guard let to = point() else { return nil }
                let control = lastQuad.map { reflect($0, at: current) } ?? current
                path.addQuadCurve(to: to, control: control)
                current = to
                quad = control
            case "A":
                guard let rx = scanner.number(), let ry = scanner.number(), let rotation = scanner.number(),
                      let largeArc = scanner.flag(), let sweep = scanner.flag(), let to = point()
                else { return nil }
                addArc(path, from: current, to: to, rx: abs(rx), ry: abs(ry), rotation: rotation, largeArc: largeArc, sweep: sweep)
                current = to
            case "Z":
                path.closeSubpath()
                current = start
            default:
                return nil
            }
            lastCubic = cubic
            lastQuad = quad
        }
        return path.isEmpty ? nil : path
    }

    private static func reflect(_ point: CGPoint, at center: CGPoint) -> CGPoint {
        CGPoint(x: 2 * center.x - point.x, y: 2 * center.y - point.y)
    }

    /// End point to center parameterization (SVG 1.1, F.6.5), one cubic curve per quarter at most.
    private static func addArc(
        _ path: CGMutablePath, from: CGPoint, to: CGPoint, rx: CGFloat, ry: CGFloat, rotation: CGFloat,
        largeArc: Bool, sweep: Bool
    ) {
        if from == to { return }
        guard rx > 0, ry > 0 else {
            path.addLine(to: to)
            return
        }
        let phi = rotation * .pi / 180
        let (sinPhi, cosPhi) = (sin(phi), cos(phi))
        let dx = (from.x - to.x) / 2
        let dy = (from.y - to.y) / 2
        let x1 = cosPhi * dx + sinPhi * dy
        let y1 = -sinPhi * dx + cosPhi * dy
        // Radii that are too small are scaled up until the arc reaches.
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        let scale = lambda > 1 ? sqrt(lambda) : 1
        let (rx, ry) = (rx * scale, ry * scale)
        let denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1
        let factor = sqrt(max(0, (rx * rx * ry * ry - denominator) / denominator)) * (largeArc == sweep ? -1 : 1)
        let cx1 = factor * rx * y1 / ry
        let cy1 = -factor * ry * x1 / rx
        let center = CGPoint(
            x: cosPhi * cx1 - sinPhi * cy1 + (from.x + to.x) / 2,
            y: sinPhi * cx1 + cosPhi * cy1 + (from.y + to.y) / 2
        )
        let startAngle = atan2((y1 - cy1) / ry, (x1 - cx1) / rx)
        let endAngle = atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx)
        var delta = endAngle - startAngle
        if sweep, delta < 0 { delta += 2 * .pi }
        if !sweep, delta > 0 { delta -= 2 * .pi }

        let segments = max(1, Int((abs(delta) / (.pi / 2)).rounded(.up)))
        let step = delta / CGFloat(segments)
        let k = 4 / 3 * tan(step / 4)
        func map(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: center.x + cosPhi * rx * x - sinPhi * ry * y, y: center.y + sinPhi * rx * x + cosPhi * ry * y)
        }
        for segment in 0..<segments {
            let a = startAngle + CGFloat(segment) * step
            let b = a + step
            path.addCurve(
                // The last point exactly, so that rounding does not add up.
                to: segment == segments - 1 ? to : map(cos(b), sin(b)),
                control1: map(cos(a) - k * sin(a), sin(a) + k * cos(a)),
                control2: map(cos(b) + k * sin(b), sin(b) - k * cos(b))
            )
        }
    }

    private struct Scanner {
        private let characters: [Character]
        private var index = 0

        init(_ text: String) {
            characters = Array(text)
            skipSeparators()
        }

        var atEnd: Bool { index >= characters.count }
        private var next: Character? { atEnd ? nil : characters[index] }

        private mutating func skipSeparators() {
            while let next, next == "," || next.isWhitespace { index += 1 }
        }

        mutating func command() -> Character? {
            guard let next, next.isLetter else { return nil }
            index += 1
            skipSeparators()
            return next
        }

        /// Arc flags may stand without separators: `a1 1 0 011 1`.
        mutating func flag() -> Bool? {
            guard let next, next == "0" || next == "1" else { return nil }
            index += 1
            skipSeparators()
            return next == "1"
        }

        mutating func number() -> CGFloat? {
            var text = ""
            func isDigit(_ character: Character?) -> Bool { character.map { $0.isASCII && $0.isNumber } ?? false }
            if let sign = next, sign == "-" || sign == "+" {
                text.append(sign)
                index += 1
            }
            var seenDot = false
            while let character = next, isDigit(character) || (character == "." && !seenDot) {
                if character == "." { seenDot = true }
                text.append(character)
                index += 1
            }
            if let exponent = next, exponent == "e" || exponent == "E" {
                var end = index + 1
                if end < characters.count, characters[end] == "-" || characters[end] == "+" { end += 1 }
                if end < characters.count, isDigit(characters[end]) {
                    while end < characters.count, isDigit(characters[end]) { end += 1 }
                    text += String(characters[index..<end])
                    index = end
                }
            }
            skipSeparators()
            // Double("5.") is nil, SVG allows it.
            return Double(text.hasSuffix(".") ? text + "0" : text).map { CGFloat($0) }
        }
    }
}
