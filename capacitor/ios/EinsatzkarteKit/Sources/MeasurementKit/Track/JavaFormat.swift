import Foundation

enum JavaFormat {
    /// `String.format(Locale.US, "%.nf", value)` as on Android. Java rounds the
    /// shortest decimal form half up, C rounds the exact binary value; the same
    /// reading must not get two names depending on the phone.
    static func fixed(_ value: Double, decimals: Int) -> String {
        guard value.isFinite, var exact = Decimal(string: "\(value.magnitude)", locale: posix) else {
            return String(format: "%.\(decimals)f", locale: posix, value)
        }
        var rounded = Decimal()
        NSDecimalRound(&rounded, &exact, decimals, .plain)
        let sign = value.sign == .minus ? "-" : ""
        return sign + String(format: "%.\(decimals)f", locale: posix, NSDecimalNumber(decimal: rounded).doubleValue)
    }

    private static let posix = Locale(identifier: "en_US_POSIX")
}
