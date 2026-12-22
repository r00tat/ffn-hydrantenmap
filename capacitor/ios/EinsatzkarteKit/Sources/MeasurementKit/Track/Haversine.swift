import Foundation

public enum Haversine {
    private static let earthRadiusM = 6_371_000.0

    public static func distanceMeters(_ latA: Double, _ lngA: Double, _ latB: Double, _ lngB: Double) -> Double {
        let dLat = radians(latB - latA)
        let dLng = radians(lngB - lngA)
        let sinLat = sin(dLat / 2)
        let sinLng = sin(dLng / 2)
        let a = sinLat * sinLat + cos(radians(latA)) * cos(radians(latB)) * sinLng * sinLng
        return earthRadiusM * 2 * asin(sqrt(a))
    }

    private static func radians(_ degrees: Double) -> Double { degrees / 180 * .pi }
}
