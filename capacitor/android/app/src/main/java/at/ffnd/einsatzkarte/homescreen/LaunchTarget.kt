package at.ffnd.einsatzkarte.homescreen

import at.ffnd.einsatzkarte.R

/**
 * Ein Ziel des Schnellstarts: App-Shortcut (`res/xml/shortcuts.xml`) und
 * Schnellstart-Widget öffnen damit eine Seite der Web-App.
 *
 * Dieselben Ziele in derselben Reihenfolge wie `src/common/launchTargets.ts`;
 * `launchTargets.test.ts` liest diese Datei und vergleicht. Deshalb die
 * Einträge unten immer mit benannten Argumenten, `id` zuerst und `path`
 * zuletzt.
 */
data class LaunchTarget(
    val id: String,
    val labelRes: Int,
    val iconRes: Int,
    /** Pfad der eigenen Seite, an die Server-URL gehängt (StartPath). */
    val path: String,
) {
    companion object {
        val ALL: List<LaunchTarget> = listOf(
            LaunchTarget(
                id = "assistant",
                labelRes = R.string.shortcut_assistant_short,
                iconRes = R.drawable.ic_shortcut_assistant,
                path = "/map?start=assistant",
            ),
            LaunchTarget(
                id = "diary",
                labelRes = R.string.shortcut_diary_short,
                iconRes = R.drawable.ic_shortcut_diary,
                path = "/tagebuch?start=diary",
            ),
            LaunchTarget(
                id = "map",
                labelRes = R.string.shortcut_map_short,
                iconRes = R.drawable.ic_shortcut_map,
                path = "/map",
            ),
            LaunchTarget(
                id = "einteilung",
                labelRes = R.string.shortcut_einteilung_short,
                iconRes = R.drawable.ic_shortcut_einteilung,
                path = "/einteilung",
            ),
            LaunchTarget(
                id = "fahrtenbuch",
                labelRes = R.string.shortcut_fahrtenbuch_short,
                iconRes = R.drawable.ic_shortcut_fahrtenbuch,
                path = "/fahrtenbuch",
            ),
            LaunchTarget(
                id = "lager",
                labelRes = R.string.shortcut_lager_short,
                iconRes = R.drawable.ic_shortcut_lager,
                path = "/geraete",
            ),
        )

        fun byId(id: String?): LaunchTarget? = ALL.firstOrNull { it.id == id }
    }
}
