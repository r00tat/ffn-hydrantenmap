package at.ffnd.einsatzkarte.watch

/** Why the phone app did not answer. */
enum class ConnectionProblem {
    /** No phone in reach, e.g. Bluetooth is off. */
    NO_PHONE,

    /** The phone is there, but not a version of the app that knows the watch. */
    NO_APP,
    NO_ANSWER,
}

/** What the user has to do before the watch app is of use. */
enum class SetupHelp(val text: Int, val opensStore: Boolean = false) {
    CONNECT_PHONE(R.string.help_connect_phone),
    INSTALL_APP(R.string.help_install_app, opensStore = true),
    OPEN_APP(R.string.help_open_app),
    SIGN_IN(R.string.help_sign_in),
    SELECT_FIRECALL(R.string.help_select_firecall),
}

/** `null` if nothing is missing, or while the watch is still trying. */
fun setupHelp(state: WatchUiState): SetupHelp? = when (state.reachable) {
    null -> null
    false -> when (state.connectionProblem) {
        ConnectionProblem.NO_PHONE -> SetupHelp.CONNECT_PHONE
        ConnectionProblem.NO_APP -> SetupHelp.INSTALL_APP
        ConnectionProblem.NO_ANSWER, null -> SetupHelp.OPEN_APP
    }
    true -> when {
        state.phone?.signedIn != true -> SetupHelp.SIGN_IN
        state.phone.firecall == null -> SetupHelp.SELECT_FIRECALL
        else -> null
    }
}
