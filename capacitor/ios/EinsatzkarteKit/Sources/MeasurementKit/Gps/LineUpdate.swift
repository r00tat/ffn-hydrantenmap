import Foundation
import os

/// A line item extended by one point.
public struct LineUpdate {
    public let positionsJson: String
    public let destLat: Double
    public let destLng: Double
    public let distance: Double

    /// Fields to update on the line item.
    public var fields: [String: Any] {
        ["positions": positionsJson, "destLat": destLat, "destLng": destLng, "distance": distance]
    }

    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "GpsTrack")

    /// Unreadable existing positions count as empty.
    public static func compute(existingPositionsJson: String?, lat: Double, lng: Double) -> LineUpdate {
        var points: [[Double]] = []
        if let json = existingPositionsJson, !json.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            if let parsed = parse(json) {
                points = parsed
            } else {
                log.warning("positions parse failed, length \(json.count)")
            }
        }
        points.append([lat, lng])
        let distance = zip(points, points.dropFirst()).reduce(0.0) { sum, pair in
            sum + Haversine.distanceMeters(pair.0[0], pair.0[1], pair.1[0], pair.1[1])
        }
        let json = "[" + points.map { "[\($0[0]),\($0[1])]" }.joined(separator: ",") + "]"
        return LineUpdate(positionsJson: json, destLat: lat, destLng: lng, distance: distance)
    }

    private static func parse(_ json: String) -> [[Double]]? {
        guard let points = try? JSONDecoder().decode([[Double]].self, from: Data(json.utf8)),
              points.allSatisfy({ $0.count == 2 }) else { return nil }
        return points
    }
}
