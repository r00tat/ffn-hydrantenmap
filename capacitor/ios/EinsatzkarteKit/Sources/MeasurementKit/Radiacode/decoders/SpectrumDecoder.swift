/// Port of `radiacode-python/src/radiacode/decoders/spectrum.py`
/// (`decode_RC_VS_SPECTRUM`).
///
/// Two on-the-wire encodings are supported, selected by the `formatVersion`
/// from the device configuration string:
///  - **v0**: each count is a raw little-endian u32.
///  - **v1**: run-length encoded. A u16 header carries `cnt` (top 12 bits) and
///    `vlen` (low 4 bits) per run; the following bytes contain the values.
///
/// `vlen` semantics in v1:
///  - `0`: emit `cnt` zeros, no payload bytes.
///  - `1`: u8, **absolute**: replaces `last`, not a delta.
///  - `2`: i8 delta to `last`.
///  - `3`: i16 delta to `last`.
///  - `4`: u8, u8, i8: a 24-bit signed delta.
///  - `5`: i32 delta to `last`.
///  - 6 and above: unsupported, throws ``WireFormatError/IllegalArgument(_:)``.
public enum SpectrumDecoder {
    /// Decode an `RC_VS_SPECTRUM` payload (`<Ifff>` header followed by the
    /// encoded counts).
    ///
    /// - Parameter formatVersion: 0 or 1; anything else throws
    ///   ``RadiaCodeException/UnsupportedSpectrumFormatVersion(_:)``.
    public static func decode(_ buf: BytesBuffer, formatVersion: Int) throws -> Spectrum {
        let durationSeconds = try buf.u32Le()
        let a0 = try buf.f32Le()
        let a1 = try buf.f32Le()
        let a2 = try buf.f32Le()
        let counts: [Int]
        switch formatVersion {
        case 0: counts = try decodeCountsV0(buf)
        case 1: counts = try decodeCountsV1(buf)
        default: throw RadiaCodeException.UnsupportedSpectrumFormatVersion(formatVersion)
        }
        return Spectrum(duration: .seconds(durationSeconds), a0: a0, a1: a1, a2: a2, counts: counts)
    }

    private static func decodeCountsV0(_ buf: BytesBuffer) throws -> [Int] {
        var out: [Int] = []
        while buf.size() > 0 {
            out.append(toInt32(try buf.u32Le()))
        }
        return out
    }

    private static func decodeCountsV1(_ buf: BytesBuffer) throws -> [Int] {
        var out: [Int] = []
        var last = 0
        while buf.size() > 0 {
            let u16 = try buf.u16Le()
            let cnt = u16 >> 4
            let vlen = u16 & 0x0F
            for _ in 0..<cnt {
                let v: Int
                switch vlen {
                case 0: v = 0
                case 1: v = try buf.u8()
                case 2: v = last + (try buf.i8())
                case 3: v = last + (try buf.i16Le())
                case 4:
                    let a = try buf.u8()
                    let b = try buf.u8()
                    let c = try buf.i8()
                    v = last + (c << 16 | b << 8 | a)
                case 5: v = last + (try buf.i32Le())
                default:
                    throw WireFormatError.IllegalArgument(
                        "unsupported vlen=\(vlen) in decode_RC_VS_SPECTRUM v1"
                    )
                }
                // Wraps at 32 bits like the Kotlin Int sum.
                last = toInt32(Int64(v))
                out.append(last)
            }
        }
        return out
    }
}
