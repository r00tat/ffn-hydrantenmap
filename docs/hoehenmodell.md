# Eigenes Höhenmodell

Grundlage der Höhenlinien und der Höhenprofile in der Löschwasserförderung. Diese Datei
hält das „warum" fest, das sich aus dem Code nicht ableiten lässt — und die Messwerte, auf
denen die Entscheidungen beruhen.

## Datenquelle

**BEV ALS-DGM 1 m**, Airborne-Laserscan-Geländemodell des Bundesamts für Eich- und
Vermessungswesen, unter `https://data.bev.gv.at/download/ALS/DTM/20190915/`.

- Lizenz **CC BY 4.0**. Die Namensnennung „Datenquelle: Bundesamt für Eich- und
  Vermessungswesen (BEV)" ist **Lizenzbedingung**, keine Höflichkeit. Sie steht in der
  Legende des Layers, an der Layer-Attribution der Karte und auf der Datenschutzseite.
  Wer die Legende umbaut, muss sie mitnehmen.
- Der Pfad trägt das Datum der Veröffentlichung, `20190915`. **Es gibt neuere Ausgaben**
  (nachgesehen am 30.12.2026: 20210401, 20220915, 20230915, 20240915 und 20250915, die letzte
  mit anderen Dateinamen). Der Import bleibt auf 2019, damit neue und bestehende Kacheln an
  der Landesgrenze zusammenpassen. Ein Wechsel heißt: `BEV_EPOCH` in
  [src/server/terrain/bevSource.ts](../src/server/terrain/bevSource.ts) ändern, **alles** neu
  bauen und den Prefix auf `v2` heben (siehe „Version"). Wer die Detailstufe großflächig
  erweitern will, sollte das vorher entscheiden, sonst wird sie zweimal gebaut.
- Höhen in **EVRF2000** (orthometrisch), Koordinaten in **EPSG:3035** (ETRS89-LAEA).
- Je Datei eine 50-km-Kachel: BigTIFF, 50001 × 50001 Pixel, `float32`, LZW, intern in
  256 × 256 gekachelt, nodata `−9999`. Das sind rund 9,6 GB je Datei.

Das Land Burgenland bietet dasselbe Laserscan-Material als DGM mit 50 cm Raster an, aber
**nur als ZIP je Gemeinde** (~617 MB je Stück, zusammen über 100 GB). Für eine landesweite
Aufbereitung ist das die falsche Verpackung; das BEV liefert dieselbe Fläche über
Range-Requests in rund 15 GB übertragener Daten.

## Warum HTTP-Range und kein Volldownload

Die Quelldateien sind 9,6 GB groß, gebraucht wird davon immer nur ein Ausschnitt. TIFF macht
das möglich, weil die Kachelverzeichnisse am Dateianfang stehen:

- `TileOffsets` bei Byte-Offset **452**, `TileByteCounts` bei **307780**, je 38.416 Einträge
  (196 × 196 interne Kacheln).
- Beides liegt damit in den ersten rund **615 KB**. Ein einziger Range-Request holt das
  Verzeichnis, danach wird kachelweise nachgeladen.

Gemessen: ein 256-m-Ausschnitt kostet **207 KB** statt 9,6 GB.

Der Leser dafür steht in [src/server/terrain/bigtiff.ts](../src/server/terrain/bigtiff.ts) —
inklusive einer eigenen TIFF-LZW-Dekodierung, weil das Projekt kein GDAL und keine
GeoTIFF-Bibliothek hat. Er weist ausdrücklich ab, was er nicht kann (Big-Endian, klassisches
TIFF, andere Kompression, Predictor, andere Datentypen als `float32`), statt still falsche
Zahlen zu liefern. Eine Fixture mit einer **echten** BEV-Kachel prüft ihn gegen von Hand
nachgerechnete Kennwerte.

**Die Dateien enthalten ihre eigene Bildpyramide** (2, 4, 8 … 256 m, je Stufe der Mittelwert
aus 2 × 2 Pixeln). Aus dem 2-m-Bild entsteht die Übersichtsstufe, siehe „Woher die Übersicht
kommt".

## Welche Bundesländer

Burgenland, Niederösterreich, Wien und Steiermark. Wien steht dabei, weil es als Enklave
sonst ein Loch in Niederösterreich wäre. Welche davon gebaut werden, und welche mit Detail,
sagen Parameter des Imports — die Kosten liegen um Größenordnungen auseinander.

Die Grenze des Burgenlands kommt wie bisher aus den Gemeindeflächen des GIS Burgenland, damit
die Auswahl der bestehenden 4.385 Blöcke gleich bleibt. Die übrigen Länder kommen aus dem
**Verwaltungsgrenzen-Datensatz des BEV** (VGD, Stichtag 01.10.2026, EPSG:31287, CC BY 4.0,
dieselbe Namensnennung), siehe
[src/server/terrain/stateBoundaries.ts](../src/server/terrain/stateBoundaries.ts).

| Land | Detailblöcke (1 km²) | Übersichtsblöcke (100 km²) |
| --- | --- | --- |
| Burgenland | 4.385 | 73 |
| Niederösterreich | 19.842 | 242 |
| Wien | 490 | 9 |
| Steiermark | 16.943 | 214 |
| zusammen, jeder einmal | **40.940** | **479** |

### Was welcher Umfang kostet

| Umfang | neue Detailblöcke | Übertragung vom BEV | neuer Speicher | Laufzeit |
| --- | --- | --- | --- | --- |
| (a) Übersicht überall, Detail nur Burgenland | 0 | 39,9 GB | 0,6 GB | rund 2 h |
| (b) dazu Detail im 10-km-Streifen | 2.514 | + 8,5 GB | + 1,0 GB | + 0,5 h |
| (b) dazu Detail im 25-km-Streifen | 6.009 | + 20,3 GB | + 2,6 GB | + 1,2 h |
| (c) Detail überall | 36.555 | + 128,9 GB | + 22,3 GB | + 7,2 h |

**Gemessen** sind die Blockzahlen und die Übertragung (Summe der Kachellängen aus den
Verzeichnissen der Quelldateien). **Hochgerechnet** sind Speicher und Laufzeit: aus einer
Probe von 36 Detail- und 7 Übersichtsblöcken im Weinviertel, in der Oststeiermark, am Hochtor
und am Dachstein, über die Hangneigung auf alle Blöcke übertragen. Eine Detailkachel hat dort
im Schnitt 320 KB, 449 KB, 1.355 KB und 1.160 KB — die Alpen kosten das Drei- bis Vierfache
der Ebene. Für die steilsten Klassen stehen nur zwölf Kacheln in der Rechnung.

Plattenplatz braucht der Import nur in der Größe des Ergebnisses. Rohdaten hebt er bloß noch
mit `--keep-raw` auf, das wären 4 MB je Detailblock (146 GB bei (c)).

## Höhendatum: EVRF2000 gegen müA

**Das ist die heikelste Stelle des Modells.**

Das BEV liefert EVRF2000-Höhen. Die Pegelstände der Seen und Flüsse werden in Österreich in
**müA** (Meter über Adria, Gebrauchshöhen) geführt. Beides zu verwechseln heißt, eine
Wasserfläche systematisch um etwa 0,4 m zu verschieben — bei Wassertiefen von 0,3 bis 1 m der
Unterschied zwischen „Straße frei" und „Straße unter Wasser".

Die amtliche Transformation ist **EPSG:9275** („GHA height to EVRF2000 Austria height") in
Form des **BEV-Höhen-Grids** (`Hoehen_Grid_CSV.zip`, 1,4 MB, 396.319 Punkte im 465-m-Raster,
Koordinaten in EPSG:4312). Die Spalte `HOEHENDIFFERENZ` wird von der orthometrischen Höhe
**abgezogen**: `Adria = EVRF2000 − HOEHENDIFFERENZ`. Der von uns geführte Zuschlag ist das
negierte Feld.

Gemessen über das Burgenland-Fenster (43.391 Gitterpunkte):

| Größe | Wert |
| --- | --- |
| Mittel | **0,410 m** |
| Spanne | 0,337 bis 0,476 m, also **13,9 cm** |
| Nord-Süd-Trend | **9,8 cm** (Süd niedriger) |
| West-Ost-Trend | **6,0 cm** |

**Ein Festwert genügt damit nicht.** Die Schwankung ist nicht Rauschen, sondern ein
systematischer Trend; ein Skalar würde je nach Ort um bis zu 7 cm falsch liegen. Der Index
trägt deshalb ein **Gitter**, auf 5 km neu abgetastet. Das ergibt
21 × 35 Zellen, ein Byte je Zelle über einer Basis — **980 base64-Zeichen** im Index.

Gegen alle amtlichen Punkte geprüft trifft es im Mittel auf **1,2 mm**, in 99 % der Fälle auf
9 mm, höchstens liegt es 31 mm daneben (die frühere Angabe „unter 1 mm" stimmte nicht). Ein
Gitter mit 2,5 km ist kaum besser: der Rest sind örtliche Sprünge des amtlichen Felds.

**Für die Nachbarländer gibt es ein zweites Gitter**, `adriaOffsetWide`. Zwischen Ebene und
Alpen beträgt die Spanne 44,6 cm und passt bei 1 mm nicht mehr in ein Byte; das weite Gitter
zählt deshalb in 2-mm-Schritten (`stepMm`). Mittel 3,0 mm, 99 % auf 23 mm, höchstens 57 mm. Es
steht in einem eigenen Feld, weil ältere Clients `stepMm` nicht kennen und jeden Wert halb so
groß läsen: sie behalten das Burgenland-Gitter und haben außerhalb wie bisher keinen Zuschlag.

Gegenprobe, die verworfen wurde: eine eigene Regression gegen das Burgenland-DGM (das seine
Höhen in Adria/EPSG:5778 führt) ergab am Prüfpunkt **+0,391 m** gegen amtlich **+0,452 m** —
6 cm Abweichung, innerhalb ihrer eigenen Streuung. Die amtliche Größe gewinnt, und die
Regression samt dem Herunterladen von Gemeinde-ZIPs ist entfallen.

**Ein Vergleich von Seeflächen ist kein Datumstest.** Der Wasserspiegel des Neusiedler Sees
schwankt jahreszeitlich um Dezimeter, und die Befliegung hat einen Stand, den der Pegel
nicht kennt. Eine so gefundene Differenz mischt Datum und Wasserstand.

Folgen:

- **Höhenlinien und Löschwasserförderung sind davon unberührt.** Beide rechnen mit
  *Unterschieden*; ein gemeinsamer Versatz kürzt sich heraus. Deshalb liefert
  `TerrainSample.heightM` bewusst EVRF2000 und **nicht** müA — ein stillschweigend
  zugeschlagener halber Meter wäre in einem Profil nicht zu erkennen.
- **Für das Wasserstandsmodell ist der Zuschlag tragend**, weil dort eine absolute Höhe
  gegen einen Pegelstand verglichen wird. Er ist deshalb schon jetzt im Index, damit dieses
  Modell ihn nicht erfinden muss.

Erzeugt wird das Gitter mit:

```bash
npm run terrainCalibrate -- --cache .terrain-cache [--step-km 5]
```

Es schreibt beide Gitter: `terrain-calibration.json` (Burgenland) und
`terrain-calibration-wide.json`. Ohne das zweite baut der Import kein Nachbarland.

Das Skript warnt, wenn die Spanne über 10 cm liegt — genau der Fall, in dem ein Festwert
nicht mehr genügt.

## Kachelschema: EPSG:3035, keine Web-Mercator-Kacheln

Die Blöcke liegen im **Quell-Koordinatensystem** und nicht in einem Web-Mercator-Raster.
Gründe:

- **Keine Umprojektion beim Import.** Ein Web-Mercator-Raster hieße, 4.385 km² durch eine
  Resampling-Stufe zu schicken und dabei Höhen zu interpolieren, die niemand prüft.
- **Eine Zelle ist exakt 1 m × 1 m.** LAEA ist flächentreu; in Web Mercator ist eine Zelle
  auf 48° Breite rund 1,5 m breit und ändert ihre Größe mit der Breite. Für eine
  Reibungsrechnung über Streckenmeter ist das die falsche Grundlage.
- **Die Blocknamen sind die der Quelle.** `CRS3035RES1000mN2653000E4778000` sagt ohne
  Umrechnung, woher der Block kommt.

Der Preis: der Client muss projizieren. Das kostet `proj4` und ist in
[src/common/terrain/projection.ts](../src/common/terrain/projection.ts) eine Funktion.

Ein **Hillshade-Layer** bliebe davon unberührt und wäre separat möglich — er würde aus
denselben Blöcken gerechnet oder als eigene, vorgerenderte Bilderkachel ausgeliefert. Er ist
nicht Teil dieser Arbeit.

Das Pixelgitter eines Blocks ist an der **Südwestecke** ausgerichtet: Spalte 0 auf `block.e`,
Zeile `sizePx-1` auf `block.n`. Das ist keine Willkür — mit der Ausrichtung an der
Nordwestecke lag die Pixelmitte auf `n + sizeM` rechnerisch schon im nördlichen Nachbarblock,
dessen Zeilen sie aber nicht enthielten. Das ergab eine Rasterweite breite Zeile ohne Höhe an
jeder Blockgrenze: in Höhenlinien ein feiner Riss, im Profil ein einzelnes `null`. Siehe
`pixelInBlock` in [src/common/terrain/grid.ts](../src/common/terrain/grid.ts).

## Stufen und Größen

| Stufe | Raster | Schrittweite | Block | Bitmap (Burgenland) | Blöcke im Burgenland |
| --- | --- | --- | --- | --- | --- |
| `detail` | 1 m | 10 cm | 1 km², 1000 × 1000 px | 80 × 151 | 4.385 von 12.080 |
| `overview` | 10 m | 10 cm | 100 km², 1000 × 1000 px | 9 × 16 | 73 |

Die 4.385 sind ausgezählt: so viele der 12.080 Blöcke der Bounding-Box berühren eine der
171 Gemeindeflächen des Landes.

**Beide Stufen mit 10 cm.** Zunächst waren für `detail` 5 cm vorgesehen, mit dem Argument,
die Quelle sei genauer. Sie ist es nicht: das BEV gibt für das ALS-DGM ±10 cm an, eine
feinere Stufung kodiert Rauschen. Bezahlt hätte man es trotzdem, weil die PNG-Entropie mit
der Zahl der unterschiedlichen Werte je Kachel wächst. Gemessen an zwei Blöcken im bewegten
Südburgenland (108 bzw. 148 m Relief je km²):

| Block | 5 cm | 10 cm |
| --- | --- | --- |
| `N2653000E4778000` | 848 KiB | 566 KiB |
| `N2653000E4779000` | 493 KiB | 324 KiB |

Ein Drittel weniger, bei unveränderten Höhen — dieselben Minima und Maxima auf die
Schrittweite gerundet, dieselbe Nodata-Fläche.

Gemessen am fertigen Bestand: die Detailstufe des Burgenlands hat **1,47 GB**, die Übersicht
**42 MB**, also 0,58 MB je Block. Die Höhenvarianz treibt die Entropie: 0,2 MiB je km² im
flachen Seewinkel, 0,55 MiB im Hügelland, bis 1,8 MB in den Alpen.

## Kodierung: Terrain-RGB

`h = base + (R · 65536 + G · 256 + B) · step`, `base` und `step` stehen **im Index**, nicht im
Code. Ein Wechsel der Präzision ist damit eine reine Neuerzeugung der Kacheln.

- **8-Bit-RGB und nicht 16-Bit-Graustufen**, obwohl beide gleich groß komprimieren: der
  Browser wirft 16-Bit-PNG beim Dekodieren ins Canvas auf 8 Bit ab. Die Präzision wäre
  verloren, ohne dass es auffiele.
- **`createImageBitmap(blob, { colorSpaceConversion: 'none' })` ist nicht optional.** Ohne
  das Flag darf der Browser Farbmanagement anwenden — die Höhen sind dann verschoben, und
  das Bild sieht dabei völlig richtig aus. Beim Schreiben gilt dasselbe von der anderen
  Seite: die PNGs werden **ohne** `iCCP`/`gAMA`/`sRGB`-Chunks geschrieben.
- `nodata` ist der reservierte Wert `0xFFFFFF` und darf **nie** als Höhe durchgehen. Aus
  nodata = 0 m würde im Wasserstandsmodell eine überflutete Fläche, wo überhaupt keine Daten
  vorliegen.

## Verfügbarkeit als Bitmap, nicht als Liste

Der Client muss wissen, welche Blöcke es gibt: sonst kostet jede Abfrage nahe der
Landesgrenze einen 404-Roundtrip, und **offline ist ein 404 nicht von „nicht im Cache" zu
unterscheiden**.

Die Blöcke liegen auf einem regulären Gitter; eine Liste von IDs kodiert dieselbe Information
redundant. Ein Bit je Gitterzelle, MSB-first, durchgehend gepackt (kein Zeilenpadding):

- `detail`: 80 × 151 = 12.080 Bit = 1.510 Byte = **2.016 base64-Zeichen**. Dieselben 4.385
  Blocknamen als JSON-Liste wären rund **150 KB** — ein Blockname ist 31 Zeichen lang.
- Der ganze Index samt Versatzgitter ist damit **4,2 KB** (gemessen am erzeugten
  `index.json`). Mit der Detailstufe aller vier Länder wächst allein deren Bitmap auf
  258 × 266 Bit = 11,4 KB; dazu kommen das weite Versatzgitter (4,6 KB) und die Bitmaps der
  Länder. Grenzen und Bitmap liest der Client aus dem Index, auch der schon ausgelieferte.

Zusätzlich ist der Zugriff ein Bit-Index statt eines Set-Lookups über tausende Strings.

Kein Zeilenpadding auf Byte-Grenzen, weil die Formel `zeile * cols + spalte` das voraussetzt.
Bei 80 Spalten kostet Padding zufällig nichts — 80 ist durch 8 teilbar —, bei jeder anderen
Landesgrenze schon, und beide Seiten müssten dieselbe Annahme treffen. Die Annahme steht
deshalb im Kommentar von
[src/common/terrain/availability.ts](../src/common/terrain/availability.ts).

## Import

```bash
# Einmalig: das Versatzgitter EVRF2000 → müA
npm run terrainCalibrate -- --cache .terrain-cache

# Dann die Kacheln
# Vorschau: Blockzahlen je Land, lädt keine Höhen
npm run terrainImport -- --cache .terrain-cache --states all --plan --no-upload

# (a) Übersicht überall, Detail nur im Burgenland
npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland --no-upload

# (b) dazu Detail in einem Streifen von 10 oder 25 km um das Burgenland
npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland --detail-strip-km 10 --no-upload

# (c) Detail überall
npm run terrainImport -- --cache .terrain-cache --states all --detail-states all --no-upload
```

`--states` und `--detail-states` nehmen `all`, `none` oder eine Liste
(`burgenland,niederoesterreich`). Vorbelegung für beide ist `burgenland`. Der Streifen zählt nur
innerhalb der mit `--states` gewählten Länder. `--limit N` und `--blocks <datei>` bauen eine
Probe.

- Der Import ist **wiederaufsetzbar**: fertige Kacheln im Cache werden nicht neu gebaut.
  Ein Abbruch kostet nur die laufende Kachel. `Strg-C` ist der vorgesehene Weg, ihn zu
  unterbrechen — derselbe Befehl setzt fort, wo er stand.
- **Geschrieben wird über `.tmp` und `rename`**, sowohl die rohen `.f32` als auch die PNGs.
  Ohne das hinterließe ein Abbruch mitten im Schreiben eine halbe Datei, die beim nächsten
  Lauf als fertig gilt: eine löchrige Kachel oder verschobenes Gelände, ohne dass irgendwo
  ein Fehler gemeldet wird. Beim Lesen wird die Länge zusätzlich geprüft — eine
  abgeschnittene Rohdatei aus einem älteren Lauf wird verworfen und neu geladen.
- `--no-upload` baut ohne Anmeldedaten; der Firebase-Admin wird erst im Upload-Zweig
  importiert.
- Ohne `terrain-calibration.json` **bricht der Import ab**, statt einen Festwert zu
  erfinden. Ein geratener Skalar würde im Wasserstandsmodell später als Messwert gelesen.

### Wie schnell er läuft

Ein Detailblock kostet rund **eine Sekunde** (zuletzt 0,7 s, ein Übersichtsblock 14,7 s): etwa 400 ms für seine bis zu 25 Quellkacheln, 200 ms
LZW-Dekodierung, 85 ms PNG. Landesweit sind das etwa 1,5 Stunden.

Der Engpass war lange keiner von beiden. Bis dahin holte `buildBlock` die Kacheln **eine
nach der anderen**, und die Ratenbegrenzung schrieb 100 ms Mindestabstand vor — 25 Kacheln
hintereinander waren damit 2,5 s Wartezeit je Block, in der Praxis 5 bis 12 s. Gemessen
liefert der BEV-Dienst eine Kachel in 45 ms, bei acht gleichzeitigen Anfragen in 13 ms.
Seither fordert `buildBlock` die Kacheln eines Blocks **gleichzeitig** an; wie viele davon
wirklich laufen, entscheidet allein die Ratenbegrenzung in
[bevSource.ts](../src/server/terrain/bevSource.ts) (acht gleichzeitig, 25 ms Abstand).

Damit ist der Import CPU-gebunden, nicht netzgebunden. Mehr Parallelität beim Laden bringt
nichts mehr — über acht gleichzeitige Anfragen wird der Dienst langsamer, nicht schneller.
Wirksam ist dabei die Grenze von acht: der Mindestabstand von 25 ms greift bei gleichzeitigen
Anfragen nicht (gemessen 1.600 Anfragen in 13 s).

### Woher die Übersicht kommt

**Aus dem 2-m-Bild der Quelldateien, flächengewichtet auf 10 m gemittelt** — nicht mehr aus
den rohen Detailblöcken. Früher brauchte jeder Übersichtsblock hundert Detailblöcke; für die
Nachbarländer hätte das geheißen, auch ohne Detailstufe 129 GB zu übertragen und 146 GB
Rohdaten zu lagern, nur um sie zu verkleinern. Aus dem 2-m-Bild sind es 39,9 GB und keine
Rohdaten.

Verglichen an vier Blöcken mit der alten Rechnung: kein systematischer Versatz, RMSE 1,2 bis
2,8 cm, größte Einzelabweichung 0,3 m an Geländekanten. Noch gröbere Bilder wären billiger,
aber schlechter: aus dem 4-m-Bild sind es bis 8 cm RMSE, aus dem 8-m-Bild bis 23 cm.

Zwei Folgen:

- **Die Reihenfolge ist frei.** `--level overview` läuft auf einem leeren Cache, und
  „zurückgestellte" Blöcke gibt es nicht mehr.
- **Ein Übersichtsblock enthält alles, was das BEV dort hat**, auch jenseits der gewählten
  Länder. 27 der 73 Burgenland-Blöcke reichen über die Grenze; bisher waren sie dort leer.
  Kommt später ein Land dazu, muss kein bestehender Block neu gebaut werden.

### Rollout in Etappen

`--level` beschränkt auch den **Upload**. Der Index geht immer vollständig hoch; er beschreibt
ohnehin, was im Cache liegt. Damit lässt sich die Übersichtsstufe zuerst ausrollen, ohne auf
die 1,5 GiB der Detailstufe zu warten:

```bash
# 1. Alles bauen, nichts hochladen. Der lange Teil.
npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland --no-upload

# 2. Übersichtsstufe hoch.
npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland --level overview

# 3. Detailstufe hinterher.
npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland --level detail
```

**Zuerst die App ausrollen, dann hochladen.** Ein älterer Client liest den neuen Index zwar
richtig, aber er zeigt dort, wo nur die Übersicht vorliegt, beim Hineinzoomen „keine Daten",
und sein Offline-Knopf lädt die Übersicht **aller** Länder (rund 580 MB statt 42).

Schritte 2 und 3 bauen nichts Neues, weil die Kacheln im Cache liegen — sie laden nur hoch.
Wo die Detailstufe fehlt, antwortet die Übersicht, siehe „Wo es nur die Übersicht gibt".

### Upload

Der Upload braucht zwei Umgebungsvariablen. Das Skript ist einfaches Node und liest
`.env.local` **nicht** von selbst:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=config/service_account.json
export GOOGLE_CLOUD_PROJECT=<projekt-id>

npm run terrainImport -- --cache .terrain-cache --states all --detail-states burgenland
```

- Ziel ist der Default-Bucket `<projekt>.appspot.com`. Den gibt es je Projekt genau einmal,
  dev und prod teilen ihn sich — die Kacheln werden also nur einmal hochgeladen und von
  beiden Umgebungen gelesen. Liegt `NEXT_PUBLIC_FIREBASE_APIKEY` in der Umgebung, prüft der
  Import den Bucket gegen die Client-Konfiguration und bricht bei Abweichung ab.
- **Schon übertragene Kacheln werden übersprungen.** Der Upload listet den Prefix einmal auf
  und überträgt nur, was fehlt; ein Abbruch kostet damit nichts. Übersprungen wird anhand des
  Zielpfads, und der trägt die Modellversion. Wer innerhalb einer Version neu kodiert hat,
  braucht `--reupload`.
- Übertragen wird zu acht gleichzeitig. Der Index geht immer zuletzt und immer vollständig
  hoch — er beschreibt, was im Cache liegt.
- Das Dienstkonto braucht Schreibrecht auf den Bucket (`roles/storage.objectAdmin`). Gelesen
  wird ohne Anmeldung, siehe unten.

**Die Leseregel muss ausgerollt sein.** `terrain/` ist in [storage.rules](../storage.rules)
öffentlich lesbar, aber diese Datei geht über **Terraform** live, nicht über
`firebase deploy` — mit dem nächsten Merge auf `main`. Vor dem Merge kann hochgeladen werden
(das Admin-SDK geht an den Regeln vorbei), nur lesen kann der Client die Kacheln dann noch
nicht.

Umfang: die Detailstufe des Burgenlands sind **1,47 GB** in 4.385 Objekten, die Übersicht aller
vier Länder rund **0,6 GB** in 479.

Der Cache-Ordner enthält:

| Eintrag | Inhalt |
| --- | --- |
| `hoehen-grid.csv` | entpacktes BEV-Höhen-Grid |
| `terrain-calibration.json`, `terrain-calibration-wide.json` | die Versatzgitter |
| `burgenland-gemeinden.json` | Gemeindeflächen aus dem GIS Burgenland |
| `bev/*.info.json` | Kachelverzeichnisse der Quelldateien |
| `states/*.json` | Blocklisten der übrigen Länder |
| `raw/*.f32` | rohe `float32`-Blöcke, nur mit `--keep-raw`; vorhandene werden gelesen |
| `out/` | die fertigen PNGs und `index.json` |

Der Ausschnitt kommt aus den **Gemeindeflächen**, nicht aus einer Bounding-Box: die Box
hätte 12.080 Blöcke, die Flächen 4.385. Ein Block zu viel kostet ein halbes MB, ein Block zu
wenig ein Loch in der Karte — bei Zweifel wird der Block aufgenommen. Die Gemeindeflächen
sind dabei nur die **Maske**, keine Ladeeinheit: geladen wird immer blockweise über
Range-Requests, und der Import läuft über die Blockliste, nicht über Gemeinden.

**Der Index wird aus dem Ausgabeverzeichnis gebaut**, nicht aus dem, was der laufende Import
erzeugt hat. Sonst schriebe ein Lauf mit `--level detail` eine leere Übersichts-Bitmap und
die schon hochgeladenen Übersichtskacheln wären für jeden Client verschwunden; ein Lauf mit
`--level overview` meldete umgekehrt alle 4.385 Kandidaten der Detailstufe als vorhanden, und
jeder Client hätte sie einzeln als 404 abgeholt. Siehe
[src/server/terrain/terrainIndex.ts](../src/server/terrain/terrainIndex.ts).

## Auslieferung und Version

`terrain/v1/index.json`, `terrain/v1/detail/CRS3035RES1000mN{n}E{e}.png`,
`terrain/v1/overview-2/CRS3035RES10000mN{n}E{e}.png`. Der Prefix
`terrain/` ist in `storage.rules` **öffentlich lesbar**: es sind CC-BY-Daten ohne
Schutzbedarf, und tausende Kacheln können keine Download-Tokens tragen, ohne den Cache des
Service Workers unbrauchbar zu machen — und der trägt den Hochwasserfall.

**Der Pfad trägt eine Version.** Ohne sie liefern Service-Worker- und CDN-Caches nach einer
Neuerzeugung eine Mischung aus alter und neuer Kodierung aus. Das fällt nicht auf, es
verschiebt nur stillschweigend die Höhen. Eine neue Kachelversion wird ausgerollt, indem
`TERRAIN_VERSION` in
[src/common/terrain/terrainPaths.ts](../src/common/terrain/terrainPaths.ts) erhöht, neu
importiert und die alte Version nach einer Übergangszeit gelöscht wird. Die Kacheln selbst
liegen mit `max-age=31536000, immutable`, der Index mit `max-age=300`.

**Die Nachbarländer brauchen kein `v2`, die Übersicht aber ein neues Verzeichnis.** Die Kodierung
ist dieselbe, und die Detailkacheln des Burgenlands bleiben Bit für Bit gleich — `v2` hieße,
1,47 GB ohne Änderung noch einmal hochzuladen und von jedem Gerät neu laden zu lassen. Geändert
haben sich nur die Übersichtsblöcke an der Grenze. Unter demselben Namen ersetzt, lieferten die
Caches dort weiter die alte Kachel: der Service Worker 30 Tage, der HTTP-Cache bis zu einem Jahr.
Das wären keine falschen Höhen, aber leere Flächen genau an der Landesgrenze, neben Kacheln, die
dieselbe Stelle schon kennen. Die Übersicht liegt deshalb unter `overview-2/`; den Pfad liest der
Client aus `pathTemplate` im Index, auch der schon ausgelieferte. Alt und Neu mischen sich nicht.
`terrain/v1/overview/` (42 MB) bleibt für Geräte mit altem Index stehen und kann nach einer
Übergangszeit gelöscht werden.

**Wer offline vorgeladen hat, muss es einmal wiederholen**: nach dem neuen Index fragt der Client
nach `overview-2/`, und das alte Paket wird nicht mehr gelesen.

**Die Cache-Regeln des Service Workers müssen die ersten in `cachePatterns` bleiben.**
Firebase Storage liegt auf `firebasestorage.googleapis.com` und fiele sonst unter die
bestehende `NetworkOnly`-Regel für `googleapis`. Die Offlinefähigkeit wäre wirkungslos, ohne
dass irgendwo ein Fehler auftaucht. Siehe
[src/worker/patterns.ts](../src/worker/patterns.ts) und
[docs/service-worker-pwa.md](service-worker-pwa.md).

Ein Test in `blockStore.test.ts` hält die erzeugte URL gegen diese Regel fest: greift
`/o/terrain%2F` nicht mehr, schlägt er fehl.

**Der Index steht unter einer eigenen Regel, und zwar bewusst nicht unter `CacheFirst`.**
Er liegt unter demselben Prefix, und eine gemeinsame Regel auf `/o/terrain%2F` nahm ihn
mit — `CacheFirst` liefert dann bis zum Ablauf der Frist aus dem Cache und das
`max-age=300` des Index ist wirkungslos. Ein Gerät, das den Index einmal geholt hat,
bekommt danach jeden Nachimport erst nach Wochen zu sehen: die neuen Kacheln stehen im
Bucket, aber die alte Verfügbarkeits-Bitmap kennt sie nicht, und `hasBlock` liefert für
sie `false`, ohne dass irgendwo ein Fehler auftaucht. Der Index läuft deshalb unter
`StaleWhileRevalidate` im eigenen Cache `terrain-index` — offline weiter verfügbar, online
beim nächsten Aufruf aufgefrischt.

**Die Kacheln werden 30 Tage gehalten**, nicht länger. Der Pfad ist versioniert, die
Inhalte ändern sich innerhalb einer Version nicht — die Frist ist also kein Frischeproblem,
sondern eine Frage des Kontingents. Bei 512 Einträgen und 0,2 bis 0,65 MB je Kachel steht
dieser eine Cache für bis zu rund 230 MB, in den Alpen für mehr; ein Monat trägt jede
Einsatzlage.

**Die Übersicht ab `overview-2/` hat ihren eigenen Cache** `terrain-overview` (640 Einträge). Sie
ist das Offline-Paket und hat bis zu 479 Kacheln; im gemeinsamen Cache würde das Ansehen der
Detailstufe sie Stück für Stück verdrängen, und bemerkt würde das erst im Einsatz ohne Netz.

### Das Offline-Paket

Im Profil wird **je Bundesland** gewählt, vorbelegt ist nur das Burgenland (rund 56 MB; auch die
Fläche jenseits der Grenze in seinen Blöcken ist jetzt gefüllt). Dazu kämen rund 269 MB für
Niederösterreich, 325 MB für die Steiermark und 8 MB für Wien. Die Größen stehen als `regions` im
Index, gemessen an den fertigen Kacheln; Blöcke an einer Landesgrenze werden nur einmal geladen.
Ein Index ohne `regions` kennt nur das Burgenland und wird wie bisher ganz geladen.

## Client

Alles Rechnen läuft im Worker
([src/workers/terrain.worker.ts](../src/workers/terrain.worker.ts)). Höhenlinien über einen
Kartenausschnitt sind Millionen Zellen Arbeit; im Hauptthread stünde die Karte für Sekunden.
Der Worker hält außerdem den **einzigen** Blockcache — ein dekodierter Detailblock ist 4 MB,
und zwei Instanzen wären zwei Kopien derselben Kacheln.

- Die Höhenabfrage sucht die vier Nachbarpixel **einzeln in ihrem jeweiligen Block**. Aus
  einem gemeinsamen Block gelesen bliebe an jeder Blockkante ein halber Meter ohne Antwort.
- Fehlt einer der vier Nachbarn, ist das Ergebnis `null`. Aus drei Werten interpoliert wäre
  es eine erfundene Höhe, und die ist in einem Profil nicht von einer echten zu
  unterscheiden.
- Die Abfrage nimmt je Punkt die **feinste** verfügbare Stufe. An der Landesgrenze und
  solange erst die Übersichtsstufe hochgeladen ist, läge sonst die halbe Strecke ohne
  Höhe da. Welche Stufe
  geantwortet hat, steht in `TerrainSample.level` und wird im Rechner ausgewiesen.
- Höhenlinien werden auf einem **zusammengesetzten** Gitter über den ganzen Ausschnitt
  gerechnet, nicht blockweise: sonst wäre jede Linie an jeder Blockgrenze in eine eigene
  zerlegt. Die Stufe wählt ein Zellbudget (2,5 Mio. Zellen) statt einer Zoomschwelle.

### Wo es nur die Übersicht gibt

Höhenlinien und 3D-Ansicht rechnen auf einem zusammengesetzten Gitter **einer** Stufe. Beim
Hineinzoomen passt die Detailstufe ins Zellbudget, in den Nachbarländern gibt es sie aber nicht
überall. `buildBestMosaic` in
[src/common/terrain/terrainMosaic.ts](../src/common/terrain/terrainMosaic.ts) nimmt dann die
Übersicht und füllt an der Grenze die Lücken der Detailstufe daraus auf. Die Legende nennt die
**gröbste** beteiligte Stufe: eine Ansicht, die zur Hälfte aus 10 m Raster besteht, darf nicht
„Raster 1 m" behaupten. An der Nahtstelle können die Linien einen kleinen Versatz haben.

### Steiles Gelände

`contourThresholds` hört nach 400 Schwellen auf, von unten gezählt. In der Ebene kommt da nichts
hin; am Hochtor (1.278 bis 2.369 m auf einem Bildschirm) endeten die Linien bei 1 m Äquidistanz auf
1.677 m, und der ganze Gipfel stand ohne Linie da, als wäre er flach. `drawableEquidistance` nimmt
deshalb die nächstgröbere übliche Äquidistanz, sobald es mehr als 200 Höhen würden. Die Legende
zeigt den Wert, der gezeichnet ist, und sagt dazu, dass er gröber ist als gewählt.

`cellRanges` merkt sich außerdem je 16 × 16 Zellen die Spanne der Höhen, damit eine Schwelle nur
die Zellen besucht, die sie schneiden kann. Das Ergebnis ist dasselbe. Gemessen in Node auf einem
Mac (ein Tablet ist langsamer; das Zeitlimit des Clients sind 20 s):

| Ausschnitt | vorher | jetzt |
| --- | --- | --- |
| Hochtor, Detail, 1.200 m, 1 m gewählt | 8,8 s, oben abgeschnitten | 0,44 s, 10 m |
| Alpen, Übersicht, 9 km, 10 m | 2,8 s | 1,2 s |
| Oststeiermark, Detail, 1.200 m, 1 m | 2,2 s | 0,37 s |
| Weinviertel, Detail, 1.200 m, 0,5 m | 3,5 s | 0,60 s |

Die Kodierung trägt die Höhen ohne Änderung (24 bit zu 10 cm; der höchste Punkt der gelesenen
Quelldateien liegt bei rund 3.320 m), und die Farbrampe ist ohnehin auf den Ausschnitt gedehnt.

### Darstellung der Höhenlinien

Die Regeln stehen in [src/components/Map/layers/hoehenlinien.ts](../src/components/Map/layers/hoehenlinien.ts),
ohne React und Leaflet, damit sie für sich prüfbar sind.

**Die Farbe kommt aus der Höhe im sichtbaren Ausschnitt**, nicht aus einer festen Spanne.
Das ist eine Entscheidung gegen die klassische Höhenschichtfarbe, und der Grund steht im
Gelände: gemessen über die Übersichtsstufe reicht das Modell von 106,1 m bis 882,2 m, ein
Quadratkilometer Seewinkel bei Podersdorf deckt davon 5,7 m ab und der Wagram westlich von
Neusiedl — das steilste Gelände im Ausrückebereich — 58,7 m. Auf eine feste Rampe über
776 m gerechnet bekämen im Einsatzgebiet alle Linien praktisch denselben Ton. Die Spanne
des Ausschnitts liefert `terrainContours` als `minM`/`maxM` mit; sie ist weiter als die
Linien, weil die tiefste Linie über dem tiefsten Punkt liegt.

Die Rampe läuft über den **Farbton** (Cyan → Grün → Bernstein → Orange → Rot), nicht über
die Helligkeit. Ein Verlauf hell→dunkel verschwindet je nach Untergrund an einem der beiden
Enden — auf dem Luftbild das dunkle, auf der hellen Karte das helle.

Die Töne sind **kräftig und hell**, nicht gedeckt. Eine Höhenlinie ist gut einen Pixel breit
und liegt über Luftbild oder Karte, nicht auf weißem Papier; gedeckte Farben, die auf einem
Entwurf noch angenehm wirken, verschwinden dort. Den Kontrast nach unten liefert nicht die
Linienfarbe, sondern eine **Kontur** unter der Linie (`contourCasingColor`, halbdurchlässiges
Schwarz) — das Mittel, mit dem jede Karte über Bildmaterial arbeitet. Sie liegt nur unter den
Zähllinien: unter jeder Linie wäre sie bei 0,5 m Äquidistanz die doppelte Zeichenlast, und
ein Ausschnitt im flachen Gelände hat dort über tausend Linienstücke.

Die **Beschriftung** nimmt den Farbton ihrer Linie, aber auf eine lesbare Helligkeit gebracht
(`contourLabelColor`): ein Strich verzeiht schwachen Kontrast, eine Ziffer nicht.

**Der Preis dieser Wahl sind zwei Angaben, die deshalb Pflichtteil sind und nicht Beiwerk:**

- Die **Legende** beschriftet die Enden der Rampe in Metern. Ohne sie ist die Farbe eine
  Ordnung ohne Werte, und nach dem nächsten Verschieben der Karte steht derselbe Ton für
  eine andere Höhe.
- Die **Höhe an der Linie**, gesetzt über `labelAnchors` und `thinLabels`. Gerechnet wird in
  Bildschirmpixeln, nicht in Koordinaten: ob zwei Beschriftungen aneinanderstoßen, hängt am
  Zoom. Kurze Linien bleiben unbeschriftet, lange bekommen mehrere; je Rasterzelle bleibt
  eine stehen, und lange Linien kommen zuerst dran.

**Zähllinien hängen an der Äquidistanz, nicht am ganzen Meter** (`indexInterval`: 0,5 m → 2,
1 → 5, 2 → 10, 5 → 25, 10 → 50, 20 → 100, 50 → 250). Bei 10 m Äquidistanz ist sonst jede Höhe ein ganzer Meter,
also jede Linie eine Zähllinie — und jede bekäme eine Beschriftung.

Ob eine Fläche eine Kuppe oder eine Senke ist, sagt die Farbe mit: der innere Ring einer
Senke ist kühler als der Ring außen herum. Böschungsschraffen sind deshalb nicht nötig.

## Löschwasserförderung

Die Förderung nimmt zuerst das eigene Modell und fällt auf OpenTopoData (EU-DEM 25 m)
zurück. Jede Quelle hat ihre eigene Abtastung — 10 m gegen 50 m, weil OpenTopoData 100 Punkte
je Anfrage nimmt —, und am Element steht, welche verwendet wurde: `elevationSource`,
`elevationLevel`, `elevationSpacing`.

Ein gespeichertes Profil wird mit der Abtastweite nachgebildet, die an ihm steht, nicht mit
der gewünschten. Sonst passte ein bestehendes 50-m-Profil nie zur feinen Abtastung und die
Karte fragte bei jedem Render neu ab. **Bestehende Leitungen behalten deshalb ihr Profil aus
EU-DEM**, bis sich etwas an ihnen ändert oder im Rechner „erneut versuchen" gedrückt wird;
welche Quelle dahintersteht, weist der Rechner aus.

Siehe [docs/loeschwasserfoerderung.md](loeschwasserfoerderung.md).

## Was hier nicht drin ist

- **Das Wasserstandsmodell** (Anforderung 3 von #727) steht in
  [docs/wasserstandsmodell.md](wasserstandsmodell.md). Es nutzt die Detailstufe und die
  Blockmathematik von hier; das Versatzgitter braucht es nur für die **Anzeige** in müA, weil
  es mit Differenzen rechnet. Die **Dammbruch-Simulation** bleibt außen vor.
- **Die 3D-Ansicht** steht in [docs/gelaende-3d.md](gelaende-3d.md). Sie rechnet aus denselben
  Blöcken, aber auf einem eigenen Gitter in Web Mercator.
- **Hillshade.** Wäre aus denselben Blöcken möglich, ist aber keine Anforderung.
- **Ein Eintrag in der Interpolations-Registry.** Das Höhenmodell ist eine Rasterquelle, kein
  interpolierter Messwert; #727 nimmt das ausdrücklich aus.
