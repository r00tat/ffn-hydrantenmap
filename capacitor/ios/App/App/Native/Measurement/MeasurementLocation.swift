import CoreLocation
import MeasurementKit
import os

/// The one location manager of the measurement services. It runs while at least
/// one of them uses it; the updates are also what keeps the app alive with a
/// locked screen.
///
/// Consumers call it and get their fixes on `MeasurementQueue.shared`; the
/// manager itself belongs to the main thread.
final class MeasurementLocation: NSObject, CLLocationManagerDelegate {
    static let shared = MeasurementLocation()

    /// iOS starts with the last known position, which can be hours old.
    private static let maxAge: TimeInterval = 15
    private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "MeasurementLocation")

    private var consumers: [String: (CLLocation) -> Void] = [:]
    private var lastFix: CLLocation?

    private var manager: CLLocationManager?
    private var isWanted = false
    private var askedForAccuracy = false

    func acquire(_ owner: String, _ onFix: @escaping (CLLocation) -> Void) {
        guard consumers[owner] == nil else { return }
        consumers[owner] = onFix
        if let lastFix, Self.isCurrent(lastFix) { onFix(lastFix) }
        if consumers.count == 1 { DispatchQueue.main.async { self.setWanted(true) } }
    }

    func release(_ owner: String) {
        guard consumers.removeValue(forKey: owner) != nil, consumers.isEmpty else { return }
        lastFix = nil
        DispatchQueue.main.async { self.setWanted(false) }
    }

    private static func isCurrent(_ location: CLLocation) -> Bool {
        abs(location.timestamp.timeIntervalSinceNow) <= maxAge
    }

    private func setWanted(_ wanted: Bool) {
        isWanted = wanted
        askedForAccuracy = false
        if manager == nil {
            let created = CLLocationManager()
            created.desiredAccuracy = kCLLocationAccuracyBest
            created.distanceFilter = kCLDistanceFilterNone
            created.pausesLocationUpdatesAutomatically = false
            manager = created
            created.delegate = self
        }
        update()
    }

    private func update() {
        guard let manager else { return }
        let allowed = [.authorizedAlways, .authorizedWhenInUse].contains(manager.authorizationStatus)
        if isWanted && allowed {
            manager.allowsBackgroundLocationUpdates = true
            manager.showsBackgroundLocationIndicator = true
            manager.startUpdatingLocation()
            requestFullAccuracy(manager)
        } else {
            if isWanted { log.warning("no location permission") }
            manager.stopUpdatingLocation()
            manager.allowsBackgroundLocationUpdates = false
        }
    }

    /// With "Genauer Standort" switched off iOS reports positions that are
    /// kilometres away. Asks once per recording; the key is in Info.plist.
    private func requestFullAccuracy(_ manager: CLLocationManager) {
        guard manager.accuracyAuthorization == .reducedAccuracy, !askedForAccuracy else { return }
        askedForAccuracy = true
        manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Measurement") { [log] error in
            if let error { log.warning("full accuracy not available: \(error.localizedDescription)") }
        }
    }

    /// The permission may be granted only after the recording was started.
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { update() }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard manager.accuracyAuthorization == .fullAccuracy,
              let fix = locations.last, fix.horizontalAccuracy >= 0, Self.isCurrent(fix) else { return }
        MeasurementQueue.shared.async {
            guard !self.consumers.isEmpty else { return }
            self.lastFix = fix
            self.consumers.values.forEach { $0(fix) }
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        log.warning("location failed: \(error.localizedDescription)")
    }
}

extension CLLocation {
    var latLng: LatLng { LatLng(lat: coordinate.latitude, lng: coordinate.longitude) }

    /// `nil` once the fix is too old for this use.
    func current(for use: FixAge) -> CLLocation? { use.accepts(timestamp) ? self : nil }

    /// Core Location marks unknown values as negative.
    var liveSample: LiveLocationSample {
        LiveLocationSample(
            lat: coordinate.latitude,
            lng: coordinate.longitude,
            accuracy: horizontalAccuracy >= 0 ? horizontalAccuracy : nil,
            heading: course >= 0 ? course : nil,
            speed: speed >= 0 ? speed : nil
        )
    }
}
