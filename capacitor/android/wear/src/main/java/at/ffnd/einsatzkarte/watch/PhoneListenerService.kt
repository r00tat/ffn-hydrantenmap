package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.WearPaths
import at.ffnd.einsatzkarte.wearlink.WearState
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.WearableListenerService

/** Receives the state while the app is closed (`WearStatePush` on the phone). */
class PhoneListenerService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        events.filter { it.type == DataEvent.TYPE_CHANGED && it.dataItem.uri.path == WearPaths.PUSHED_STATE }
            .mapNotNull { event -> event.dataItem.data?.let(WearState::parse) }
            .lastOrNull()
            ?.let { WatchApp.get(this).remember(it) }
    }
}
