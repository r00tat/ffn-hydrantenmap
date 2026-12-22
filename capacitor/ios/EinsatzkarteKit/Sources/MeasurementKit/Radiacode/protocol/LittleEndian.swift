/// Little-endian helpers shared by the protocol code. Values wider than the
/// target are truncated like Kotlin's `toInt()`/`toShort()`, never trapped.
func u32leArr(_ v: Int) -> [UInt8] {
    let u = UInt32(truncatingIfNeeded: v)
    return [
        UInt8(truncatingIfNeeded: u),
        UInt8(truncatingIfNeeded: u >> 8),
        UInt8(truncatingIfNeeded: u >> 16),
        UInt8(truncatingIfNeeded: u >> 24),
    ]
}

func f32leArr(_ v: Float) -> [UInt8] { u32leArr(Int(v.bitPattern)) }

/// The caller guarantees four readable bytes at `at`.
func u32(_ b: [UInt8], _ at: Int) -> UInt32 {
    UInt32(b[at]) | UInt32(b[at + 1]) << 8 | UInt32(b[at + 2]) << 16 | UInt32(b[at + 3]) << 24
}

/// Kotlin's `Long.toInt()`: keeps the low 32 bits, interpreted as signed.
func toInt32(_ v: Int64) -> Int { Int(Int32(truncatingIfNeeded: v)) }

/// Decodes like Java's `Charsets.US_ASCII`: bytes above 0x7F become U+FFFD.
func asciiString(_ bytes: [UInt8]) -> String {
    var s = String.UnicodeScalarView()
    for b in bytes { s.append(b < 0x80 ? Unicode.Scalar(b) : "\u{FFFD}") }
    return String(s)
}
