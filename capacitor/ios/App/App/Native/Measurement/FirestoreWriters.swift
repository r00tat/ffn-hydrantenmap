import FirebaseFirestore
import MeasurementKit
import os

private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "MeasurementStore")

private func database(_ name: String) -> Firestore {
    let name = name.trimmingCharacters(in: .whitespaces)
    return name.isEmpty || name == "(default)" ? Firestore.firestore() : Firestore.firestore(database: name)
}

/// Firestore answers on the main queue, the recorders live on the measurement
/// queue. Offline the answer only comes after the write reached the server.
private func finish(
    _ operation: String, onSuccess: @escaping () -> Void = {}, onFailure: @escaping (Error) -> Void = { _ in }
) -> (Error?) -> Void {
    { error in
        MeasurementQueue.shared.async {
            guard let error else { return onSuccess() }
            log.warning("\(operation) failed: \(error.localizedDescription)")
            onFailure(error)
        }
    }
}

final class FirestoreMarkerWriter: MarkerWriter {
    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func write(
        config: TrackConfig, measurement: MeasurementKit.Measurement, lat: Double, lng: Double,
        onSuccess: @escaping (MarkerWriteResult) -> Void, onFailure: @escaping (Error) -> Void
    ) {
        let doc = firestore.collection("call").document(config.firecallId).collection("item").document()
        let result = MarkerWriteResult(
            docId: doc.documentID, lat: lat, lng: lng, timestampMs: measurement.timestampMs,
            dosisleistungUSvH: measurement.dosisleistungUSvH, cps: measurement.cps, layerId: config.layerId
        )
        doc.setData(
            MarkerDocument.radiacode(config: config, measurement: measurement, lat: lat, lng: lng),
            completion: finish("marker write", onSuccess: { onSuccess(result) }, onFailure: onFailure)
        )
    }
}

final class FirestoreGasMarkerWriter: GasMarkerWriter {
    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func write(config: TrackConfig, reading: GasReading, position: LatLng) {
        firestore.collection("call").document(config.firecallId).collection("item").document().setData(
            MarkerDocument.gas(config: config, reading: reading, position: position),
            completion: finish("gas marker write")
        )
    }
}

final class FirestoreLineUpdater: LineUpdater {
    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func append(
        firecallId: String, lineId: String, lat: Double, lng: Double, ts: Int64,
        onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        let doc = firestore.collection("call").document(firecallId).collection("item").document(lineId)
        doc.getDocument { snapshot, error in
            guard let snapshot else {
                return finish("line read", onFailure: onFailure)(error ?? CocoaError(.fileReadUnknown))
            }
            // A long track takes a while to parse, which must not happen on main.
            MeasurementQueue.shared.async {
                let update = LineUpdate.compute(
                    existingPositionsJson: snapshot.get("positions") as? String, lat: lat, lng: lng
                )
                doc.updateData(
                    update.fields, completion: finish("line update", onSuccess: onSuccess, onFailure: onFailure)
                )
            }
        }
    }
}

final class FirestoreLiveLocationDocWriter: LiveLocationDocSink {
    private let firestore: Firestore
    private var legacyCleaned = false

    init(_ dbName: String) { firestore = database(dbName) }

    func writeSample(
        _ config: LiveLocationConfig, _ sample: LiveLocationSample,
        onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        var data = LiveLocationDocument.fields(config, sample)
        data["updatedAt"] = FieldValue.serverTimestamp()
        document(config, config.docId).setData(data, merge: true, completion: finish(
            "live location write",
            onSuccess: {
                if !self.legacyCleaned {
                    self.legacyCleaned = true
                    self.deleteLegacy(config)
                }
                onSuccess()
            },
            onFailure: onFailure
        ))
    }

    func deleteDoc(
        _ config: LiveLocationConfig, onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        deleteLegacy(config)
        document(config, config.docId).delete(
            completion: finish("live location delete", onSuccess: onSuccess, onFailure: onFailure)
        )
    }

    private func deleteLegacy(_ config: LiveLocationConfig) {
        guard let id = config.legacyDocId else { return }
        document(config, id).delete(completion: finish("legacy live location delete"))
    }

    private func document(_ config: LiveLocationConfig, _ id: String) -> DocumentReference {
        firestore.collection("call").document(config.firecallId).collection("livelocation").document(id)
    }
}
