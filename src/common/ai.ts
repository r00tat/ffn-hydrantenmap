/**
 * Shared AI/Gemini configuration constants.
 * Update the model name here to change it for both client and server.
 *
 * `gemini-helium` ist der von Google empfohlene Nachfolger von
 * `gemini-4-hydrogen`: in der Standard-Denkstufe so gut wie Hydrogen, aber
 * mit über 40 % weniger Ausgabetokens. Was dabei zu beachten ist:
 *
 * - Nur in `global` und `us` verfügbar, **nicht in `eu`** (Hydrogen gab es
 *   noch in der EU-Multiregion). Browser und Server rufen deshalb `global`
 *   auf; die Auswertung der Alarmdepeschen bleibt damit nicht mehr
 *   garantiert in der EU. Bewusst so entschieden — wer die EU-Verarbeitung
 *   wieder braucht, muss am Server zu einem Modell mit `eu`-Endpunkt
 *   zurück (`gemini-4-hydrogen` oder `gemini-4-neon`).
 * - `temperature`, `topP` und `topK` werden ignoriert, `thinkingBudget` und
 *   explizites Context Caching lehnt das Modell ab; nichts davon steht hier
 *   in einer Anfrage.
 * - Die Standard-Denkstufe ist `HIGH`, `MEDIUM` ist neu kalibriert. Wo die
 *   Antwortzeit zählt, ist sie ausdrücklich gesetzt (Sprach-Assistent: `LOW`).
 * - Die Live-API kann Helium nicht — `GEMINI_LIVE_MODEL` bleibt deshalb
 *   ein eigenes Modell (`gemini-live-1`).
 */
export const GEMINI_MODEL = 'gemini-helium';

/**
 * Modell der Live-Sitzung des Sprach-Assistenten.
 *
 * Nicht dasselbe Modell und nicht derselbe Dienst wie oben: Die Live-API führt
 * eigene Modellnamen, und für Gemini 3 und 4 gibt es sie nur über die Gemini
 * Developer API — angesprochen wird sie direkt, mit einem kurzlebigen Token
 * statt eines API-Keys.
 *
 * Der Name geht ausschließlich serverseitig in das Token ein; der Browser kann
 * ihn nicht überschreiben.
 *
 * Warum `gemini-live-1` (GA seit 2026-12-16): von Google empfohlener
 * Nachfolger von `gemini-4-live`, mit zuverlässigeren mehrstufigen
 * Werkzeugaufrufen und gleichmäßigerer Stimme in langen Gesprächen. Die
 * Listenpreise sind gleich, Eingaben aus dem impliziten Cache deutlich
 * günstiger. Der Ablauf eines Sprecherwechsels (`turnComplete`) bleibt
 * unverändert, solange die Denkstufe `MINIMAL` ist (siehe
 * `GEMINI_LIVE_THINKING_LEVEL`).
 *
 * Eine Einschränkung gegenüber `gemini-4-live`: Über `BidiGenerateContent`
 * nimmt das Modell weder `setup.historyConfig` noch Beiträge mit
 * `role: 'model'` an. Kartenkontext und Gedächtnis gehen deshalb
 * ausschließlich als `role: 'user'` hinaus (`liveConnection.ts`).
 *
 * Siehe [docs/ai-sprachassistent.md](../../docs/ai-sprachassistent.md).
 */
export const GEMINI_LIVE_MODEL = 'gemini-live-1';

/**
 * Denkstufe der Live-Sitzung — ausdrücklich `MINIMAL`, der schnelle Modus.
 *
 * `gemini-live-1` vereint, was bei 3.8 zwei Modelle waren (`gemini-3.8-live`
 * und `-extended-thinking`): Ab `LOW` denkt es im Hintergrund und spricht
 * dabei Zwischenmeldungen. Das ist hier der falsche Tausch, und es wäre
 * kein reiner Konfigurationswechsel:
 *
 * - Ab `LOW` müssen alle Werkzeuge `behavior: NON_BLOCKING` tragen, sonst
 *   lehnt der Server sie ab. Unsere sind blockierend — das Ergebnis eines
 *   Kartenwerkzeugs soll in der Antwort stehen, nicht nachgereicht werden.
 * - Ein Beitrag ist dann nicht mehr mit `turnComplete` fertig, sondern erst
 *   mit `interactionStatus: IDLE`; die Gesprächsführung müsste umgebaut werden.
 * - Die Aufgabe ist ein Satz und ein Werkzeugaufruf; hier zählt die Antwortzeit.
 *
 * Gesetzt statt weggelassen, obwohl beides heute dasselbe bedeutet: Bei
 * `gemini-4-hydrogen` und `gemini-helium` hat Google die Vorgabe auf `HIGH`
 * gelegt. Ändert sich
 * die Vorgabe hier ebenso, würde die Sitzung sonst unbemerkt langsamer und
 * der Server lehnte die blockierenden Werkzeuge ab.
 */
export const GEMINI_LIVE_THINKING_LEVEL = 'MINIMAL';

/**
 * Der Satz, der den gesprochenen Beitrag abschließt — in beiden Wegen
 * derselbe, deshalb steht er hier und nicht zweimal in den Hooks.
 *
 * Er hieß einmal „Das Gesagte ist der Befehl des Benutzers. Führe ihn aus."
 * und hat damit jede Frage zum Befehl erklärt. Das Werkzeug `answerQuestion`
 * ist aber beschrieben mit „use this when the user asks a question **rather
 * than giving a command**" — der Abschlusssatz hat es also gerade dann
 * ausgeschlossen, wenn es gebraucht wurde. Übrig blieb `createDiary`, das
 * sich selbst als „DEFAULT action … does not match any other tool" anbietet.
 * „Wie ist die aktuelle Lage?" landete so als Tagebucheintrag statt als
 * Antwort.
 */
export const VOICE_TURN_PROMPT =
  'Das Gesagte ist die Eingabe des Benutzers — eine Anweisung oder eine Frage. ' +
  'Führe eine Anweisung aus. Beantworte eine Frage und lege sie nicht als ' +
  'Tagebucheintrag ab.';

/**
 * Die Gesprächsregeln, die einmal zu Beginn einer Live-Sitzung hinausgehen.
 *
 * Anders als `VOICE_TURN_PROMPT` hängt dieser Satz nicht an einem einzelnen
 * Beitrag: Im Gespräch gibt es keinen Abschluss, an den sich etwas anhängen
 * ließe — der Server schließt den Sprecherwechsel selbst, sobald es still
 * wird. Was das Modell über seine Rolle wissen muss, muss deshalb da sein,
 * bevor das erste Wort fällt.
 *
 * Der Hinweis auf Fragen steht hier aus demselben Grund wie in
 * `VOICE_TURN_PROMPT`: `answerQuestion` ist beschrieben mit „use this when the
 * user asks a question **rather than giving a command**", während `createDiary`
 * sich als „DEFAULT action … does not match any other tool" anbietet. Ohne
 * ausdrückliche Ansage landet „Wie ist die aktuelle Lage?" als
 * Tagebucheintrag.
 *
 * Die Bitte um Nachfrage bei Bruchstücken hat denselben Ursprung von der
 * anderen Seite: Bis das Mikrofon offen ist, vergeht Zeit, und was dann noch
 * ankommt, ist ein Satzrumpf. „wie kannst du mich im Strahlenschutzeinsatz
 * unterstützen" wurde zu „Satz unterstützen" — keine Frage mehr, sondern etwas,
 * das wie eine Meldung aussieht. Der Satzanfang ist inzwischen gerettet (siehe
 * `startConversation`); die Regel bleibt, weil kein Mikrofon jedes Wort trifft
 * und ein halb verstandener Satz im Einsatztagebuch ein falscher Nachweis ist.
 *
 * Die Bitte um kurze Antworten ist keine Kosmetik: Gesprochen wird jede Antwort
 * in voller Länge, und am Einsatzort hört niemand einem Absatz zu.
 */
export const CONVERSATION_PROMPT =
  'Du führst jetzt ein gesprochenes Gespräch mit einer Einsatzkraft. ' +
  'Jeder Beitrag ist entweder eine Anweisung oder eine Frage. ' +
  'Führe eine Anweisung aus. Beantworte eine Frage und lege sie nicht als ' +
  'Tagebucheintrag ab. ' +
  'Verstehst du einen Beitrag nur bruchstückhaft, frage nach, statt ihn ' +
  'abzulegen — ein halb verstandener Satz wird nie zum Tagebucheintrag. ' +
  'Antworte kurz, in einem oder zwei Sätzen, und in ganzen Worten ohne ' +
  'Aufzählungszeichen — deine Antwort wird vorgelesen. ' +
  'Der Kartenkontext liegt dir vor und wird nach jeder Änderung aufgefrischt. ' +
  'Stehen darin unter memory.notes Notizen, nenne sie in deiner ersten Antwort ' +
  'in einem kurzen Satz, damit der Benutzer weiß, was noch gilt.';
