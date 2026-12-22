/// Sequential little-endian byte reader. Port of
/// `radiacode-python/src/radiacode/bytes_buffer.py`.
///
/// The position starts at 0 and advances on every successful read. Failed reads
/// (under-read) throw ``WireFormatError/IllegalState(_:)`` and leave the
/// position untouched, so callers can recover in higher protocol layers.
public final class BytesBuffer {
    private let storage: [UInt8]
    private var position = 0

    public init(_ data: [UInt8]) {
        storage = data
    }

    /// Number of remaining unread bytes.
    public func size() -> Int { storage.count - position }

    /// Copy of all unread bytes from the current position to the end.
    public func remaining() -> [UInt8] { Array(storage[position...]) }

    public func u8() throws -> Int {
        try ensureAvailable("u8", 1)
        defer { position += 1 }
        return Int(storage[position])
    }

    public func i8() throws -> Int {
        try ensureAvailable("i8", 1)
        defer { position += 1 }
        return Int(Int8(bitPattern: storage[position]))
    }

    public func u16Le() throws -> Int {
        try ensureAvailable("u16Le", 2)
        defer { position += 2 }
        return Int(rawU16())
    }

    public func i16Le() throws -> Int {
        try ensureAvailable("i16Le", 2)
        defer { position += 2 }
        return Int(Int16(bitPattern: rawU16()))
    }

    public func u32Le() throws -> Int64 {
        try ensureAvailable("u32Le", 4)
        defer { position += 4 }
        return Int64(u32(storage, position))
    }

    public func i32Le() throws -> Int {
        try ensureAvailable("i32Le", 4)
        defer { position += 4 }
        return Int(Int32(bitPattern: u32(storage, position)))
    }

    public func f32Le() throws -> Float {
        try ensureAvailable("f32Le", 4)
        defer { position += 4 }
        return Float(bitPattern: u32(storage, position))
    }

    public func f64Le() throws -> Double {
        try ensureAvailable("f64Le", 8)
        defer { position += 8 }
        let low = UInt64(u32(storage, position))
        let high = UInt64(u32(storage, position + 4))
        return Double(bitPattern: high << 32 | low)
    }

    public func bool() throws -> Bool {
        try ensureAvailable("bool", 1)
        defer { position += 1 }
        return storage[position] != 0
    }

    public func skip(_ n: Int) throws {
        if n < 0 { throw WireFormatError.IllegalArgument("skip(n): n must be non-negative, was \(n)") }
        try ensureAvailable("skip", n)
        position += n
    }

    public func bytes(_ n: Int) throws -> [UInt8] {
        if n < 0 { throw WireFormatError.IllegalArgument("bytes(n): n must be non-negative, was \(n)") }
        try ensureAvailable("bytes", n)
        defer { position += n }
        return Array(storage[position..<position + n])
    }

    /// Reads a 1-byte unsigned length prefix followed by `length` ASCII bytes.
    ///
    /// The length byte is only committed once the payload is known to be
    /// available, so on payload under-read the position remains at the length
    /// byte. This is a deliberate divergence from the Python reference, which
    /// advances past the length byte before raising and leaves the buffer in an
    /// inconsistent state.
    public func unpackString() throws -> String {
        try ensureAvailable("unpackString(length)", 1)
        let length = Int(storage[position])
        let have = size() - 1
        if have < length {
            throw WireFormatError.IllegalState("unpackString(payload): need \(length) bytes, have \(have)")
        }
        let start = position + 1
        position = start + length
        return asciiString(Array(storage[start..<position]))
    }

    private func rawU16() -> UInt16 {
        UInt16(storage[position]) | UInt16(storage[position + 1]) << 8
    }

    private func ensureAvailable(_ op: String, _ need: Int) throws {
        let have = size()
        if have < need {
            throw WireFormatError.IllegalState("\(op): need \(need) bytes, have \(have)")
        }
    }
}
