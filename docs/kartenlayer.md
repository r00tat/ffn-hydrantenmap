# Kartenlayer und ihre Dienste

Grund- und Overlay-Layer der Karte stehen in
[src/components/Map/tiles.ts](../src/components/Map/tiles.ts) und werden in
[Map.tsx](../src/components/Map/Map.tsx) über `TileLayer` (XYZ/WMTS) bzw.
`WMSTileLayer` gerendert. Welcher Weg gilt, entscheidet `isWmsLayer(layer)`:
`type: 'WMS'` geht an den WMS-Zweig, alles andere — auch ein Layer ganz ohne
`type` — an den Kachel-Zweig. Die Unterscheidung steht in `tiles.ts` und nicht
als Bedingung im JSX, damit die beiden Listen im Kartenaufbau nachweislich
dieselbe Menge aufteilen und kein Layer zwischen ihnen verschwindet.

Dieses Dokument hält fest, was sich aus der Konfiguration **nicht** ablesen lässt:
wo die GetCapabilities der Dienste liegen, welche Layer-Namen es dort gibt und
welche Eigenheiten einzelne Anbieter haben.

Die WMS-Adressen von hier stehen zusätzlich in
[src/common/knownWmsServices.ts](../src/common/knownWmsServices.ts) und sind beim
Anlegen einer eigenen Kartenebene direkt auswählbar — **wer hier eine Adresse
ändert oder ergänzt, gehört dorthin.** Nicht in der Liste: das
WMTS-Capabilities von basemap.at (die Import-Hilfe liest nur WMS) und der
WISA- und eHYD-Kachel-Cache (haben keines).

## Kachelgröße der WMS-Layer

WMS-Kacheln sind 512×512, nicht Leaflets 256. Der Wert steht in der
Konfiguration (`options.tileSize`); fehlt er, gilt `DEFAULT_WMS_TILE_SIZE` aus
[tiles.ts](../src/components/Map/tiles.ts). Gerendert wird er über
`wmsTileSize(layer)` — in [Map.tsx](../src/components/Map/Map.tsx),
[RechnerMap.tsx](../src/components/Map/RechnerMap.tsx) und
[LocationMapPicker.tsx](../src/components/Einsatzorte/LocationMapPicker.tsx).

Warum 512 der Standard ist:

- Der WISA-Tile-Cache (siehe unten) beantwortet **ausschließlich**
  `WIDTH=512&HEIGHT=512`; bei 256 kommt `400 Bad Request`. Wer dort auf 256
  stellt, schaltet die vier Hochwasser-Overlays wortlos ab. Deshalb steht das
  `tileSize` an diesen Layern ausdrücklich, obwohl es dem Standard entspricht.
- Für die übrigen WMS-Dienste bedeutet 512 ein Viertel der Anfragen bei
  gleichem Ergebnis. Der ArcGIS-Server des Landes Burgenland deklariert
  `MaxWidth`/`MaxHeight` 4096, 512 ist also unbedenklich.

Die **Auflösung ändert sich dadurch nicht**: Sie ergibt sich aus BBOX pro
Pixel, und eine 512er-Kachel deckt die doppelte Kantenlänge ab. `maxNativeZoom`
und maßstabsabhängige Layer (`MinScaleDenominator`) verhalten sich unverändert.
Was sich ändert, ist das Kachelraster — bei `tileSize: 512` entspricht das
Raster der Leaflet-Zoomstufe `z` dem 256er-Raster von `z-1`.

XYZ-/WMTS-Layer bleiben bei 256: Deren Kacheln kommen in fester Größe vom
Server, `tileSize` ist dort keine Bitte, sondern eine Behauptung.

## basemap.at (Wien/`maps{s}.wien.gv.at`)

Layer: `basemap_ortofoto`, `basemap_hdpi`, `basemap_grey`, `adressen`.
XYZ-Kacheln, kein WMS. Capabilities des zugrunde liegenden WMTS:

```text
https://mapsneu.wien.gv.at/basemap/1.0.0/WMTSCapabilities.xml
```

Enthaltene Layer-Identifier: `geolandbasemap`, `bmapgrau`, `bmaphidpi`,
`bmaporthofoto30cm`, `bmapoverlay`, `bmapgelaende`, `bmapoberflaeche` —
TileMatrixSet `google3857` (Zoom 0–20) bzw. `google3857_0-17`.

## Land Burgenland (ArcGIS Server)

Zwei MapServer, beide sprechen WMS 1.1.1 und 1.3.0 und liefern Capabilities:

```text
https://gisenterprise.bgld.gv.at/arcgis/services/public/Orthofoto/MapServer/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities
https://gisenterprise.bgld.gv.at/arcgis/services/public/Nur_Flaechenwidmung/MapServer/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities
```

Die Layer werden über numerische IDs angesprochen — die Titel stehen nur in den
Capabilities, deshalb hier die verwendeten:

| Dienst              | ID  | Titel                                                                      | genutzt als          |
| ------------------- | --- | -------------------------------------------------------------------------- | -------------------- |
| Orthofoto           | `0` | Satellitendaten                                                            | —                    |
| Orthofoto           | `1` | Orthofoto                                                                  | `orthofoto_bgld`     |
| Orthofoto           | `2` | Abdeckung                                                                  | —                    |
| Nur_Flaechenwidmung | `2` | Schutz- und Schongebiete (Natur-, Landschafts-, Trinkwasser-, Heilmoor, …) | `schutzgebiete_bgld` |
| Nur_Flaechenwidmung | `5` | Naturgefahren                                                              | `naturgefahren_bgld` |

Weitere brauchbare IDs desselben Dienstes: `0` generalisierte Widmungen,
`1` Widmungen/Vorrangflächen, `3` Schutz-/Sicherheitsbereiche Infrastruktur,
`8` lineare Infrastruktur (Leitungen), `12`–`14` Gemeinden/Bezirke/Land.

## WISA Hochwasser (`tiles.lfrz.gv.at/wisa-rmp2021`)

Betrifft `oberflaechenwasser`, `riskareas`, `floodarea` und `floodarea_river`.

### Umzug von `wisa_hw_risiko` auf `wisa-rmp2021` (Dezember 2026)

Bis Ende 2026 lagen die Kacheln unter `tiles.lfrz.gv.at/wisa_hw_risiko`. Dieser
Pfad antwortet inzwischen auf **jede** Anfrage mit `400 Bad Request` (Rumpf
`Bad Request`, 11 Byte) — für alle Layer, alle Zoomstufen, mit oder ohne
`Referer`/`Origin`, auch für die früher dokumentierten Beispiel-URLs. Die vier
Ebenen blieben dadurch auf Karte und Monitor wortlos leer; Leaflet zeigt eine
fehlgeschlagene Kachel einfach nicht an. Dass eine Ebene trotzdem noch etwas
zeigte, kann nur aus dem Kachel-Cache des Browsers bzw. Service Workers
gekommen sein.

Der WISA-Viewer ist auf eine neue Anwendung umgezogen
(<https://maps.wisa.bmluk.gv.at/rmp2021/>, Angular mit OpenLayers; der alte
Link `…/gefahren-und-risikokarten-zweiter-zyklus` leitet dorthin weiter). Deren
Konfiguration im `main-*.js` nennt den neuen Cache:

```text
urls: { geoTiles: "https://tiles.lfrz.gv.at/wisa-rmp2021", … }
params: { LAYERS: <layer>, TILED: true, VERSION: "1.1.1" }, tileGrid: 512×512, EPSG:3857, 20 Stufen (0–19)
```

Die Layernamen sind gleich geblieben, nur der Pfad hat sich geändert. Der
Endpunkt `POST https://maps.wisa.bmluk.gv.at/Services/TilesUrl`
(`i=wisa_hw_risiko&m=Full&t=wisa_hw_risiko`) liefert weiterhin den **alten**
Pfad und ist damit keine verlässliche Quelle mehr; `…/GISApp?g=wisa_hw_risiko`
antwortet mit `400`. Bei der nächsten Störung zuerst im aktuellen Viewer
nachsehen, welche URL er für `geoTiles` lädt.

Ein `Referer` oder `Origin` ist **nicht** nötig: Der Cache liefert dieselben
Bytes ohne Header, mit `einsatz.ffnd.at`, mit `localhost:3000` und mit der
Domain des Viewers, und antwortet mit `Access-Control-Allow-Origin: *`. Gleiches
gilt für den HORA-Cache `tiles.lfrz.gv.at/hora` (z. B. `LAYERS=hwrz`), der auf
demselben Server läuft.

Nachgemessen am 14.12.2026, Leaflet-Kachel um Neusiedl am See (47,95 N /
16,84 O), 512er-Kacheln:

| Layer                      | `wisa_hw_risiko` (alt) | `wisa-rmp2021` Zoom 14 / 16 / 19 | Zoom 20 |
| -------------------------- | ---------------------- | -------------------------------- | ------- |
| `ofa_maxd`                 | `400`                  | `200 image/png`                  | `400`   |
| `ofa_maxv`                 | `400`                  | `200 image/png`                  | `400`   |
| `hwrisiko_risikobewertung` | `400`                  | `200 image/png`                  | `400`   |
| `hwrisiko_gefahren_ueff`   | `400`                  | `200 image/png`                  | `400`   |
| `hwrisiko_apsfr`           | `400`                  | `200 image/png`                  | `400`   |

### Eigenheiten des Caches

**Es gibt hier keine GetCapabilities.** `tiles.lfrz.gv.at` ist kein WMS-Server,
sondern ein vorgerenderter Kachel-Cache mit WMS-förmiger URL. Er wertet nur
`LAYERS` und `BBOX` aus; `REQUEST` wird ignoriert. Nachgemessen (die Grenzen
galten für den alten Pfad und gelten für `wisa-rmp2021` unverändert, zuletzt
geprüft im Dezember 2026):

| Anfrage                                                      | Antwort                                               |
| ------------------------------------------------------------ | ----------------------------------------------------- |
| `REQUEST=GetMap`, 512×512, `VERSION=1.1.1`, `SRS=EPSG:3857`  | `200 image/png`                                       |
| `REQUEST=GetCapabilities` (1.1.1 / 1.3.0 / WMTS / lowercase) | `404` (IIS-HTML)                                      |
| `WIDTH=256&HEIGHT=256`                                       | `400 Bad Request`                                     |
| `VERSION=1.3.0&CRS=EPSG:3857`                                | `400`                                                 |
| `SRS=EPSG:31287` (oder anderes als 3857)                     | `400`                                                 |
| unbekannter `LAYERS`-Wert                                    | `400`                                                 |
| `REQUEST=GetFeatureInfo`                                     | `200 image/png` — liefert die Kachel, keine Sachdaten |
| `REQUEST=GetLegendGraphic`                                   | `404`                                                 |
| Leaflet-Zoom ≤ 19 (512er-Raster)                             | `200`                                                 |
| Leaflet-Zoom 20                                              | `400`                                                 |

Daraus folgt für die Konfiguration: `VERSION` 1.1.1, `SRS=EPSG:3857`,
`tileSize` 512 und `maxNativeZoom: 19` sind **exakt** die Grenzen des Dienstes,
kein gerundeter Schätzwert — das Kachelraster des Viewers hat genau diese
20 Stufen mit 512 px. `TILED=true` ist optional. Die BBOX wird auf das
Kachelraster gerundet — eine um 100 m verschobene BBOX liefert byte-identisch
dieselbe Kachel.

Weil der Cache auf alles Unerwartete mit `400` antwortet, sieht ein falscher
Pfad genauso aus wie ein falscher Layername oder eine falsche Kachelgröße. Zum
Eingrenzen eine Kachel mit einem sicher vorhandenen Layer
(`hwrisiko_gefahren_ueff`) abrufen: Kommt auch dort `400`, liegt es am Pfad.

### Layer-Katalog

Weil es keine Capabilities gibt, ist die Layerliste nur aus dem WISA-Viewer zu
holen: im `main-*.js` von <https://maps.wisa.bmluk.gv.at/rmp2021/> nach
`layer:"` suchen. Stand Dezember 2026:

| Layer                                                               | Inhalt                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ofa_maxd`                                                          | Oberflächenabfluss, maximale Fließtiefe — genutzt als „Hochwasser Oberflächenwasser"                                 |
| `ofa_maxv`                                                          | Oberflächenabfluss, maximale Fließgeschwindigkeit                                                                    |
| `ofa_isohypsen`                                                     | Höhenlinien der Oberflächenabflusskarte (im Viewer nur Zoom 15–16)                                                   |
| `hwrisiko_risikobewertung`                                          | Vorläufige Risikobewertung — genutzt als „Hochwasser Risikogebiete"                                                  |
| `hwrisiko_gefahren_ueff`                                            | Überflutungsflächen — genutzt als „Hochwasser Überflutungsgebiete"                                                   |
| `hwrisiko_apsfr`                                                    | Gebiete mit potenziell signifikantem Hochwasserrisiko — genutzt als „Hochwasser Überflutung Flüsse"                  |
| `hwrisiko_gefahren_prozess_hq{30,100,300}_{tiefe,geschw}`           | Fließtiefe bzw. -geschwindigkeit je Jährlichkeit                                                                     |
| `hwrisiko_auswirkung_hq{30,100,300}_{betroffene,nutzung,schutzgeb}` | Betroffene, Nutzung, Schutzgebiete je Jährlichkeit                                                                   |
| `hwrisiko_vgd`, `hwrisiko_vgd_lbl`                                  | Verwaltungsgrenzen und deren Beschriftung                                                                            |
| `hwrisiko_gefaehrdungsgebiete`                                      | Gefährdungsgebiete                                                                                                   |
| `verkehr`                                                           | Verkehrswege                                                                                                         |

Der Viewer nennt zusätzlich `hwrisiko_riskogebiete` (Risikogebiete); der Cache
antwortet darauf im Dezember 2026 mit `400`. `oberflaechenabfluss` und
`hwrisiko_apsfr_gebiete` aus dem früheren Katalog gibt es nicht mehr (`400`).

Die Domain `maps.wisa.bml.gv.at` leitet auf `maps.wisa.bmluk.gv.at` um
(Ressortumbenennung); die `attribution`-Links zeigen deshalb direkt auf den
neuen Viewer.

### Wenn echte Capabilities gebraucht werden

Der INSPIRE-Dienst des Ressorts liefert Capabilities und dieselben Hochwasser-
daten als richtiger WMS:

```text
https://inspire.lfrz.gv.at/000801/wms?service=WMS&version=1.3.0&request=GetCapabilities
```

Darin u.a. `Hochwasserueberflutungsflaechen HQ30 | HQ100 | HQ300`,
dieselben Flächen „aus der Gefahrenzonenplanung", `Hochwasserrisikogebiete
HQ30 | HQ100 | HQ300` sowie `APSFR`.

**Die `ofa_*`-Layer (Oberflächenabfluss/Starkregen) sind dort nicht enthalten** —
für die gibt es nur den Kachel-Cache. Deshalb bleibt „Hochwasser
Oberflächenwasser" an `tiles.lfrz.gv.at` gebunden, obwohl der Dienst keine
Capabilities kennt.

## eHYD Gewässernetz (`tiles.lfrz.gv.at/ehyd`)

Betrifft `gewaessernetz_ehyd` („Gewässernetz (eHYD)"), auf der Karte und
wählbar für den Monitor.

### Herkunft und Layernamen

eHYD (<https://ehyd.gv.at>) ist der Viewer des Hydrographischen Dienstes
(BMLUK). Er ist wie der WISA-Viewer eine Angular-App mit OpenLayers; die
Konfiguration im `main-*.js` nennt `geoTiles: "https://tiles.lfrz.gv.at/ehyd"`
und baut jede Rasterebene als `GeoTilesLayer` mit
`params: { LAYERS: <layer>, TILED: true, VERSION: "1.1.1" }`.

Die Adresse des Viewers kodiert die Ansicht im Hash, z. B.
`#/cpegel/bgrau/abl,gew,hwwarn/…`. Der erste Buchstabe jedes Abschnitts ist
dessen Art: `c` = Karte rechts („card", `cpegel` Pegel, `cgw` Grundwasser),
`b` = Hintergrund (`bgrau`), `a` = Zusatzebenen. **`abl` ist also `a` + `bl`,
kein eigener Layer.** Die Kürzel der Zusatzebenen und ihre Layernamen im Cache
(Stand Dezember 2026, Suche nach `new C({name:` im `main-*.js`):

| Kürzel | `LAYERS` | Inhalt | Im Cache |
| --- | --- | --- | --- |
| `gew` | `gewaesser` | Gewässernetz mit Namen und Fließrichtungspfeilen, Seen flächig | `200`, **genutzt** |
| `bl` | `bl_ehyd` | Bundeslandgrenzen | `200` |
| `pb`, `pg`, `kg` | `pb_ehyd`, `pg_ehyd`, `kg_ehyd` | Bezirks-, Gemeinde-, Katastralgemeindegrenzen | `200` |
| `wsg`, `wschong` | `wasserschutzgebiete`, `wasserschongebiete` | Wasserschutz-/Wasserschongebiete | `200` |
| `ogwk`, `tgwk`, `gwgeb` | `ogwk_ehyd`, `tgwk_ehyd`, `gwg_ehyd` | Grundwasserkörper (oberflächennah, tief), Grundwassergebiete | `200` |
| `corine`, `verkehr`, `ggr` | `corine_landcover`, `verkehr`, `gebirgsgruppen_ehyd` | Landbedeckung, Verkehrswege, Gebirgsgruppen | `200` |
| — | `mittlerer_jahresniederschlag(2020)`, `bemessungsniederschlag`, `markierungsversuche`, `wwarn_base` | Klimatologie, Markierungsversuche, Grundkarte der Wetterwarnung | `200` |
| `hwwarn` | — | Hochwasserwarnung | **kein Kachel-Layer** |

`bl_ehyd` und die übrigen Grenzen bringen gegenüber der Basemap nichts und sind
deshalb nicht eingebaut; Wasserschutz- und Schongebiete des Burgenlands deckt
`schutzgebiete_bgld` bereits ab.

**Die Hochwasserwarnung ist keine Rasterebene.** Der Viewer färbt Vektorflächen
der Bundesländer und Bezirke (`https://gis.lfrz.gv.at/api/bgis/{bl,pb}_h.geojson`)
nach der Warnstufe ein, die er alle zehn Minuten von
`https://ehyd.gv.at/services/FloodAlert/warnFeatureData` holt (JSON mit
Stufe `LOW`/`MEDIUM`/`HIGH`/`INFO` je Bundesland bzw. Bezirk; ohne Warnung
`[]`). `LAYERS=hwwarn` beantwortet der Cache mit `400`. Eine eigene Ebene
dafür müsste beides im Browser zusammenführen — beide Adressen antworten mit
`Access-Control-Allow-Origin: *`, auch mit fremdem `Origin`.

Auch Pegel und Grundwasser sind keine Kacheln, sondern GeoJSON aus
`https://ehyd.gv.at/services/PegelAktuell` bzw. `…/GrundwasserAktuell`. Pegel
hat die Karte bereits als eigene Ebene „Pegelstände"; das Grundwasser wäre eine
mögliche spätere Ebene. Für das Messstellennetz und die aktuellen Messwerte
nennt eHYD zusätzlich WMS, WFS und OGC API Features über data.gv.at und das
INSPIRE-Geoportal (dort CC BY 4.0).

### Eigenheiten

Es ist derselbe Kachel-Cache wie bei WISA, mit denselben harten Grenzen:
nur `GetMap`, `VERSION=1.1.1` mit `SRS=EPSG:3857`, nur 512×512 (256 → `400`,
`SRS=EPSG:31287` → `400`, unbekannter Layer → `400`), `GetCapabilities` und
`GetLegendGraphic` → `404`. `TILED=true` ändert nichts an der Antwort. Eine
Legende gibt es deshalb nicht; die Darstellung (blaue Linien, Pfeile in
Fließrichtung, Namen) erklärt sich selbst.

Ein `Referer` oder `Origin` ist **nicht** nötig: Ohne Header, mit
`ehyd.gv.at`, mit `einsatz.ffnd.at` und mit `localhost:3000` kommen
byte-identische Kacheln, jeweils mit `Access-Control-Allow-Origin: *`.

**Anders als WISA ist `gewaesser` maßstabsbegrenzt.** Ab Leaflet-Zoom 17
(512er-Raster) liefert der Cache zwar `200 image/png`, aber nur eine leere,
transparente Kachel (2005 Byte); ab Zoom 20 `400`. `maxNativeZoom` steht
deshalb auf **16**: Darüber vergrößert Leaflet die Kacheln von Zoom 16, statt
die Gewässer beim Hineinzoomen verschwinden zu lassen. Der Viewer selbst
erlaubt nur bis Zoom 17 (in seiner Zählung).

Nachgemessen am 14.12.2026, Leaflet-Kacheln mit 512 px, `LAYERS=gewaesser`:

| Ort | Zoom 10–14 | Zoom 15 | Zoom 16 | Zoom 17–19 | Zoom 20 |
| --- | --- | --- | --- | --- | --- |
| Donau, Wien (48,22 N / 16,40 O) | `200`, 28–61 KB | `200`, 8,6 KB | `200`, 9,0 KB | `200`, leer | `400` |
| Leithakanal, Bruck (48,02 N / 16,78 O) | `200`, 19–61 KB | `200`, 20 KB | `200`, 21 KB | `200`, leer | `400` |

Die Quellenangabe nennt eHYD und das BMLUK. Eine Lizenz für das Gewässernetz
selbst nennt der Viewer nicht (die Ebene hat dort keine `attributions`); CC BY
4.0 ist auf data.gv.at nur für die Messstellen- und Messdaten ausgewiesen.
Vorgeladen für offline wird die Ebene aus demselben Grund wie WISA nicht.

## Luftraum von Austro Control (`sdigeo-free.austrocontrol.at`)

Betrifft `luftraum_austrocontrol` („Luftraum Austro Control (keine
UAS-Geozonen)"), standardmäßig aus. Entstanden aus #875: gewünscht waren die
UAS-Geozonen von Dronespace. Die Ebene ist ein **Ersatz**, nicht diese
Geozonen — siehe unten, warum.

GeoServer mit WMS 1.1.1/1.3.0, Capabilities:

```text
https://sdigeo-free.austrocontrol.at/geoserver/free/wms?service=WMS&version=1.3.0&request=GetCapabilities
```

Ein WFS liegt unter `…/geoserver/free/wfs`. Die Layer-Namen stehen ohne
Präfix (`R`, nicht `free:R`), weil die Adresse schon auf den Workspace `free`
zeigt; mit Präfix geht es auch.

### Gewählte Layer

Ein einziger WMS-Layer mit kombiniertem `LAYERS`-Wert, in dieser Reihenfolge
(spätere zeichnen oben):

| Layer | Titel in den Capabilities | Warum |
| --- | --- | --- |
| `CTR` | Control zone | Kontrollzonen der Flughäfen — rund um Wien-Schwechat reicht sie bis an den Bezirk Neusiedl |
| `MCTR` | Military control zone | Militärische Kontrollzonen |
| `MATZ` | Military aerodrome traffic zone | Militärische Flugplatzverkehrszonen |
| `R` | Restricted area | Flugbeschränkungsgebiete |
| `D` | Danger area | Gefahrengebiete |
| `TRA` | Temporary reserved airspace | Zeitweise reservierte Lufträume |
| `MODEL_AF` | Model airfield — increased UAS operation above 120 m | Modellflugplätze |
| `NATIONALPARKS` | National parks — Austria | Nationalparks (Neusiedler See – Seewinkel) |

Bewusst weggelassen: `TMA`/`CTA`/`UTA` (beginnen weit über Drohnenhöhe und
überdecken das halbe Land), `RAS-*` (Segelflug-, Paragleit-, Tiefflugstrecken —
für die Drohne im Einsatz Rauschen), Flugplätze, Navigationsanlagen und
Hindernisse. Wer sie braucht, legt sie als eigene Kartenebene an; der Dienst
steht dafür in [knownWmsServices.ts](../src/common/knownWmsServices.ts).

### Nutzungsbedingungen

Capabilities: `Fees NONE`, `AccessConstraints NONE`, kein Login. Der Hinweis
unter <https://sdimd-free.austrocontrol.at> verlangt für **kommerzielle**
Nutzung eine Genehmigung; die Feuerwehr nutzt die Daten nicht kommerziell.
Quellenangabe „© Austro Control" steht in der `attribution` der Ebene.

### Eigenheit: `Origin`-Header gibt 403

Jede Anfrage mit einem fremden `Origin`-Header beantwortet der Dienst mit
`403 Invalid CORS request` — auch ein GetMap. Ohne `Origin` kommt
`200 image/png`. Nachgemessen:

| Anfrage | Antwort |
| --- | --- |
| GetMap, 512×512, 1.1.1/`SRS=EPSG:3857` oder 1.3.0/`CRS=EPSG:3857`, ohne `Origin` | `200 image/png` |
| dasselbe mit `Referer: https://<unsere Domain>/` | `200 image/png` |
| dasselbe mit `Origin: https://<unsere Domain>` | `403` |

Folgen:

- **Karte:** Leaflet lädt Kacheln als `<img>` ohne `crossOrigin`; der Browser
  sendet dabei keinen `Origin`. Geht.
- **Service Worker:** Keine eigene Regel. Die Kacheln fallen in Serwists
  Auffangregel `cross-origin` (`NetworkFirst`, 10 s, 32 Einträge, eine Stunde)
  wie die WMS-Kacheln des Landes. Der `fetch()` im Worker übernimmt den Modus
  `no-cors` des `<img>`, sendet also ebenfalls keinen `Origin`. Vorgeladen
  (Precache, „Für offline vorbereiten") wird nichts.
- **3D-Ansicht:** Die Textur lädt mit `crossOrigin = 'anonymous'`, um das
  Canvas nicht einzufärben — das schickt `Origin` und scheitert. Die Kacheln
  werden wie jede fehlende Kachel übergangen; der Luftraum fehlt in der 3D-
  Textur, sonst passiert nichts.
- **GetCapabilities im Browser** scheitert aus demselben Grund. Die Import-
  Hilfe der eigenen Kartenebenen holt sie über den Server und ist nicht
  betroffen.

### Warum nicht die echten UAS-Geozonen

Die verbindlichen Geozonen für Drohnen veröffentlicht Austro Control als
ED-269-Datensatz und zeigt sie im Viewer <https://utm.dronespace.at/avm/>. Den
Link nennt die Quellenangabe der Ebene, damit der Unterschied auf der Karte
selbst steht.

- **ED-269-Datensatz:** Ohne eingeräumte Nutzungsrechte, also urheberrechtlich
  nicht zur Weitergabe frei, und ohne stabile Download-Adresse — er müsste von
  Hand bezogen und eingespielt werden und wäre dann veraltet.
- **API hinter `utm.dronespace.at`:** Eine interne Schnittstelle des Viewers,
  weder dokumentiert noch freigegeben; sie kann sich jederzeit ändern, und ein
  Abgreifen wäre wieder eine Nutzung ohne Recht.

Die Lufträume des SDI-WMS decken sich weitgehend mit den Geozonen (CTR, R, D,
Modellflugplätze, Nationalparks), aber nicht vollständig und nicht in den
Höhen- und Zeitangaben. Für eine Drohnenfreigabe gilt immer Dronespace.

## Offline vorladen

Der Knopf „Für offline vorbereiten" (siehe
[offline-modus.md](offline-modus.md#kartenkacheln-vorladen-offlinemappreparation))
lädt Kacheln eines Gebiets massenhaft vor. Das ist nur bei Diensten zulässig,
deren Bedingungen es nicht untersagen. Die Auswahl steht in
[src/common/offlineTiles.ts](../src/common/offlineTiles.ts):

| Dienst | Vorladen | Begründung |
| --- | --- | --- |
| basemap.at (`basemap_hdpi`, `basemap_ortofoto`, `basemap_grey`, `adressen`) | ja | Offene Verwaltungsdaten unter CC BY 4.0, statischer Kachel-Cache, CORS offen (`Access-Control-Allow-Origin: *`). Begrenzt auf Zoom 13–18, 3 km Umkreis und 6000 Kacheln je Vorbereitung, vier parallele Abrufe. |
| OpenStreetMap | **nein** | Die [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) der OSMF verbietet Bulk-Download und Prefetching ausdrücklich. |
| OpenTopoMap | **nein** | Ehrenamtlich betriebene Server; gleiche Linie wie OSM. |
| Land Burgenland (WMS) | nein | Rendert jede Kachel neu; keine Aussage zum Vorladen. |
| WISA-Hochwasser | nein | Keine Aussage zum Vorladen; die Adressen hängen an Leaflets BBOX-Formatierung und ließen sich nicht verlässlich nachbauen. |
| eHYD-Gewässernetz | nein | Wie WISA: derselbe Kachel-Cache, keine Aussage zum Vorladen. |
| Austro Control (Luftraum) | nein | GeoServer rendert jede Kachel neu; keine Aussage zum Vorladen. Abrufe aus dem Browser mit `fetch()` schicken `Origin` und bekämen ohnehin `403`. |

Die URL-Vorlagen in `offlineTiles.ts` müssen **exakt** denen in `tiles.ts`
entsprechen, sonst trifft der Cache nie — ein Test vergleicht beide. Wer eine
basemap.at-Adresse in `tiles.ts` ändert, ändert sie dort mit.

Gemessene Kachelgrößen bei Neusiedl am See (Zoom 13–18): Basemap hidpi rund
50 KB, Orthofoto rund 20 KB, Adressen rund 15 KB. Daraus schätzt die Oberfläche
die Größe vor dem Laden; gezählt wird beim Laden die tatsächliche.
