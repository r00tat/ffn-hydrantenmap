package at.ffnd.einsatzkarte.gasdetector

import android.util.Log
import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import at.ffnd.einsatzkarte.radiacode.track.TrackWeather
import com.google.firebase.firestore.FirebaseFirestore
import java.time.Instant

class FirestoreGasMarkerWriter(dbName: String) : GasMarkerWriter {
    private val firestore: FirebaseFirestore =
        if (dbName.isBlank()) FirebaseFirestore.getInstance() else FirebaseFirestore.getInstance(dbName)

    override fun write(config: TrackConfig, reading: GasReading, position: LatLng) {
        val now = Instant.now().toString()
        val data = mapOf(
            "type" to "marker",
            "name" to reading.valuesText().ifEmpty { "Kein Messwert" },
            "layer" to config.layerId,
            "lat" to position.lat,
            "lng" to position.lng,
            "fieldData" to reading.fieldData(config.deviceLabel) + TrackWeather.fields(),
            "datum" to now,
            "created" to now,
            "creator" to config.creator,
            "zIndex" to System.currentTimeMillis(),
        )
        // Offline the SDK queues the write; the callback then comes later.
        firestore.collection("call").document(config.firecallId).collection("item")
            .add(data)
            .addOnFailureListener { Log.w("GasDetector", "marker write failed", it) }
    }
}
