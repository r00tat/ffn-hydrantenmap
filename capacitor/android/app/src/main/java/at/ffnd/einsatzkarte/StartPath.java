package at.ffnd.einsatzkarte;

import java.net.URL;

/**
 * Startpfad eines App-Shortcuts (z. B. „Einteilung" → {@code /einteilung}).
 *
 * <p>Der Shortcut trägt nur den Pfad, nicht die ganze Adresse: Die Server-URL
 * kann in den Einstellungen überschrieben sein (Dev-Server), und der Shortcut
 * soll dann dorthin führen. Der Pfad wird an den Ursprung der Server-URL
 * gehängt; ein Pfad der Server-URL selbst fällt weg.
 *
 * <p>Bewusst frei von Android-Abhängigkeiten, damit die Logik als reiner
 * JVM-Unit-Test prüfbar ist.
 */
public final class StartPath {

    /** Name des Extras im Shortcut-Intent ({@code res/xml/shortcuts.xml}). */
    public static final String EXTRA = "at.ffnd.einsatzkarte.START_PATH";

    private StartPath() {}

    /**
     * @return die vollständige Adresse oder {@code null}, wenn Pfad oder
     *     Server-URL nicht taugen. Nur Pfade der eigenen Seite: ein Pfad mit
     *     {@code //} oder {@code /\} wäre im Browser eine fremde Adresse.
     */
    public static String resolve(String serverUrl, String path) {
        if (path == null || !path.startsWith("/")) return null;
        if (path.startsWith("//") || path.startsWith("/\\")) return null;
        if (!ServerUrlValidation.isValidHttpUrl(serverUrl)) return null;
        try {
            URL url = new URL(serverUrl.trim());
            return url.getProtocol() + "://" + url.getAuthority() + path;
        } catch (Exception ex) {
            return null;
        }
    }
}
