/// Virtual-string identifiers (Python `VS` in radiacode/types.py).
public enum Vs: Int, CaseIterable, Sendable {
    case CONFIGURATION = 2
    case FW_DESCRIPTOR = 3
    case SERIAL_NUMBER = 8
    case TEXT_MESSAGE = 0xF
    case MEM_SNAPSHOT = 0xE0
    case DATA_BUF = 0x100
    case SFR_FILE = 0x101
    case SPECTRUM = 0x200
    case ENERGY_CALIB = 0x202
    case SPEC_ACCUM = 0x205
    case SPEC_DIFF = 0x206
    case SPEC_RESET = 0x207

    public var value: Int { rawValue }
}
