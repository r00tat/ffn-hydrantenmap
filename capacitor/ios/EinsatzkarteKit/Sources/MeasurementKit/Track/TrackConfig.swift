public struct TrackConfig: Hashable, Sendable {
    public let firecallId: String
    public let layerId: String
    public let sampleRate: SampleRate
    public let deviceLabel: String
    public let creator: String
    public let firestoreDb: String

    public init(
        firecallId: String, layerId: String, sampleRate: SampleRate,
        deviceLabel: String, creator: String, firestoreDb: String
    ) {
        self.firecallId = firecallId
        self.layerId = layerId
        self.sampleRate = sampleRate
        self.deviceLabel = deviceLabel
        self.creator = creator
        self.firestoreDb = firestoreDb
    }
}

public struct LatLng: Hashable, Sendable {
    public let lat: Double
    public let lng: Double

    public init(lat: Double, lng: Double) {
        self.lat = lat
        self.lng = lng
    }
}
