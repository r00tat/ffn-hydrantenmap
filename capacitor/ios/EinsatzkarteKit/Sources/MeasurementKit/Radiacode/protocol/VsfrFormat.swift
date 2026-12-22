/// Typed equivalent of the Python `_VSFR_FORMATS` strings.
///
/// Each case decodes a 32-bit raw value (already converted from little endian)
/// into a typed value: `Int`, `Float` or `Bool`. Only the low 32 bits of the
/// argument count, so signed and unsigned representations are equivalent.
///
/// Bit layout of the `Nx<Y>` skip-prefixed Python formats: with a little-endian
/// u32, `<3xB` skips the first three bytes and returns the fourth, which is the
/// **high byte** of the value. Analogously, `<2xH` reads the top 16 bits.
public enum VsfrFormat: Sendable {
    /// Python `<I>`: unsigned 32-bit. Returned as the signed 32-bit value; the
    /// caller handles the unsigned interpretation.
    case U32
    /// Python `<i>`: signed 32-bit.
    case I32
    /// Python `<f>`: IEEE-754 binary32.
    case F32
    /// Python `<3x?>`: skip 3 bytes, read u8 as bool.
    case ThreeXBool
    /// Python `<3xB>`: skip 3 bytes, read u8.
    case ThreeXByte
    /// Python `<2xh>`: skip 2 bytes, read i16.
    case TwoXShort
    /// Python `<2xH>`: skip 2 bytes, read u16.
    case TwoXUShort

    public func decode(_ u32: Int) -> Any {
        let raw = UInt32(truncatingIfNeeded: u32)
        switch self {
        case .U32, .I32: return Int(Int32(bitPattern: raw))
        case .F32: return Float(bitPattern: raw)
        case .ThreeXBool: return raw >> 24 != 0
        case .ThreeXByte: return Int(raw >> 24)
        case .TwoXShort: return Int(Int16(truncatingIfNeeded: raw >> 16))
        case .TwoXUShort: return Int(raw >> 16)
        }
    }
}
