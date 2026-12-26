# Texte und Angaben für den App Store

Vorlagen für die **erste Einreichung** in App Store Connect und für spätere
Änderungen. Der Ablauf steht in [ios-app.md](ios-app.md#app-store). Andere Plattformen
dürfen in keinem dieser Texte vorkommen (Richtlinie 2.3.10).

## Vorher entscheiden: öffentlich oder nicht gelistet

**Empfehlung: nicht gelistet.** Die App nützt nur freigeschalteten Benutzern. Nicht
gelistet ist sie über einen Link installierbar, aber nicht in der Suche zu finden. Das
senkt das Risiko einer Ablehnung, weil die Prüfer den geschlossenen Kreis verstehen.

1. App wie unten zur Prüfung einreichen und im Prüfhinweis die nicht gelistete
   Verteilung nennen (Text ist enthalten)
2. Danach Apples Formular ausfüllen:
   <https://developer.apple.com/contact/request/unlisted-app/>

Apple lehnt den Antrag ab, solange die App nicht eingereicht ist. Eine öffentliche App
lässt sich auch später umstellen, der Link bleibt gleich. Die automatische Einreichung
funktioniert in beiden Fällen.

## App-Informationen

| Feld | Text |
| --- | --- |
| Name (höchstens 30 Zeichen) | FFN Einsatzkarte |
| Untertitel (30) | Lageführung für die Feuerwehr |
| Primäre Kategorie | Produktivität |
| Sekundäre Kategorie | Navigation |
| Datenschutz-URL | `https://einsatz.ffnd.at/datenschutz` |
| Support-URL | `https://einsatz.ffnd.at/about` |
| Copyright | 2026 Freiwillige Feuerwehr Neusiedl am See |
| Preis | kostenlos |
| Länder | Österreich |

Beide Adressen vor der Einreichung **abgemeldet** öffnen: Die Prüfer müssen sie ohne
Konto lesen können, und auf der Support-Seite muss eine Kontaktmöglichkeit stehen.

### Werbetext (170)

```text
Karte, Einsatztagebuch und Atemschutzüberwachung für die Feuerwehr: alle sehen dieselbe Lage, auch bei schlechtem Netz. Nur für freigeschaltete Mitglieder.
```

### Beschreibung

```text
Die Einsatzkarte ist die digitale Lageführung der Freiwilligen Feuerwehr Neusiedl am See. Alle Einsatzkräfte sehen dieselbe, laufend aktuelle Lage.

WICHTIG: Die App ist für Mitglieder und Partner der Feuerwehr bestimmt. Nach der Anmeldung muss ein Administrator das Konto freischalten.

KARTE UND LAGE
• Hydranten und Wasserentnahmestellen in der Nähe
• Fahrzeuge, Einsatzorte, Leitungen und taktische Zeichen auf der Karte
• Eigener Live-Standort für die Einsatzleitung, nur wenn du ihn einschaltest

EINSATZ DOKUMENTIEREN
• Einsatztagebuch mit Zeitstempel, Fotos und Dateien
• Einteilung der Mannschaft auf die Fahrzeuge
• Sprach-Assistent für Marker und Einträge

ATEMSCHUTZ
• Trupps mit Druck, Einsatzzeit und erwarteter Restzeit überwachen
• Warnungen vor dem Rückzug als Mitteilung
• Ergänzung zur Atemschutzüberwachung vor Ort, kein Ersatz dafür

MESSGERÄTE
• Strahlenmessgeräte von Radiacode und Gasmessgeräte über Bluetooth verbinden
• Messwerte und Strecke aufzeichnen, auch bei gesperrtem Bildschirm

AUCH OHNE NETZ
• Einsätze, Tagebuch und Karte offline weiterführen
• Änderungen werden übertragen, sobald die Verbindung wieder da ist

WIDGETS
• Laufender Einsatz, Atemschutztrupps, Zusagen und Schnellstart am Home-Bildschirm

Die App ersetzt keinen Notruf. Im Notfall 122 wählen. Standort im Hintergrund kann die Akkulaufzeit verkürzen.
```

### Schlüsselwörter (100, ohne Leerzeichen)

```text
Hydranten,Einsatz,Atemschutz,Einsatztagebuch,Lage,Einsatzleitung,Neusiedl,Strahlenschutz,FFN
```

### „Was ist neu"

Bei der ersten Version gibt es das Feld nicht. Danach füllt es der Workflow.

## Screenshots

Nötig sind iPhone 6,9″ (1320 × 2868) und iPad 13″ (2064 × 2752), weil die App auch am iPad
läuft; bis zu zehn je Größe, die ersten drei zählen. Nur mit **Beispieldaten**, ohne
echte Namen, Adressen und Kennzeichen:

1. Karte mit Hydranten, Fahrzeugen und Einsatzort
2. Atemschutzüberwachung mit zwei Trupps
3. Einsatztagebuch
4. Messung mit Verlauf auf der Karte
5. Widgets am Home-Bildschirm

## Prüfhinweise

Englisch, weil die Prüfer international arbeiten. Zugang nur in App Store Connect
eintragen, **nie hier im Repo**.

**Demo-Zugang:** eigenes Konto mit E-Mail und Passwort, freigeschaltet und nur Mitglied
einer eigenen Demo-Gruppe mit einem Beispiel-Einsatz. So sehen die Prüfer keine echten
Daten und lösen keine Alarmierung aus. Ein Gast-Link genügt nicht, weil sich damit das
Konto nicht löschen lässt. Das Konto muss aktiv bleiben, Apple prüft jede Version.

```text
WHO THE APP IS FOR
FFN Einsatzkarte is the incident management app of the volunteer fire department of Neusiedl am See, Austria. It is used by its members and partner departments during emergency operations. Anyone can register, but an administrator has to approve the account. We intend to request unlisted distribution for this app.

HOW TO TEST
1. Sign in with the demo account (e-mail and password) provided above. It is already approved and contains a sample incident, no real data.
2. The map shows hydrants, vehicles and incident locations. Switch on edit mode (pencil) to add an item.
3. Menu > "Atemschutzüberwachung": monitoring of breathing apparatus teams with pressure, remaining time and local notifications.
4. Menu > "Einsatztagebuch": the operations log.
5. Turn on airplane mode: the incident stays usable, changes are sent after reconnecting.

NATIVE FEATURES
The app is not just a website. It adds Bluetooth connections to measuring devices, recording while the screen is locked, live location, home screen widgets, scheduled local notifications for breathing apparatus warnings, and a cold start without a network connection.

BACKGROUND LOCATION
Used only after the user starts one of these functions: live location for the incident command, recording a GPS track, or recording measurements. Fire fighters keep the phone in a pocket with the screen locked while the incident command follows their position, and each measurement needs the position where it was taken. A notification shows that recording is running and lets the user stop it. Location is not used for advertising and not shared outside the department and its authorised partners.

BACKGROUND BLUETOOTH
Reads values from external radiation detectors (Radiacode) and gas detectors during a recording. The app works without this hardware; the devices cannot be simulated in the app. They show their own readings and alarms, which remain authoritative.

VOICE ASSISTANT
Optional and started by the user only. While it runs, audio and an overview of the open incident are sent to Google Gemini to carry out the spoken instruction. This is described in the privacy policy.

ACCOUNT
Sign in with Apple is offered next to Google and e-mail. An account can be deleted in the app: menu > profile > delete account. Entries made on duty remain as part of the official incident documentation.

SAFETY
The app supports the documentation of an operation. It does not replace emergency calls, the monitoring on site or the alarm of a measuring device.
```

## Datenschutz („App Privacy")

Kein Tracking. Zweck ist überall „App-Funktionalität". Muss zu
[PrivacyInfo.xcprivacy](../capacitor/ios/App/App/PrivacyInfo.xcprivacy) passen:

| Kategorie bei Apple | Datentyp | Mit der Identität verknüpft |
| --- | --- | --- |
| Kontaktinformationen | Name, E-Mail-Adresse | ja |
| Standort | Genauer Standort | ja |
| Benutzerinhalte | Fotos oder Videos, Audiodaten, Andere Benutzerinhalte | ja |
| Kennungen | Benutzer-ID, Geräte-ID | ja |
| Diagnose | Absturzdaten | nein |

## Altersfreigabe

Alle Fragen zu Gewalt, Glücksspiel, Alkohol und ähnlichem mit „Nein". **Ja** ist zu
antworten bei Nachrichten zwischen Benutzern (Chat zum Einsatz) und bei Inhalten von
Benutzern (Fotos, Tagebuch). Medizinische Informationen bietet die App keine.

## Exportbestimmungen

Nichts zu tun: `ITSAppUsesNonExemptEncryption` steht in der App auf `false`.

## Offene Risiken bei der Prüfung

- **Datenschutzerklärung:** Absturzberichte (Crashlytics) und „Mit Apple anmelden" kommen
  darin noch nicht vor, der Standort ist nur für den Browser beschrieben.
- **KI (Richtlinie 5.1.2):** Apple verlangt eine ausdrückliche Zustimmung, bevor
  persönliche Daten an eine fremde KI gehen. Im Code ist keine solche Abfrage zu finden,
  sie fehlt vermutlich noch und wäre beim ersten Start des Assistenten zu ergänzen.
- **Andere Plattformen in der App:** Die Hilfe und die Seite „Über" erwähnen die
  Android-App. In der iOS-App sollten diese Stellen fehlen.
- **Am Gerät ungetestet** sind die Punkte in
  [ios-app.md](ios-app.md#6-am-gerät-prüfen). Ein Absturz führt zur Ablehnung.
