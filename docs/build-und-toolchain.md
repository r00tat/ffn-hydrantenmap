# Build und Toolchain

Warum der Typecheck über TypeScript 7 läuft, wie der Turbopack-Cache wächst und
warum der Android-Build auf JDK 21 festgenagelt ist.

## TypeScript 6 und 7 parallel

Der Typecheck läuft über **TypeScript 7** (Go-Compiler, ~1,3s statt ~8,8s), das Paket
liegt als Alias `typescript7` in den devDependencies. `npm run typecheck` ruft es über den
expliziten Pfad `node_modules/typescript7/bin/tsc` auf — nicht über `npx tsc`, weil beide
Pakete ein `tsc`-Binary mitbringen und nicht garantiert ist, welches in
`node_modules/.bin/` landet.

Das Paket `typescript` bleibt bewusst bei **6.x**, weil `typescript@7` unter `.` nur noch
`lib/version.cjs` exportiert und die Compiler-API nicht mehr mitliefert:

- `typescript-eslint` (via `eslint-config-next`) crasht damit sofort
  (`TypeError: Cannot read properties of undefined (reading 'Cjs')`). Peer-Range ist
  `>=4.8.4 <6.1.0`; TS-7-Support ist dort abgelehnt, bis die stabile API in TS 7.1 kommt.
- `next build` löst `typescript/package.json` auf und nutzt dessen `bin.tsc`, prüft also
  weiterhin mit TS 6.

**Neue i18n-Schlüssel brauchen einen frischen `tsconfig.tsbuildinfo`.** Die
Message-Typen kommen über `src/global.d.ts` aus `messages/de.json`; TS 7
invalidiert seinen inkrementellen Cache bei einer Änderung an der JSON aber
nicht. `npm run typecheck` meldet den eben ergänzten Schlüssel dann weiter als
„not assignable to parameter of type NamespacedMessageKeys". Abhilfe:

```bash
rm -f tsconfig.tsbuildinfo && npm run typecheck
```

Sobald typescript-eslint auf der TS-7.1-API aufsetzt: `typescript` auf `^7` ziehen und den
`typescript7`-Alias samt `typecheck`-Pfad entfernen.

## Turbopack-Cache

Turbopack cacht auf Platte, getrennt nach Modus: `next dev` in `.next/dev/cache/turbopack`,
`next build` in `.next/cache/turbopack`. Beides ist seit 16.3 standardmäßig an und bringt
die Startup- und Memory-Gewinne von 16.3 überhaupt erst.

**Der Cache wird nie kompaktiert.** Gemessen an diesem Projekt wachsen pro Build ~3,7 MB
und 5 `.sst`-Dateien dazu (424 → 435 MB über vier Builds), es gibt keine
Größenbegrenzung, kein GC und kein Max-Age. Dazu ist das Verzeichnis an die Next-Version
gebunden (`v16.3.0-<hash>`) — ein Update legt ein neues an und lässt das alte liegen. Über
Monate summiert sich das auf Gigabyte. Bei Bedarf:

```bash
npm run clean:cache   # rm -rf .next/cache/turbopack .next/dev/cache/turbopack
```

Deshalb löscht `npm run dev` **nicht** mehr das ganze `.next` (vorher `rm -rf .next` vor
und nach dem Start) — das warf genau diesen Cache jedes Mal weg. Unter Next 16 ist das
unbedenklich, weil der Dev-Output unter `.next/dev/` liegt und die Prod-Artefakte
(`.next/server`, `.next/static`, Manifeste) unberührt bleiben: `next start` funktioniert
nach einer Dev-Session weiterhin.

Im **Docker-Build** ist der Build-Cache abgeschaltet (`DISABLE_TURBOPACK_BUILD_CACHE=1` im
Dockerfile, ausgewertet über `turbopackFileSystemCacheForBuild` in `next.config.js`): Die
Builder-Stage startet aus einer frischen Layer und nach unten kopiert werden nur
`.next/standalone` und `.next/static` — der Cache wäre ~430 MB, die geschrieben und nie
gelesen werden.

## iOS-Build

Braucht einen Mac mit Xcode: `npm run build:ios`, `npm run test:ios`. Aufbau,
Unterschiede zu Android und Aktivierung: [ios-app.md](ios-app.md).

## Android-Build (Capacitor)

**Web auf Capacitor 9, native App auf 8.** Die Pakete im Wurzelverzeichnis sind der
JavaScript-Teil der Plugins, die unter `capacitor/` der native. Die App lädt die Seite
vom Server, also trifft neues JavaScript ohnehin auf ältere installierte APKs. Beim
Sprung auf 9 blieben die vorhandenen Aufrufe gleich; neue Methoden aus 9
(`toggleEdgeGestureHandler`, `requireServices` …) fehlen nativ noch. Die Pakete im
Wurzelverzeichnis lassen sich nur gemeinsam anheben, jedes verlangt `@capacitor/core` 9.
Der native Teil ist eine eigene Migration (AGP 9, Gradle 9, Cordova-Module, System Bars).

Der native Android-Build läuft im Verzeichnis `capacitor/android/` über Gradle. Aktuell: **AGP 8.13.0**, **Gradle 8.14.3**.

**Wichtig: Build-JDK muss JDK 21 sein.** AGP 8.x unterstützt JDK 26 nicht — ein Build mit JDK 26 schlägt mit `JdkImageTransform`-Fehler beim Transformieren von `core-for-system-modules.jar` fehl.

```bash
cd capacitor/android
JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew :app:assembleDebug
```

Bei Aufrufen aus Tools (z.B. Capacitor Sync, Android Studio) muss `JAVA_HOME` ebenfalls auf JDK 21 zeigen. Wenn AGP/Gradle/Kotlin später aktualisiert werden, ist die JDK-Pinning-Anforderung in einem separaten Branch zu prüfen.

### R8 im Release-Build

Der Release-Build läuft mit R8 (`minifyEnabled true`, `proguard-android-optimize.txt`).
Anlass ist eine Product Requirement von Google Play, die ab **15. Februar 2027** gilt: Apps
mit mehr als 10 MB DEX-Code brauchen mindestens 25 % Abdeckung durch Optimierung,
Shrinking und Obfuscation, sonst drohen geringere Sichtbarkeit oder gesperrte Updates
(#930). Ohne R8 hatte das Bundle rund 19 MB DEX in drei Dateien, mit R8 sind es 4,3 MB in
einer — die App liegt damit unter der Schwelle, das Bundle schrumpft von 10,4 auf 5,5 MB.

Was dabei zu beachten ist:

- **Keep-Regeln kommen größtenteils mit.** `capacitor-android` behält jede Klasse, die von
  `com.getcapacitor.Plugin` erbt — auch die eigenen Plugins in `at.ffnd.einsatzkarte`.
  Die Plugins lädt Capacitor per `Class.forName` aus `capacitor.plugins.json`, deshalb
  müssen ihre Namen bleiben. Die Bridge-Methode `postMessage` hält die
  `@JavascriptInterface`-Regel aus `proguard-android-optimize.txt`; die Bridge-Klasse
  selbst darf umbenannt werden. Firebase und Play Services bringen eigene Regeln mit.
- **Annotationstypen von Capacitor ausdrücklich behalten.** Die consumer rules behalten
  die annotierten Plugin-Klassen, aber nicht `@CapacitorPlugin`, `@Permission`,
  `@PermissionCallback` und `@ActivityCallback` selbst. R8 im Full Mode entfernt sie
  dann ganz, `getPluginAnnotation()` liefert `null`, und jede Berechtigungsanfrage
  (Standort, Benachrichtigungen, Bluetooth) stürzt mit einer `NullPointerException` in
  `requestPermissionForAliases` ab. Der Build merkt davon nichts.
- **Keine POJOs für Firestore.** Die nativen Schreibpfade (Live-Standort, GPS-Track,
  Radiacode-Marker) übergeben Maps. Wer dort eine Klasse per `toObject`/`set(pojo)`
  (de)serialisiert, braucht eine Keep-Regel, sonst schreibt R8 die Feldnamen um.
- **`-dontwarn com.facebook.**`:** `@capacitor-firebase/authentication` bindet das
  Facebook-SDK nur `compileOnly` ein. Der Handler wird nie erzeugt, weil
  `capacitor.config.ts` nur `google.com` als Provider nennt. Kommt ein Provider dazu, der
  ein optionales SDK braucht, muss es über die `rgcfaInclude…`-Variable eingebunden werden.
- **`shrinkResources` bleibt aus.** Plugins wie `local-notifications` laden Icons per Name
  aus der JS-Konfiguration, die der Resource-Shrinker nicht sieht. Für die
  Play-Anforderung zählt nur DEX.
- **Crashlytics-Stacktraces:** Das Crashlytics-Gradle-Plugin lädt die Mapping-Datei bei
  jedem `bundleRelease` selbst hoch (Task `uploadCrashlyticsMappingFileRelease`) — auch bei
  lokalen Builds. Zeilennummern bleiben über `-keepattributes SourceFile,LineNumberTable`
  erhalten.

Prüfen nach einer Änderung an Plugins oder nativen Klassen: `./gradlew bundleRelease`
scheitert bei fehlenden Klassen schon im Task `minifyReleaseWithR8` mit
`missing_rules.txt`. Was der Build nicht findet, sind Klassen, die erst zur Laufzeit per
Name geladen werden — dafür in `app/build/outputs/mapping/release/mapping.txt` nachsehen,
ob ihr Name gleich geblieben ist, und den Release-Build auf einem Gerät starten
(`npm run install:android:prod`) — dabei mindestens eine Berechtigung anfragen.
Absturzmeldungen zeigt `npm run logs:android:app`: alle Logs des App-Prozesses über
dessen UID, also auch nach einem Neustart der App und samt `AndroidRuntime`.

### Randlose Anzeige (Edge-to-Edge)

Ab Android 15 zeigen Apps mit `targetSdk` ≥ 35 zwingend randlos an, und Google Play
mahnt Apps an, die das nicht auch auf älteren Versionen über `EdgeToEdge.enable()` tun
(#933). `MainActivity` ruft deshalb `EdgeToEdge.enable(this)` auf; das frühere
`WindowCompat.setDecorFitsSystemWindows(window, false)` ist damit überflüssig.
Statusleiste und Navigationsleiste werden durchsichtig, die Farbe der Symbole setzt
danach Capacitors SystemBars-Plugin.

**Die Abstände zu den Leisten setzt bis Android 14 die App selbst.** Capacitors
SystemBars-Plugin rückt die WebView nur ab API 35 ein (Padding an der
`SwipeRefreshLayout`, unten bei offener Tastatur deren Höhe statt der
Navigationsleiste). Darunter läge der Inhalt unter den Leisten. `MainActivity` wendet
deshalb unter API 35 dieselbe Regel eine Ebene höher an, am Layout um die
`SwipeRefreshLayout` (Regel in `SystemBarPadding`), damit Capacitors eigener Listener
bestehen bleibt. Weitergereicht werden die Insets ohne Systemleisten, deshalb setzt
Capacitor `--safe-area-inset-*` wie ab API 35 auf 0. Die Web-Oberfläche muss sich um
die Leisten nicht kümmern, solange der Viewport kein `viewport-fit=cover` setzt.

### 16-KB-Seitengröße

Seit Android 15 gibt es Geräte mit 16 KB großen Speicherseiten. Google Play verlangt,
dass native Bibliotheken (`.so`) dafür ausgerichtet sind. **Die App enthält derzeit
keinen nativen Code**: Im Release-Bundle liegt keine einzige `.so` (Stand Dezember
2026). Ein Hinweis der Play Console dazu bezieht sich auf einen älteren Build, eine
Änderung ist nicht nötig.

Kommt ein Plugin mit nativem Code dazu (z. B. ML Kit, SQLite, Kamera-Bibliotheken),
muss es mit NDK r28 oder neuer bzw. 16-KB-ausgerichtet gebaut sein. Prüfen:

```bash
unzip -l capacitor/android/app/build/outputs/bundle/release/app-release.aab | grep '\.so$'
# bei Treffern: APK bauen und die Ausrichtung prüfen
zipalign -c -P 16 -v 4 capacitor/android/app/build/outputs/apk/release/app-release.apk
```

## jsdom auf 30.0.1 festgenagelt

`package.json` pinnt `jsdom` **exakt** auf `30.0.1` — ohne Caret — und
`.github/dependabot.yml` ignoriert alles ab `30.1.0`. Grund ist keine Eigenheit
dieses Projekts, sondern ein Bruch zwischen vitest und jsdom:

Vitests jsdom-Umgebung reicht jsdom-`Blob`s an Nodes `fetch` weiter und holt
sich die Bytes dafür über ein privates Feld der jsdom-Implementierung. Gefunden
wird dieses Feld mit einem Scan über `Object.getOwnPropertySymbols` der
Blob-Instanz (`makeCompatBlob` in `packages/vitest/src/integrations/env/jsdom.ts`).
Ab **jsdom 30.1** liegt die Implementierung hinter einem privaten Klassenfeld
(`#impl`), der Scan liefert nichts mehr, und jeder Aufruf von
`URL.createObjectURL(blob)` — oder ein `Request` mit `FormData`, die einen Blob
enthält — stirbt mit:

```text
TypeError: Cannot read properties of undefined (reading '_buffer')
```

Im Testlauf trifft das `BugReportDialog`, der die Screenshot-Vorschauen über
`URL.createObjectURL` baut. Der Fehler fliegt außerhalb des Tests als
*unhandled error*, reißt aber den ganzen File-Lauf mit.

Verfolgt wird das upstream in
[vitest-dev/vitest#11294](https://github.com/vitest-dev/vitest/issues/11294);
der Fix steht in
[PR #11300](https://github.com/vitest-dev/vitest/pull/11300) und ist in
vitest 5.0.1 **noch nicht** enthalten. Sobald eine vitest-Version mit dem Fix
erscheint: Pin und Ignore-Regel wieder entfernen.
