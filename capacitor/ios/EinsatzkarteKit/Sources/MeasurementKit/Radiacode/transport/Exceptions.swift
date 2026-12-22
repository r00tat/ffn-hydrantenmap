import Foundation

/// Base class of all transport errors; catch it with `catch let e as TransportException`.
public class TransportException: Error, LocalizedError, CustomStringConvertible, @unchecked Sendable {
    public let message: String
    public let cause: Error?

    public init(_ message: String, _ cause: Error? = nil) {
        self.message = message
        self.cause = cause
    }

    public var errorDescription: String? { message }
    public var description: String { "\(type(of: self)): \(message)" }
}

public final class DeviceNotFound: TransportException, @unchecked Sendable {}

public final class ConnectionClosed: TransportException, @unchecked Sendable {}

public final class TransportTimeout: TransportException, @unchecked Sendable {}
