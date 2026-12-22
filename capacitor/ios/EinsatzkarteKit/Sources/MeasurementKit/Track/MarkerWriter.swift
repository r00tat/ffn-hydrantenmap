public struct MarkerWriteResult: Hashable, Sendable {
    public let docId: String
    public let lat: Double
    public let lng: Double
    public let timestampMs: Int64
    public let dosisleistungUSvH: Double
    public let cps: Double
    public let layerId: String

    public init(
        docId: String, lat: Double, lng: Double, timestampMs: Int64,
        dosisleistungUSvH: Double, cps: Double, layerId: String
    ) {
        self.docId = docId
        self.lat = lat
        self.lng = lng
        self.timestampMs = timestampMs
        self.dosisleistungUSvH = dosisleistungUSvH
        self.cps = cps
        self.layerId = layerId
    }
}

/// The callbacks must arrive on the thread or queue that drives the recorder.
public protocol MarkerWriter: AnyObject {
    func write(
        config: TrackConfig,
        measurement: Measurement,
        lat: Double,
        lng: Double,
        onSuccess: @escaping (MarkerWriteResult) -> Void,
        onFailure: @escaping (Error) -> Void
    )
}

/// Documents in `call/{firecallId}/item`, field by field as on Android.
public enum MarkerDocument {
    public static func radiacode(
        config: TrackConfig, measurement: Measurement, lat: Double, lng: Double, nowMs: Int64 = WallClock.nowMs()
    ) -> [String: Any] {
        var fieldData: [String: Any] = [
            "dosisleistung": measurement.dosisleistungUSvH,
            "cps": measurement.cps,
            "device": config.deviceLabel,
        ]
        fieldData["dosisleistungErrPct"] = measurement.dosisleistungErrPct
        fieldData["cpsErrPct"] = measurement.cpsErrPct
        return marker(
            name: "\(JavaFormat.fixed(measurement.dosisleistungUSvH, decimals: 3)) µSv/h",
            config: config, lat: lat, lng: lng, fieldData: fieldData, nowMs: nowMs
        )
    }

    public static func gas(
        config: TrackConfig, reading: GasReading, position: LatLng, nowMs: Int64 = WallClock.nowMs()
    ) -> [String: Any] {
        let values = reading.valuesText()
        return marker(
            name: values.isEmpty ? "Kein Messwert" : values,
            config: config, lat: position.lat, lng: position.lng,
            fieldData: reading.fieldData(deviceLabel: config.deviceLabel), nowMs: nowMs
        )
    }

    private static func marker(
        name: String, config: TrackConfig, lat: Double, lng: Double, fieldData: [String: Any], nowMs: Int64
    ) -> [String: Any] {
        let now = WallClock.iso(nowMs)
        return [
            "type": "marker",
            "name": name,
            "layer": config.layerId,
            "lat": lat,
            "lng": lng,
            "fieldData": fieldData.merging(TrackWeather.fields(nowMs: nowMs)) { _, weather in weather },
            "datum": now,
            "created": now,
            "creator": config.creator,
            "zIndex": nowMs,
        ]
    }
}
