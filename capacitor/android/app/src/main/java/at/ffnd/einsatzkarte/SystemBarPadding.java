package at.ffnd.einsatzkarte;

/**
 * Abstände der WebView zu den Systemleisten bei randloser Anzeige.
 *
 * <p>Die App zeigt randlos an ({@code EdgeToEdge.enable}). Ab Android 15
 * (API 35) rückt Capacitors SystemBars-Plugin die WebView selbst um
 * Statusleiste, Navigationsleiste, Display-Ausschnitt und Tastatur ein.
 * Darunter tut es das nicht, der Inhalt läge unter den Leisten. Diese Klasse
 * liefert für ältere Versionen dieselbe Regel, damit die App auf allen
 * Versionen gleich aussieht.
 *
 * <p>Bewusst frei von Android-Abhängigkeiten, damit die Regel als reiner
 * JVM-Unit-Test prüfbar ist.
 */
public final class SystemBarPadding {

    /** Ab hier rückt Capacitor selbst ein (Build.VERSION_CODES.VANILLA_ICE_CREAM). */
    static final int CAPACITOR_HANDLES_INSETS_FROM_SDK = 35;

    private SystemBarPadding() {}

    /** @return {@code true}, wenn die App die Abstände selbst setzen muss. */
    public static boolean needsOwnInsets(int sdkInt) {
        return sdkInt < CAPACITOR_HANDLES_INSETS_FROM_SDK;
    }

    /**
     * Abstände links, oben, rechts, unten. Unten gilt bei offener Tastatur
     * deren Höhe statt der Navigationsleiste — wie bei Capacitor ab API 35.
     */
    public static int[] padding(int left, int top, int right, int bottom, int imeBottom, boolean imeVisible) {
        return new int[] {left, top, right, imeVisible ? imeBottom : bottom};
    }
}
