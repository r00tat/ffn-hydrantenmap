/// Device event identifiers (Python `EventId` in radiacode/types.py).
///
/// NOTE: `LOW_BATTERY_SHUTOWN` keeps the typo from the Python source.
public enum EventId: Int, CaseIterable, Sendable {
    case POWER_OFF = 0
    case POWER_ON = 1
    case LOW_BATTERY_SHUTOWN = 2
    case CHANGE_DEVICE_PARAMS = 3
    case DOSE_RESET = 4
    case USER_EVENT = 5
    case BATTERY_EMPTY_ALARM = 6
    case CHARGE_START = 7
    case CHARGE_STOP = 8
    case DOSE_RATE_ALARM1 = 9
    case DOSE_RATE_ALARM2 = 10
    case DOSE_RATE_OFFSCALE = 11
    case DOSE_ALARM1 = 12
    case DOSE_ALARM2 = 13
    case DOSE_OFFSCALE = 14
    case TEMPERATURE_TOO_LOW = 15
    case TEMPERATURE_TOO_HIGH = 16
    case TEXT_MESSAGE = 17
    case MEMORY_SNAPSHOT = 18
    case SPECTRUM_RESET = 19
    case COUNT_RATE_ALARM1 = 20
    case COUNT_RATE_ALARM2 = 21
    case COUNT_RATE_OFFSCALE = 22

    public var value: Int { rawValue }

    /// Look up an event by its wire value.
    ///
    /// - Throws: ``WireFormatError/IllegalArgument(_:)`` if `v` is not a known event id.
    public static func fromValue(_ v: Int) throws -> EventId {
        guard let event = EventId(rawValue: v) else {
            throw WireFormatError.IllegalArgument("Unknown EventId value: \(v)")
        }
        return event
    }
}
