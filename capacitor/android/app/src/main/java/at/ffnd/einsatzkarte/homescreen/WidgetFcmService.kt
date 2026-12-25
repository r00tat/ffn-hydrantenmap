package at.ffnd.einsatzkarte.homescreen

import at.ffnd.einsatzkarte.wear.WearStatePush
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Datennachrichten an die Widgets (src/server/widgets/sendWidgetUpdate.ts).
 * Benachrichtigungen zeigt der Dienst keine: Die Warnungen der
 * Atemschutzüberwachung kommen über ihren eigenen Weg.
 */
class WidgetFcmService : FirebaseMessagingService() {

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        when (data["type"]) {
            "atemschutz" -> {
                AtemschutzWidgetStore(this).applyPush(
                    firecallId = data["firecallId"].orEmpty(),
                    payload = data["payload"].orEmpty(),
                    revoked = data["revoked"] == "1",
                )
                AtemschutzWidgetProvider.renderAll(this)
                WearStatePush.push(this)
            }
            "zusagen" -> {
                ZusagenWidgetStore(this).applyPush(
                    firecallId = data["firecallId"].orEmpty(),
                    payload = data["payload"].orEmpty(),
                    revoked = data["revoked"] == "1",
                )
                ZusagenWidgetProvider.renderAll(this)
            }
        }
    }

    override fun onNewToken(token: String) {
        WidgetDevice.saveToken(this, token)
        HomeScreenPlugin.notifyRegistrationChanged()
    }
}
