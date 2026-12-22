# API-Keys und App Check

Warum es diese Datei gibt: die API-Keys des Firebase-Projekts sind von
Firebase **automatisch** angelegt worden und wachsen von selbst weiter — jedes
aktivierte Firebase-Produkt trägt sich neue Dienste in die Freigabeliste ein.
Der Browser-Key hatte so über die Jahre 63 freigegebene Dienste gesammelt, unter
anderem Gemini. Diese Datei hält fest, welcher Dienst warum in welchem Key steht,
damit die Liste beim nächsten Zuwachs gegen etwas geprüft werden kann.

## Die drei Keys

Alle sind von Firebase angelegt und heißen entsprechend „Browser key (auto
created by Firebase)", „Android key (auto created by Firebase)" und „iOS key (auto
created by Firebase)". Die uids
stehen absichtlich nicht hier — `gcloud services api-keys list` liefert sie.

Die Kommandos in dieser Datei erwarten die Projekt-ID in `PROJECT`, etwa
`PROJECT=$(gcloud config get-value project)` oder die `projectId` aus
`NEXT_PUBLIC_FIREBASE_APIKEY` in `.env.local`.

| Key | Bindung | Wer benutzt ihn |
| --- | --- | --- |
| Browser key | HTTP-Referrer (18 Einträge) | Web-App, Chrome-Extension und die Android-App (siehe unten) |
| Android key | Paketname + 3 SHA-1 | nur die **nativen** Firebase-Plugins der Android-App |
| iOS key | **noch keine**, siehe [unten](#ios-key) | der native Teil der iOS-App |

**Die Android-App benutzt überwiegend den Browser-Key, nicht den Android-Key.**
Capacitor lädt in `capacitor/capacitor.config.ts` mit `webDir: 'empty'` die
Web-App unter `https://einsatz.ffnd.at` in ein WebView. Das JavaScript darin ist
dieselbe Web-App und damit derselbe Browser-Key; die Origin
(`einsatz.ffnd.at`) ist über `*.ffnd.at/*` freigegeben. Den Android-Key nutzen
nur `@capacitor-firebase/authentication` und `@capacitor-firebase/crashlytics`,
also der native Teil.

## Der Browser-Key ist öffentlich — Referrer sind kein Schutz

Der Browser-Key steckt als `NEXT_PUBLIC_FIREBASE_APIKEY` im ausgelieferten
JS-Bundle. Das ist bei Firebase so vorgesehen und kein Fehler. Wichtig ist die
Folge daraus: die Referrer-Einschränkung stützt sich auf den `Referer`-Header,
den der Aufrufer selbst setzt — mit `curl -H "Referer: https://einsatz.ffnd.at/"`
ist sie umgangen. Sie hilft gegen versehentliche Fremdnutzung, nicht gegen
Absicht.

Deshalb gilt für alles, was über diesen Key kostenpflichtig abgerechnet wird:
**entweder Firestore-Regeln, oder App Check.** Ein Dienst, für den keins von
beidem greift, darf nicht in der Freigabeliste stehen.

## Freigabeliste Browser-Key

Elf Dienste, je einer mit Grund:

| Dienst | Warum |
| --- | --- |
| `firestore.googleapis.com` | Firestore-SDK — durch Firestore-Regeln abgesichert |
| `firebasestorage.googleapis.com` | Storage — durch Storage-Regeln abgesichert |
| `identitytoolkit.googleapis.com` | Firebase Auth |
| `securetoken.googleapis.com` | Token-Refresh von Firebase Auth |
| `firebaseinstallations.googleapis.com` | Voraussetzung für FCM, App Check und AI Logic |
| `firebaseappcheck.googleapis.com` | **der Token-Tausch von App Check selbst** — fällt der weg, bricht App Check und damit Gemini |
| `fcm.googleapis.com`, `fcmregistrations.googleapis.com` | Push |
| `firebasevertexai.googleapis.com` | Gemini über Firebase AI Logic — durch App Check erzwungen, s. unten |
| `firebaseml.googleapis.com` | Altname derselben AI Logic. Bleibt drin, weil unklar ist, ob die Key-Prüfung den aufgerufenen (`firebasevertexai`) oder den kanonischen Namen ansetzt — App Check zählt unter dem Altnamen. Kostet nichts: der Dienst ist im Projekt nicht aktiviert und zusätzlich erzwungen |
| `firebase.googleapis.com` | Konfigurations-Lookup des SDK; nur mit OAuth für mehr zu gebrauchen |

**Nicht** in die Liste gehört `generativelanguage.googleapis.com`, obwohl die
Live-Sitzung des Sprach-Assistenten genau diesen Dienst anspricht. Der Grund ist
derselbe, aus dem die Liste überhaupt existiert: Die Generative Language API
nimmt einen blanken Key entgegen und steht **nicht** hinter App Check — für sie
gibt es dort gar keine Erzwingung, weil sie kein Firebase-Dienst ist. Wer den
öffentlichen Key aus dem JS-Bundle liest, könnte damit auf Rechnung des Projekts
Modelle aufrufen, und keine zweite Schicht hielte ihn auf.

Die Live-Sitzung kommt deshalb ohne Key im Browser aus. Nötig sind drei Dinge
im Projekt, und **alle drei macht Terraform** — von Hand ist hier nichts zu
tun, jeder `gcloud`-Aufruf wäre Drift:

1. **Die Dienste aktivieren** — `generativelanguage.googleapis.com` und
   `apikeys.googleapis.com` stehen in `project_services`
   ([terraform/modules/project-base/variables.tf](../terraform/modules/project-base/variables.tf)).
   Den zweiten braucht Terraform, um überhaupt einen Key anlegen zu dürfen.
2. **Einen eigenen Key anlegen** — `google_apikeys_key.gemini_live` in
   [secrets.tf](../terraform/modules/project-base/secrets.tf): API-Restriction
   genau auf diesen einen Dienst, keine Application-Restriction (der Server
   schickt keinen Referrer).
3. **Den Wert in den Secret Manager** unter `GEMINI_LIVE_API_KEY` — der
   `key_string` wandert direkt in die Secret-Version, ohne dass ihn jemand zu
   Gesicht bekommt. Dieses Secret steht deshalb **nicht** in `var.secrets`:
   dort stehen nur Werte von außen.

Und, als Regel statt als Schritt: **Er wird nirgends veröffentlicht.** Er prägt
nur kurzlebige Tokens (`uses: 1`, 60 Sekunden), und nur die gehen an den
Browser. Ablauf: [ai-sprachassistent.md](ai-sprachassistent.md).

Warum dieser Key in Terraform steht und die beiden Firebase-Keys nicht: Das
Argument unter „Drift" ist der Key-**String**, der bei einem `destroy`/`create`
neu vergeben wird und in jedem ausgelieferten Bundle und jeder
`google-services.json` steckt. Dieser Key steckt in keinem Artefakt, sondern
ausschließlich im Secret Manager — ein neuer String kostet ein Redeploy, keinen
Ausfall. Der Preis ist, dass der String im Terraform-State liegt; wer den lesen
kann, ist ohnehin Projekt-Administrator.

### Die Drift-Prüfung muss zwei Dinge sehen

Nach dem Aktivieren trägt Firebase erfahrungsgemäß neue Dienste von selbst in
die Freigabelisten ein. Zwei Fragen, die die Zählung am Ende dieser Datei
**nicht** beantwortet:

```bash
# 1. Steht generativelanguage in einem Key? Muss leer bleiben.
gcloud services api-keys list --project="$PROJECT" --format=json \
  | jq -r '.[] | select([.restrictions.apiTargets[]?.service]
      | index("generativelanguage.googleapis.com")) | .displayName'

# 2. Hat ein Key gar keine Restriction mehr? Muss ebenfalls leer bleiben.
gcloud services api-keys list --project="$PROJECT" --format=json \
  | jq -r '.[] | select((.restrictions.apiTargets // []) | length == 0) | .displayName'
```

Die zweite Prüfung fängt den Fall, den eine reine Zählung durchlässt: Ein Key
ohne jede Einschränkung meldet **null** Ziele — eine kleinere Zahl als vorher,
und damit unauffällig, obwohl es der schlechteste aller Zustände ist.

Bewusst **entfernt** wurden `places` und `texttospeech` — beide
kostenpflichtig, beide client-seitig ungenutzt: die Adresssuche läuft über
Nominatim, Text-to-Speech serverseitig in `src/app/api/tts/route.ts` mit
Service-Account. Dazu `automl` (ungenutzt) und der gesamte
Infrastruktur-Block (`gmail`, `drive`, `sheets`, `script`, `secretmanager`,
`iam`, `bigquery`, `run`, `cloudbuild`, `storage`, …). Dieser Block war mit
einem API-Key allein ohnehin nicht zu gebrauchen — diese APIs verlangen OAuth —,
aber jede Zeile darin ist eine, die bei künftigen Google-Änderungen zur Flanke
wird.

## Freigabeliste Android-Key

Der Android-Key ist an `at.ffnd.einsatzkarte` plus drei SHA-1-Fingerprints
gebunden. Alle drei sind nötig, jeder steht für einen Weg, wie die App auf ein
Gerät kommt:

| SHA-1 | Herkunft |
| --- | --- |
| `9578368d0be1e2b431f186adf4a6ad43d16d9575` | `~/.android/debug.keystore` — Debug-Builds |
| `433c2b61ab492b2b4740e7a986114ffdeddf76e2` | `capacitor/android/release.keystore` — lokale Release-Builds, gleichzeitig das Upload-Zertifikat |
| `8851e200ba51d7e1c3d2370e8baf8b0d9a5b71fb` | Play App Signing — Google signiert das `.aab` beim Ausliefern neu |

Wer einen davon entfernt, schneidet den zugehörigen Verteilweg ab: ohne den
Play-Fingerprint funktioniert die aus dem Store installierte App nicht mehr,
obwohl der lokale Release-Build weiter läuft. Die registrierten Fingerprints
lassen sich gegenprüfen:

```bash
gcloud services api-keys describe <key> --project="$PROJECT" \
  --format='value(restrictions.androidKeyRestrictions.allowedApplications)'
keytool -list -v -keystore ~/.android/debug.keystore \
  -alias androiddebugkey -storepass android | grep SHA1
```

**Gemini fehlt im Android-Key bewusst.** Nichts am nativen Teil ruft ein
KI-Modell auf, also sind `firebasevertexai`, `firebaseml` und `mlkit` dort
entfernt. Damit ist der Gemini-Pfad über diesen Key nicht bloß abgesichert,
sondern gar nicht vorhanden — das ist die stärkere Aussage und verlangt keine
laufende Pflege.

## iOS-Key

Entstanden mit der Registrierung der iOS-App, steht in
`capacitor/ios/App/App/GoogleService-Info.plist`. Die Datei liegt nicht im Repo
([ios-app.md](ios-app.md#bauen-und-testen)), jede ausgelieferte App enthält den
Key aber lesbar. Firebase hat ihn mit 27 Diensten
und **ohne Bindung an die Bundle-ID** angelegt, darunter `firebasevertexai`,
`firebaseml` und `mlkit`, die der native Teil nicht braucht. Einschränken wie den
Android-Key:

```bash
KEY=$(gcloud services api-keys list --project="$PROJECT" --format=json \
  | jq -r '.[] | select(.displayName | startswith("iOS key")) | .name')
gcloud services api-keys update "$KEY" --project="$PROJECT" \
  --allowed-bundle-ids=at.ffnd.einsatzkarte,at.ffnd.einsatzkarte.widgets \
  --api-target=service=firebase.googleapis.com \
  --api-target=service=firebaseappcheck.googleapis.com \
  --api-target=service=firebaseinstallations.googleapis.com \
  --api-target=service=fcmregistrations.googleapis.com \
  --api-target=service=firestore.googleapis.com \
  --api-target=service=identitytoolkit.googleapis.com \
  --api-target=service=securetoken.googleapis.com
```

Auch die Bundle-ID schickt der Aufrufer selbst mit. Die Bindung hilft also gegen
versehentliche Fremdnutzung, der eigentliche Schutz sind Firestore-Regeln und App
Check.

## App Check: die Erzwingung hängt an `firebaseml`, nicht an `firebasevertexai`

Das ist die Stolperstelle. Das SDK ruft `firebasevertexai.googleapis.com` auf
(`AgentPlatformBackend` in [../src/components/firebase/vertexai.ts](../src/components/firebase/vertexai.ts)),
und genau dieser Dienst muss im API-Key freigegeben sein. **App Check zählt und
erzwingt dieselben Anfragen aber unter dem Namen `firebaseml.googleapis.com`** —
der Altbezeichnung von Firebase AI Logic. Wer die Erzwingung auf
`firebasevertexai` setzt, schaltet ins Leere: unter dem Namen entstehen keine
Verdikte.

Nachsehen, wo die Verdikte wirklich landen:

```bash
TOKEN=$(gcloud auth print-access-token)
curl -s -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $PROJECT" \
  "https://firebaseappcheck.googleapis.com/v1/projects/$PROJECT/services" | jq .
```

Der Web-Client initialisiert App Check in
[../src/hooks/useFirebaseAppCheck.ts](../src/hooks/useFirebaseAppCheck.ts) über
den reCAPTCHA-Enterprise-Provider mit dem Site-Key aus
`NEXT_PUBLIC_RECAPTCHA_KEY` — genauer über die Unterklasse
`BoundedReCaptchaEnterpriseProvider`, die jeden Tokenabruf zeitlich begrenzt.
Ohne die Grenze hielt ein hängender reCAPTCHA-Abruf Firestores Schreib-Stream
bis zum Neustart an (siehe [offline-modus.md](offline-modus.md)). Der Site-Key ist nur für die deployten Domains
freigegeben, `localhost` ist **nicht** darunter.

### Lokal entwickeln

Ohne Debug-Token sind Gemini-Aufrufe von `localhost` seit der Erzwingung
abgelehnt. Abhilfe über `.env.local`:

- `NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN=true` — das SDK schreibt bei jedem Reload ein
  frisches Token in die Browser-Konsole. Einmal in der Firebase Console unter
  App Check → Apps → Debug-Tokens registrieren, dann festnageln.
- `NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN=<uuid>` — ein bereits registriertes Token
  wiederverwenden.

Die Variable ist absichtlich opt-in und steht nie in
`.github/workflows/cloud-run.yml`, damit ein deployter Build nicht versehentlich
auf den Debug-Provider zurückfällt.

### Was bewusst nicht erzwungen ist

Firestore, Storage und Auth stehen weiter auf `UNENFORCED`. Der Grund steht in
den Zahlen: über 30 Tage kommen auf Firestore rund 4,6 Mio. Anfragen mit
gültigem Token, aber auch etwa 223.000 mit `INVALID` und 19.000 mit
`MISSING_OUTDATED_CLIENT`. Eine Erzwingung würde diese Clients mitten im Einsatz
abschneiden. Firestore-Regeln und die Auth-Guards tragen dort ohnehin; App Check
wäre eine zusätzliche Schicht, keine fehlende.

Bei Firebase AI Logic ist es umgekehrt: dort gibt es keine Regelschicht, der Key
ist öffentlich, und die Abrechnung läuft über Tokens. Deshalb ist genau dieser
eine Dienst erzwungen. Firebase erzwingt App Check für AI Logic ab dem
2026-11-02 ohnehin von sich aus, ohne Abschaltmöglichkeit.

## Drift

Die beiden **Firebase-Keys** sind **nicht** in Terraform abgebildet. Das ist
eine bewusste Abwägung: ein `tofu destroy`/`create` auf einem API-Key vergibt
einen neuen Key-String und legt damit die App still, und der Key-String steckt
in GitHub-Variablen, im `.env.local` und in `google-services.json`. Der Preis
dafür ist, dass Firebase die Freigabelisten wieder auffüllt, sobald ein neues
Produkt aktiviert wird. Prüfstand:

```bash
gcloud services api-keys list --project="$PROJECT" --format=json \
  | jq -r '.[] | "\(.displayName): \((.restrictions.apiTargets // []) | length) Ziele"'
```

Wächst eine Zahl gegenüber den 11 bzw. 23 Zielen oben, ist etwas dazugekommen,
das hier nicht begründet ist.

Der dritte Key, `gemini-live`, ist der Gegenentwurf: Er steht in Terraform und
hat genau ein Ziel. Steht dort je etwas anderes als
`generativelanguage.googleapis.com`, ist das kein Drift, sondern ein `apply`,
der nicht gelaufen ist — dann gehört er zurückgesetzt, nicht nachgezogen.
