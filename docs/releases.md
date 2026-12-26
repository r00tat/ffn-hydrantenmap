# Releases

Releases folgen **Semantic Versioning** mit Tag-Format `v<major>.<minor>.<patch>` (z.B. `v2.36.1`).

**Versionierung** basierend auf den Commits seit dem letzten Release:

- Nur `fix:` Commits → **Patch** (z.B. `v2.36.0` → `v2.36.1`)
- Mindestens ein `feat:` oder `enhancement` → **Minor** (z.B. `v2.36.1` → `v2.37.0`)
- Mindestens ein Breaking Change (`!` oder `BREAKING CHANGE:`) → **Major** (z.B. `v2.37.0` → `v3.0.0`)

**Release-Beschreibung** (Deutsch, Markdown):

1. History seit dem letzten Release-Tag prüfen: `git log <last-tag>..HEAD --oneline`
2. Zusammenfassung auf Deutsch verfassen
3. Kategorien aus `.github/release.yml` verwenden (🏕 Features, 🛠️ Enhancements, 🪲 Bugfixes, 👒 Dependencies)
4. Titel: `v<version> <Kurzbeschreibung auf Deutsch>`

Der Abschnitt **Zusammenfassung** ist nicht nur Zierde: Aus ihm baut
[android-release.yml](../.github/workflows/android-release.yml) den Text, den der
Play Store unter „Was ist neu" anzeigt. Play nimmt dort 500 Zeichen je Sprache —
längere Zusammenfassungen werden am letzten vollständigen Satz abgeschnitten und
mit „…" beendet. Die ersten Sätze sollten also für sich stehen und ohne
Vorwissen verständlich sein. Markdown wird entfernt, die Änderungsliste unter
„What's Changed" landet nicht im Store.

Builds ohne Release (Push auf `main`, manueller Alpha-Build) bekommen stattdessen
die Commit-Betreffs seit dem letzten Tag als Stichpunkte; `chore`, `ci`, `docs`,
`test`, `style`, `build` und `refactor` bleiben weg. Gebaut wird der Text von
[`buildPlayReleaseNotes`](../src/server/play/releaseNotes.ts).

Die Android-App wird nur neu gebaut und veröffentlicht, wenn sie sich seit dem
vorigen Release geändert hat. Als Änderung zählt alles unter `capacitor/` außer
`capacitor/ios/` und `capacitor/build-ios.sh`, dazu der Workflow selbst. Reine
Web-Änderungen lädt die App vom Server; im Play Store bleiben dann die bisherige
Version und ihr Text. Im PR gilt dasselbe je Push: Lief
[android-ci.yml](../.github/workflows/android-ci.yml) mit demselben Stand schon
durch, wird der Build übersprungen.

Schlug der Android-Build eines Releases fehl, holt man ihn mit dessen Version nach,
weil das nächste Release nur mit diesem Tag vergleicht:
`gh workflow run android-release.yml --ref v3.4.0 -f alpha=0 -f promote_to_production=true`.

Die iOS-App geht mit demselben Tag an TestFlight, sofern sie sich seit dem vorigen
Release geändert hat. Ist `IOS_STORE_RELEASE_ENABLED` gesetzt, wird sie danach auch für
den App Store eingereicht, mit derselben Zusammenfassung ohne die Sätze über andere
Plattformen ([ios-app.md](ios-app.md#app-store)).

```bash
gh release create v<version> --title "v<version> <Kurzbeschreibung>" --notes "$(cat <<'EOF'
## Zusammenfassung
<Beschreibung auf Deutsch>

## What's Changed
### 🏕 Features
* feat: ... by @r00tat in #<PR>

### 🪲 Bugfixes
* fix: ... by @r00tat in #<PR>

**Full Changelog**: https://github.com/r00tat/ffn-hydrantenmap/compare/<last-tag>...<new-tag>
EOF
)"
```
