package at.ffnd.einsatzkarte.watch

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull

object Positions {
    private const val MAX_AGE_MS = 15_000L
    private const val MAX_ACCURACY_M = 50f

    fun allowed(context: Context) = ContextCompat.checkSelfPermission(
        context, Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED

    /** `null` if there is no usable fix within [waitMs]. */
    @SuppressLint("MissingPermission")
    suspend fun current(context: Context, waitMs: Long): TrackPoint? {
        if (!allowed(context)) return null
        val cancel = CancellationTokenSource()
        return try {
            withTimeoutOrNull(waitMs) {
                LocationServices.getFusedLocationProviderClient(context).getCurrentLocation(
                    CurrentLocationRequest.Builder()
                        .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                        .setMaxUpdateAgeMillis(MAX_AGE_MS)
                        .setDurationMillis(waitMs)
                        .build(),
                    cancel.token,
                ).await()
            }?.takeIf { it.hasAccuracy() && it.accuracy <= MAX_ACCURACY_M }?.let { TrackPoint(it.latitude, it.longitude) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        } finally {
            cancel.cancel()
        }
    }
}
