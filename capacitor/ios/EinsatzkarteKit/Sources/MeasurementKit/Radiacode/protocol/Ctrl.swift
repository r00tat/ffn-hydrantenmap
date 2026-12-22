/// Status / control bit flags (Python `CTRL` in radiacode/types.py).
public enum Ctrl: Int, CaseIterable, Sendable {
    case BUTTONS = 0x01
    case CLICKS = 0x02
    case DOSE_RATE_ALARM_1 = 0x04
    case DOSE_RATE_ALARM_2 = 0x08
    case DOSE_RATE_OUT_OF_SCALE = 0x10
    case DOSE_ALARM_1 = 0x20
    case DOSE_ALARM_2 = 0x40
    case DOSE_OUT_OF_SCALE = 0x80

    public var mask: Int { rawValue }
}
