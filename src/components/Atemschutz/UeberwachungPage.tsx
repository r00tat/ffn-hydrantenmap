'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Fab from '@mui/material/Fab';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { mitUeberwachungsUid, type AtemschutzTrupp } from '../../common/atemschutz';
import useAtemschutzEinsatzdaten from '../../hooks/useAtemschutzEinsatzdaten';
import OfflineListHint from '../site/OfflineListHint';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall, { useFirecallId } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import ExactAlarmHint from './ExactAlarmHint';
import useNotificationPermission, {
  pruefeNotificationErlaubnis,
  type NotificationErlaubnis,
} from '../../hooks/useNotificationPermission';
import useRegisterMessaging from '../../hooks/useRegisterMessaging';
import { requestPermission } from '../firebase/messaging';
import useTicker from '../../hooks/useTicker';
import { updateUeberwachung } from './atemschutzStore';
import UeberwachungCard from './UeberwachungCard';
import {
  ALLE_EINHEITEN as ALLE,
  EINHEIT_STORAGE_KEY,
  leseEinheit,
  ASSP_EINHEIT,
  einheitTabs,
  istEinheitName,
  truppPasstZuEinheit,
  truppsToWatch,
  type EinheitTab,
} from './einheiten';
import useTruppDialogs from './useTruppDialogs';
import AiAssistantButton from '../Map/AiAssistantButton';
import { useFirecallFeature } from '../../hooks/useFeature';
import { useFirecallItems } from '../firebase/firestoreHooks';
import useUeberwachungHinweise from './useUeberwachungHinweise';
import useReplanWarningsOnReconnect from './useReplanWarningsOnReconnect';
import useWakeLock from '../../hooks/useWakeLock';

/**
 * Die **eigene** Einheit des Geräts steht im `localStorage` — nicht am
 * Benutzer und nicht am Einsatz.
 *
 * Nicht am Benutzer, weil auf einem Fahrzeug mehrere Leute ein Konto teilen —
 * das ist hier der Regelfall. Nicht je Einsatz, weil dasselbe Fahrzeug im
 * nächsten Einsatz dieselbe Einheit ist und die Wahl sonst in jedem Einsatz neu
 * zu treffen wäre, im ungünstigsten Moment.
 *
 * Sie ist eine Angabe über das Gerät und **kein Filter**: Sie stellt den
 * eigenen Reiter voran, wählt ihn beim Laden aus, ordnet neue Trupps zu und
 * entscheidet, für welche Trupps die offene Seite selbst warnt. Was angezeigt
 * wird, entscheidet dagegen der Reiter.
 */
// Gespeichert unter `EINHEIT_STORAGE_KEY` (einheiten.ts); das Widget-Popup
// „Neuer Trupp" liest dieselbe Angabe.

/** Welcher Hinweistext zu welchem Erlaubniszustand gehört. */
const PUSH_HINWEIS: Record<
  NotificationErlaubnis,
  'offen' | 'ein' | 'aus' | 'nichtMoeglich'
> = {
  unbekannt: 'offen',
  default: 'offen',
  granted: 'ein',
  denied: 'aus',
  nichtMoeglich: 'nichtMoeglich',
};

/**
 * Atemschutzüberwachung — die Einsatzzeitkontrolle des Gruppenkommandanten.
 *
 * Eine eigene Seite und **kein Reiter des Sammelplatzes**: „Diese übergeordnete
 * Atemschutzüberwachung [am ASSP] hat ausschließlich logistische Aufgaben; sie
 * führt KEINE ZEITKONTROLLE durch." (FH-06 5.3.4). Die Zeitkontrolle beginnt
 * mit dem ersten Trupp und muss deshalb ohne eingerichteten Sammelplatz
 * funktionieren — hier lässt sich ein Trupp auch dann erfassen, wenn er nie
 * über einen ASSP lief.
 *
 * Gearbeitet wird auf derselben Sammlung wie am Sammelplatz
 * (`call/{id}/atemschutzTrupp`): Ein am ASSP bereitgestellter Trupp taucht
 * damit von selbst hier auf, sobald er entsendet ist — „nicht erst, wenn ich
 * ihn suche".
 */
export default function UeberwachungPage() {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const firecallId = useFirecallId();
  const firecall = useFirecall();
  const hatEinsatz = !!firecallId && firecallId !== 'unknown';
  // Ohne Einsatz kein Schreiben: `firecallId` ist dann die Platzhalter-ID
  // `unknown`, und jeder Schreibvorgang darauf endet in permission-denied.
  const canWrite = useFirecallWriteAccess() && hatEinsatz;
  // Switched off: running teams can be finished, new ones cannot be added.
  const canAddTeam = useFirecallFeature('atemschutz') && canWrite;
  const { uid } = useFirebaseLogin();
  const jetzt = useTicker();
  const registerMessaging = useRegisterMessaging();

  const { trupps, fromCache, truppsSettled } =
    useAtemschutzEinsatzdaten(firecallId);
  // Für den Sprach-Assistenten: Ohne die Elemente liefen dort `updateItem`,
  // `deleteItem` und `answerQuestion` stillschweigend ins Leere.
  const firecallItems = useFirecallItems();
  const [meineEinheit, setMeineEinheit] = useState<string>(leseEinheit);
  // Der Reiter startet auf der eigenen Einheit: Der Fokus gehört auf die
  // eigenen Trupps, nicht auf die Gesamtlage.
  const [tab, setTab] = useState<string>(leseEinheit);

  const waehleMeineEinheit = useCallback((wert: string) => {
    setMeineEinheit(wert);
    // Beides in einem Aufruf und nicht in einem Effekt: Wer seine Einheit
    // wechselt, will deren Trupps sehen — und `set-state-in-effect` verbietet
    // die nachgelagerte Variante ohnehin.
    setTab(wert);
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(EINHEIT_STORAGE_KEY, wert);
    } catch {
      // s.o. — die Wahl gilt dann nur für diese Sitzung.
    }
  }, []);

  /** Die Reiter: eigene Einheit zuerst, dann die anderen, dann die Gesamtlage. */
  const tabs = useMemo(
    () =>
      einheitTabs({
        trupps: trupps.protokoll,
        aktuell: trupps.aktuell,
        gewaehlt: meineEinheit,
      }),
    [meineEinheit, trupps.aktuell, trupps.protokoll],
  );

  // Ein Reiter kann verschwinden — der letzte Trupp einer Einheit wird
  // abgemeldet, ein Einsatz gewechselt. Dann gilt die Gesamtlage, statt eine
  // leere Seite unter einem Reiter zu zeigen, den es nicht mehr gibt.
  const aktiverTab = tabs.some((x) => x.key === tab) ? tab : ALLE;

  const passt = useCallback(
    (trupp: AtemschutzTrupp) => truppPasstZuEinheit(trupp, aktiverTab),
    [aktiverTab],
  );

  /**
   * Die Einheit, der ein hier erfasster oder entsendeter Trupp zufällt.
   *
   * Der Reiter zuerst: Wer unter „RLFA-ND" einen Trupp anlegt, erwartet ihn
   * dort und nicht unter einem Reiter, den er gerade nicht ansieht. Steht dort
   * eine Sammelkategorie („ASSP", „alle"), gilt die eigene Einheit.
   */
  const zielEinheit = istEinheitName(aktiverTab)
    ? aktiverTab
    : istEinheitName(meineEinheit)
      ? meineEinheit
      : undefined;

  // Dieselben Dialoge und Schreibwege wie im Widget des Einsatz-Dashboards.
  const {
    openDialog,
    dialogs,
    cardHandlers,
    einheiten,
    vorgabe,
    truppActions: { actorNow },
  } = useTruppDialogs({
    firecallId,
    trupps: trupps.protokoll,
    jetzt,
    meineEinheit,
    zielEinheit,
  });

  // Gemerkt und nicht bei jedem Render neu: Die Liste hängt am Effekt der
  // Warnhinweise, und ein neues Array je Render ließe ihn jedes Mal laufen.
  const imEinsatz = useMemo(
    () => trupps.imEinsatz.filter(passt),
    [passt, trupps.imEinsatz],
  );
  // Bereitgestellt **und** zugeteilt: Aus Sicht der Zeitkontrolle wartet
  // beides auf den Einsatzauftrag. Der Unterschied — hat schon eine Einheit
  // oder nicht — steht auf der Karte, nicht in der Überschrift.
  const bereit = useMemo(
    () => [...trupps.bereit, ...trupps.zugeteilt].filter(passt),
    [passt, trupps.bereit, trupps.zugeteilt],
  );
  const zurueck = useMemo(
    () => trupps.zurueck.filter(passt),
    [passt, trupps.zurueck],
  );
  // `frueher` und nicht `protokoll`: Ein Trupp unter Atemschutz stand sonst
  // zweimal auf der Seite — oben in seinem Abschnitt und darunter noch einmal
  // als Protokollkarte, die nichts beitrug.
  const protokoll = useMemo(
    () => trupps.frueher.filter(passt),
    [passt, trupps.frueher],
  );
  const aktuellIds = useMemo(
    () => new Set(trupps.aktuell.map((x) => x.id)),
    [trupps.aktuell],
  );

  /**
   * Für welche Trupps die **offene Seite** selbst warnt.
   *
   * Bewusst nicht die angezeigte Liste: Ein Blick auf den Reiter des
   * Sammelplatzes darf die Warnungen der eigenen Trupps nicht abschalten. Die
   * Zuständigkeit entscheidet, nicht die Ansicht — also die Trupps der eigenen
   * Einheit und die, an denen dieses Konto schon gearbeitet hat
   * (`ueberwachungUids`, dieselbe Liste, die der Push-Versand verwendet).
   *
   * Ohne eigene Einheit bleibt es bei allen Trupps im Einsatz: Wer die
   * Gesamtlage offen hat, soll nicht weniger sehen als vorher.
   */
  const zuUeberwachen = useMemo(
    () => truppsToWatch(trupps.imEinsatz, meineEinheit, uid),
    [meineEinheit, trupps.imEinsatz, uid],
  );

  /**
   * Trupps, die dieses Gerät schon einmal eingetragen hat — je Sitzung.
   *
   * Ohne das liefe der Schreibvorgang bei jedem Tick der Uhr erneut: Der
   * Effekt unten sieht seine eigene Wirkung erst, wenn Firestore sie
   * zurückgespielt hat.
   */
  const eingetragen = useRef(new Set<string>());

  // Warnungen aus der offenen Seite heraus — der Serverlauf erreicht nur
  // Geräte mit Push-Token, und in der Entwicklung gibt es keinen Zeitplan.
  useUeberwachungHinweise({
    firecallId,
    firecallName: firecall?.name,
    trupps: zuUeberwachen,
    settled: truppsSettled,
    jetzt,
    vorgabe,
  });

  // Offline kommt kein Push: Solange ein Trupp unter Atemschutz ist, bleibt
  // der Bildschirm an, damit die Warnung aus der Seite gesehen wird.
  const screenAwake = useWakeLock(hatEinsatz && trupps.imEinsatz.length > 0);

  // Beim Reconnect die Serverwarnung aller Trupps im Einsatz nachplanen — auch
  // derer, die ein anderes Gerät angelegt hat.
  const activeTruppIds = useMemo(
    () =>
      trupps.imEinsatz.flatMap((tr) => (tr.id ? [tr.id] : [])),
    [trupps.imEinsatz],
  );
  useReplanWarningsOnReconnect(
    hatEinsatz ? firecallId : undefined,
    activeTruppIds,
  );

  // Nur die einmalige Bestätigung nach dem Einschalten — kein Dauerzustand.
  const [pushBestaetigung, setPushBestaetigung] = useState(false);

  /**
   * Der Zustand kommt vom **Gerät** und nicht aus dieser Sitzung.
   *
   * Vorher stand er in einem `useState`, das mit „offen" begann: Nach jedem
   * Neuladen forderte die Seite erneut auf, Benachrichtigungen einzuschalten,
   * obwohl die Erlaubnis längst erteilt war. Siehe `useNotificationPermission`.
   */
  const pushErlaubnis = useNotificationPermission();

  /**
   * Ist die Erlaubnis schon erteilt, wird der Push-Token ohne Zutun
   * nachgetragen.
   *
   * Ohne das hätte ein Gerät die Erlaubnis, aber keinen registrierten Token —
   * die Warnung käme dann nur, solange die Seite offen ist. Ein Dialog erscheint
   * dabei nicht (die Erlaubnis liegt vor), und `registerMessaging` tut nichts,
   * wenn der Token schon eingetragen ist.
   */
  useEffect(() => {
    if (pushErlaubnis !== 'granted') return;
    registerMessaging().catch((err) => {
      console.warn('Push-Registrierung fehlgeschlagen', err);
    });
  }, [pushErlaubnis, registerMessaging]);

  /** Benachrichtigungen einschalten — als Handlung und nicht beim Laden. */
  const handlePushErlauben = useCallback(async () => {
    const erlaubt = await requestPermission().catch(() => false);
    if (erlaubt) {
      await registerMessaging().catch((err) => {
        console.warn('Push-Registrierung fehlgeschlagen', err);
      });
    }
    // Nachlesen statt merken: In Safari und in der App gibt es kein
    // `change`-Ereignis, auf das der Hook warten könnte.
    await pruefeNotificationErlaubnis();
    setPushBestaetigung(erlaubt);
  }, [registerMessaging]);

  /**
   * Ob überhaupt ein Hinweis nötig ist.
   *
   * Bei erteilter Erlaubnis nicht: Dann kommen die Warnungen an, und das ist
   * der Normalfall — dafür braucht es keine dauerhafte Zeile.
   */
  const braucheHinweis =
    pushErlaubnis !== 'granted' && pushErlaubnis !== 'unbekannt';

  /**
   * Wer „meine Einheit" gesetzt hat, ist für deren Trupps zuständig — ohne
   * dass jemand „übernehmen" drückt.
   *
   * Nötig ist das für den **Push**: Die offene Seite warnt ohnehin
   * (`zuUeberwachen`), aber der Serverlauf schickt nur an `ueberwachungUids`.
   * Ohne Eintrag bliebe das Telefon stumm, sobald die Seite zu ist — und genau
   * dann soll es läuten.
   *
   * Beschränkt auf die jüngsten Zeilen und die nicht abgemeldeten: Ein
   * Seitenaufruf soll nicht in jede historische Zeile des Einsatzes schreiben.
   */
  useEffect(() => {
    if (!canWrite || !uid || !istEinheitName(meineEinheit)) return;
    for (const trupp of trupps.aktuell) {
      if (!trupp.id || eingetragen.current.has(trupp.id)) continue;
      if (trupp.status === 'abgemeldet') continue;
      if (!truppPasstZuEinheit(trupp, meineEinheit)) continue;
      if (trupp.ueberwachungUids?.includes(uid)) continue;
      eingetragen.current.add(trupp.id);
      void updateUeberwachung(
        firecallId,
        trupp.id,
        { ueberwachungUids: mitUeberwachungsUid(trupp.ueberwachungUids, uid) },
        actorNow(),
      ).catch((err) => {
        console.warn('Eintragen in die Warnliste fehlgeschlagen', err);
      });
    }
  }, [actorNow, canWrite, firecallId, meineEinheit, trupps.aktuell, uid]);


  const karte = (trupp: AtemschutzTrupp) => (
    <UeberwachungCard
      key={trupp.id}
      trupp={trupp}
      jetzt={jetzt}
      vorgabe={vorgabe}
      canWrite={canWrite}
      istAktuell={aktuellIds.has(trupp.id)}
      {...cardHandlers(trupp)}
    />
  );

  /** Benannte Einheiten stehen für sich; die Kategorien werden übersetzt. */
  const tabLabel = (eintrag: EinheitTab) =>
    eintrag.name ??
    (eintrag.key === ALLE
      ? t('ueberwachung.einheitAlle')
      : t(
          `ueberwachung.zuordnung.${
            eintrag.key === ASSP_EINHEIT ? 'assp' : 'keine'
          }` as 'ueberwachung.zuordnung.assp',
        ));

  const abschnitt = (
    key: 'imEinsatz' | 'bereit' | 'zurueck',
    liste: AtemschutzTrupp[],
  ) => (
    <Box sx={{ mb: 3 }}>
      <Typography variant="h6" gutterBottom>
        {t(`ueberwachung.sections.${key}`)}
        {liste.length > 0 && ` (${liste.length})`}
      </Typography>
      {liste.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t(`ueberwachung.empty.${key}`)}
        </Typography>
      ) : (
        <Stack spacing={1}>{liste.map(karte)}</Stack>
      )}
    </Box>
  );

  return (
    <Container maxWidth="lg" sx={{ py: 3, pb: 12 }}>
      <Typography variant="h4" gutterBottom>
        {t('ueberwachung.title')}
      </Typography>

      {!hatEinsatz && (
        // Ohne gewählten Einsatz gibt es keine Sammlung, in die geschrieben
        // werden könnte — ein Formular anzubieten führte in ein
        // permission-denied auf die Platzhalter-ID `unknown`.
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t('ueberwachung.keinEinsatz')}
        </Alert>
      )}

      {hatEinsatz && !canWrite && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('readOnly')}
        </Alert>
      )}

      {canWrite && braucheHinweis && (
        // Nur, wenn etwas zu tun oder zu wissen ist. Bei erteilter Erlaubnis
        // steht hier **nichts**: Ein dauerhaftes „ist eingeschaltet" nimmt auf
        // einem Handy die Zeile weg, in der der erste Trupp stehen soll — die
        // Bestätigung kommt einmal kurz als Einblendung. Solange die Erlaubnis
        // noch nicht gelesen ist (Server-Render, erster Moment nach dem Laden),
        // ebenfalls nichts, sonst blitzte die Aufforderung auf, obwohl längst
        // alles eingeschaltet ist.
        <Alert
          severity={pushErlaubnis === 'default' ? 'info' : 'warning'}
          sx={{ mb: 2 }}
          action={
            // Bei „denied" hilft der Knopf nicht mehr: Der Browser fragt nach
            // einer Ablehnung nicht wieder, das geht nur über seine
            // Website-Einstellungen. Genauso bei einem Gerät ohne
            // Benachrichtigungen.
            pushErlaubnis === 'default' ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => void handlePushErlauben()}
              >
                {t('ueberwachung.actions.pushErlauben')}
              </Button>
            ) : undefined
          }
        >
          {t(
            `ueberwachung.pushHinweis.${PUSH_HINWEIS[pushErlaubnis]}` as 'ueberwachung.pushHinweis.offen',
          )}
        </Alert>
      )}

      {/* Erst wenn Benachrichtigungen erlaubt sind, lohnt die Frage nach der
          Pünktlichkeit; sonst kommt ohnehin keine an. */}
      {canWrite && pushErlaubnis === 'granted' && <ExactAlarmHint />}

      {screenAwake && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ mb: 1 }}
        >
          {t('ueberwachung.wakeLockAktiv')}
        </Typography>
      )}

      {hatEinsatz && (
        <OfflineListHint
          fromCache={fromCache}
          empty={trupps.protokoll.length === 0}
        />
      )}

      <Snackbar
        open={pushBestaetigung}
        autoHideDuration={4000}
        onClose={() => setPushBestaetigung(false)}
        message={t('ueberwachung.pushHinweis.ein')}
      />

      <Stack
        direction="row"
        spacing={2}
        sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}
      >
        {/* Die eigene Einheit ist eine Angabe über *dieses Gerät* und kein
            Filter: Sie stellt den eigenen Reiter voran und ordnet neue Trupps
            zu. Zur Wahl stehen deshalb alle Fahrzeuge des Einsatzes, nicht nur
            die, an denen schon ein Trupp hängt. */}
        <TextField
          select
          size="small"
          label={t('ueberwachung.einheit')}
          helperText={t('ueberwachung.einheitHint')}
          value={einheiten.includes(meineEinheit) ? meineEinheit : ALLE}
          onChange={(e) => waehleMeineEinheit(e.target.value)}
          sx={{ minWidth: 220 }}
        >
          <MenuItem value={ALLE}>{t('ueberwachung.einheitKeine')}</MenuItem>
          {einheiten.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        {canAddTeam && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => openDialog({ art: 'trupp' })}
          >
            {t('ueberwachung.actions.truppErfassen')}
          </Button>
        )}
      </Stack>

      {/* Ein Reiter je Einheit statt eines Filters über einer Liste: Die Wahl
          wirkt damit auf *alle* Abschnitte — vorher blieben „Zurück" und
          „Protokoll" unverändert stehen, und niemand konnte mehr sagen, welche
          Trupps die eigenen sind und welche am Sammelplatz stehen. Scrollbar,
          weil an einem größeren Einsatz mehr Einheiten zusammenkommen, als in
          eine Handy-Zeile passen. */}
      <Tabs
        value={aktiverTab}
        onChange={(_, wert: string) => setTab(wert)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
      >
        {tabs.map((eintrag) => (
          <Tab
            key={eintrag.key}
            value={eintrag.key}
            label={`${tabLabel(eintrag)}${eintrag.anzahl > 0 ? ` (${eintrag.anzahl})` : ''}`}
          />
        ))}
      </Tabs>

      {abschnitt('imEinsatz', imEinsatz)}
      {abschnitt('bereit', bereit)}
      {abschnitt('zurueck', zurueck)}

      <Divider sx={{ my: 3 }} />
      {/* Eingeklappt, und zwar standardmäßig: Das Protokoll wächst mit jeder
          Bereitstellung und schob die laufende Lage nach oben aus dem Blick.
          `unmountOnExit`, damit die eingeklappten Karten samt ihrer Kurven gar
          nicht gezeichnet werden. */}
      <Accordion
        disableGutters
        variant="outlined"
        slotProps={{ transition: { unmountOnExit: true } }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="h6">
            {t('trupp.sections.protokoll')}
            {protokoll.length > 0 && ` (${protokoll.length})`}
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          {/* Auf die *gefilterte* Liste geprüft: Sonst blieb unter einem Reiter
              ohne eigene Zeilen eine leere Fläche ohne Erklärung stehen. */}
          {protokoll.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('ueberwachung.protokollLeer')}
            </Typography>
          ) : (
            <Stack spacing={1}>{protokoll.map(karte)}</Stack>
          )}
        </AccordionDetails>
      </Accordion>

      {canWrite && (
        // Derselbe Assistent wie auf Karte und Tagebuch — mit allen
        // Werkzeugen, nicht nur den Trupp-Werkzeugen. Über dem Plus-Knopf:
        // 24 px Rand, 56 px Fab, 16 px Abstand.
        <AiAssistantButton
          firecallItems={firecallItems}
          containerSx={{ position: 'fixed', bottom: 96, right: 24 }}
        />
      )}

      {canAddTeam && (
        <Fab
          color="primary"
          sx={{ position: 'fixed', bottom: 24, right: 24 }}
          aria-label={t('ueberwachung.actions.truppErfassen')}
          onClick={() => openDialog({ art: 'trupp' })}
        >
          <AddIcon />
        </Fab>
      )}

      {dialogs}
    </Container>
  );
}
