/// Firmware version triple (major, minor, build-date string).
///
/// Mirrors the Python `(vmaj, vmin, vdate)` tuple returned by `RadiaCode.fw_version()`.
public struct FwVersion: Hashable, Sendable {
    public let major: Int
    public let minor: Int
    public let date: String

    public init(major: Int, minor: Int, date: String) {
        self.major = major
        self.minor = minor
        self.date = date
    }
}
