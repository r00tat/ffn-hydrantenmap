import Foundation

/// Identity of a live location entry. Stays the same while sharing.
public struct LiveLocationConfig: Hashable, Sendable {
    public let firecallId: String
    public let uid: String
    /// One document per device, not per user. Empty falls back to one per user.
    public let deviceId: String
    public let deviceLabel: String
    public let name: String
    public let email: String

    public init(firecallId: String, uid: String, deviceId: String, deviceLabel: String, name: String, email: String) {
        self.firecallId = firecallId
        self.uid = uid
        self.deviceId = deviceId
        self.deviceLabel = deviceLabel
        self.name = name
        self.email = email
    }

    /// Same as `liveLocationDocId` in the web app; the Firestore rules check it.
    public var docId: String { hasDeviceId ? "\(uid)_\(deviceId)" : uid }

    /// Document of the previous version under the bare uid. Without removing it
    /// the own marker shows twice on the maps of the others.
    public var legacyDocId: String? { hasDeviceId ? uid : nil }

    private var hasDeviceId: Bool { !deviceId.allSatisfy(\.isWhitespace) }
}

/// `nil` where the platform has no value, e.g. heading and speed while standing.
public struct LiveLocationSample: Hashable, Sendable {
    public let lat: Double
    public let lng: Double
    public let accuracy: Double?
    public let heading: Double?
    public let speed: Double?

    public init(lat: Double, lng: Double, accuracy: Double? = nil, heading: Double? = nil, speed: Double? = nil) {
        self.lat = lat
        self.lng = lng
        self.accuracy = accuracy
        self.heading = heading
        self.speed = speed
    }
}

/// The callbacks must arrive on the thread or queue that drives the pusher.
public protocol LiveLocationDocSink: AnyObject {
    func writeSample(
        _ config: LiveLocationConfig, _ sample: LiveLocationSample,
        onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    )

    func deleteDoc(
        _ config: LiveLocationConfig, onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    )
}

public enum LiveLocationDocument {
    /// `expiresAt` drives the Firestore TTL.
    private static let ttlMs: Int64 = 60 * 60 * 1_000

    /// All fields except `updatedAt`, which is a server timestamp and added by
    /// the writer.
    public static func fields(
        _ config: LiveLocationConfig, _ sample: LiveLocationSample, nowMs: Int64 = WallClock.nowMs()
    ) -> [String: Any] {
        var data: [String: Any] = [
            "uid": config.uid,
            "deviceId": config.deviceId,
            "deviceLabel": config.deviceLabel,
            "name": config.name,
            "email": config.email,
            "lat": sample.lat,
            "lng": sample.lng,
            "expiresAt": Date(timeIntervalSince1970: Double(nowMs + ttlMs) / 1_000),
        ]
        data["accuracy"] = sample.accuracy
        data["heading"] = sample.heading
        data["speed"] = sample.speed
        return data
    }
}
