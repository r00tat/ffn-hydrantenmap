import Foundation

/// Device event record. Mirrors Python `Event`.
public struct Event: Hashable, Sendable {
    public let dt: Date
    public let event: EventId
    public let eventParam1: Int
    public let flags: Int

    public init(
        dt: Date,
        event: EventId,
        eventParam1: Int,
        flags: Int
    ) {
        self.dt = dt
        self.event = event
        self.eventParam1 = eventParam1
        self.flags = flags
    }
}
