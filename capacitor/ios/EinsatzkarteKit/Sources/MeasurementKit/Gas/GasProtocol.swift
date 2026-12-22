import Foundation

/// Decoder for the Dräger gas detector profile, mirrors `gasdetector/protocol.ts`
/// and `GasProtocol.kt`. UUIDs are strings, so this stays free of CoreBluetooth.
public enum GasProtocol {
    public static let deviceStateService = draeger("0101")
    public static let deviceStateChar = draeger("0102")
    public static let measurementService = draeger("0201")
    public static let channelValueChar = draeger("0202")
    public static let channelStateChar = draeger("0203")
    public static let channelInfoDescriptor = draeger("0210")
    public static let channelIdDescriptor = draeger("0211")
    public static let descriptorChangedChar = sig("2a7d")
    public static let deviceInfoService = sig("180a")
    public static let modelNameChar = draeger("0001")
    public static let serialNumberChar = sig("2a25")
    public static let batteryService = sig("180f")
    public static let batteryLevelChar = sig("2a19")

    private static let invalidRaw: Int32 = 0x7f7f_ffff

    public struct Value: Hashable, Sendable {
        public let value: Double?
        public let decimals: Int
    }

    public struct ChannelInfo: Hashable, Sendable {
        public let id: Int64
        public let gas: String
        public let cas: String
        public let unit: String
    }

    public struct TooShort: Error {
        public init() {}
    }

    public static func parseValue(_ data: Data) throws -> Value {
        let raw = Int32(bitPattern: try unsigned(data, bytes: 4))
        if raw == invalidRaw { return Value(value: nil, decimals: 0) }
        let exponent = Int(raw >> 24)
        let mantissa = Double((raw << 8) >> 8)
        // Dividing by a power of ten keeps 209e-1 at 20.9; multiplying by 0.1 does not.
        let value = exponent < 0
            ? mantissa / pow(10, Double(-exponent))
            : mantissa * pow(10, Double(exponent))
        return Value(value: value, decimals: max(0, -exponent))
    }

    public static func parseChannelId(_ data: Data) throws -> Int64 {
        Int64(try unsigned(data, bytes: 4))
    }

    public static func parseChannelInfo(_ data: Data) throws -> ChannelInfo {
        let id = try parseChannelId(data)
        let parts = data.dropFirst(4).split(separator: 0, omittingEmptySubsequences: false).map { bytes in
            String(String.UnicodeScalarView(bytes.map { $0 < 0x80 ? Unicode.Scalar($0) : "\u{FFFD}" }))
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        func part(_ i: Int) -> String { i < parts.count ? parts[i] : "" }
        return ChannelInfo(id: id, gas: part(0), cas: part(1), unit: part(2))
    }

    public static func parseFlags(_ data: Data) throws -> Int {
        Int(try unsigned(data, bytes: 2))
    }

    /// Little endian.
    private static func unsigned(_ data: Data, bytes: Int) throws -> UInt32 {
        guard data.count >= bytes else { throw TooShort() }
        return data.prefix(bytes).reversed().reduce(0) { $0 << 8 | UInt32($1) }
    }

    private static func draeger(_ short: String) -> String { "04bc\(short)-f669-457e-92d0-75f4b06308cd" }

    private static func sig(_ short: String) -> String { "0000\(short)-0000-1000-8000-00805f9b34fb" }
}
