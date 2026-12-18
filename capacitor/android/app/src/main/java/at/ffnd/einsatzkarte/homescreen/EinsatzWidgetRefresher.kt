package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Holt den jüngsten Einsatz aus Firestore, wenn die App geschlossen ist —
 * dieselbe Abfrage wie `useLastFirecall` in src/hooks/useFirecall.ts:
 * `deleted == false`, Gruppe aus dem Claim `groups`, neuester zuerst. Ein
 * Einsatz-Gast (Claim `firecall`) liest nur seinen einen Einsatz.
 *
 * Geht nur mit nativer Anmeldung: Das native Firebase-SDK ist nach einer
 * Google-Anmeldung angemeldet (googleAuthAdapter mit `skipNativeAuth: false`).
 * Ohne sie bleibt der Stand, den die offene App zuletzt übergeben hat.
 */
object EinsatzWidgetRefresher {

    private const val TAG = "EinsatzWidget"

    /** Firestore lässt in `whereIn` höchstens 30 Werte zu. */
    private const val MAX_GROUPS = 30

    /** Länger hält ein Broadcast mit `goAsync` nicht durch. */
    private const val TIMEOUT_MS = 9_000L

    fun refresh(context: Context, onDone: () -> Unit) {
        val appContext = context.applicationContext
        val store = EinsatzWidgetStore(appContext)
        val done = AtomicBoolean(false)
        val finish = {
            if (done.compareAndSet(false, true)) {
                EinsatzWidgetProvider.renderAll(appContext)
                onDone()
            }
        }
        Handler(Looper.getMainLooper()).postDelayed({ finish() }, TIMEOUT_MS)

        val dbName = store.firestoreDb
        val user = FirebaseAuth.getInstance().currentUser
        if (dbName == null || user == null) {
            Log.i(TAG, "refresh skipped: db=${dbName != null} user=${user != null}")
            finish()
            return
        }
        val db = if (dbName.isBlank()) FirebaseFirestore.getInstance()
        else FirebaseFirestore.getInstance(dbName)

        user.getIdToken(false)
            .addOnSuccessListener { token ->
                val groups = (token.claims["groups"] as? List<*>)
                    ?.filterIsInstance<String>()
                    .orEmpty()
                val guestFirecall = token.claims["firecall"] as? String
                val onDoc = { doc: DocumentSnapshot? ->
                    doc?.let { toData(it) }?.let { store.save(it) }
                    finish()
                }
                when {
                    groups.isNotEmpty() -> db.collection("call")
                        .whereEqualTo("deleted", false)
                        .whereIn("group", groups.take(MAX_GROUPS))
                        .orderBy("date", Query.Direction.DESCENDING)
                        .limit(1)
                        .get()
                        .addOnSuccessListener { onDoc(it.documents.firstOrNull()) }
                        .addOnFailureListener { fail(it, finish) }
                    !guestFirecall.isNullOrBlank() -> db.collection("call")
                        .document(guestFirecall)
                        .get()
                        .addOnSuccessListener { onDoc(it.takeIf { d -> d.exists() }) }
                        .addOnFailureListener { fail(it, finish) }
                    else -> finish()
                }
            }
            .addOnFailureListener { fail(it, finish) }
    }

    private fun fail(error: Exception, finish: () -> Unit) {
        Log.w(TAG, "refresh failed, keeping the last state", error)
        finish()
    }

    private fun toData(doc: DocumentSnapshot): EinsatzWidgetData = EinsatzWidgetData(
        id = doc.id,
        name = doc.getString("name").orEmpty(),
        art = doc.getString("art") ?: "einsatz",
        description = doc.getString("description").orEmpty(),
        dateMs = FirecallTimeParser.parse(doc.getString("date")),
        abrueckenMs = FirecallTimeParser.parse(doc.getString("abruecken")),
        updatedAtMs = System.currentTimeMillis(),
    )
}
