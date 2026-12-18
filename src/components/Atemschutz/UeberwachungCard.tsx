'use client';

import { Fragment } from 'react';
import AirIcon from '@mui/icons-material/Air';
import BuildIcon from '@mui/icons-material/Build';
import EditIcon from '@mui/icons-material/Edit';
import FlagIcon from '@mui/icons-material/Flag';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import UTurnLeftIcon from '@mui/icons-material/UTurnLeft';
import SpeedIcon from '@mui/icons-material/Speed';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import {
  gruppiereTruppGeraete,
  truppGeraetLabel,
  truppLabel,
  type AtemschutzTrupp,
  type Druckabfrage,
  type Geraetesatz,
  type TruppEvent,
} from '../../common/atemschutz';
import {
  RESERVEDRUCK_BAR,
  berechneStand,
  dringlichkeit,
  faelligeWarnungen,
  fortschrittProzent,
  istVorwarnung,
  sortierteAbfragen,
  type Dringlichkeit,
} from '../../common/atemschutzUeberwachung';
import DruckVerlaufChart from './DruckVerlaufChart';
import type { DruckabfrageEreignis } from './DruckabfrageDialog';
import PendingSyncIcon from '../site/PendingSyncIcon';
import { ASSP_EINHEIT, istEinheitName, zuordnungKey } from './einheiten';

export interface UeberwachungCardProps {
  trupp: AtemschutzTrupp;
  /** Die laufende Uhr aus `useTicker` — die Anzeige schreibt sich damit fort. */
  jetzt: Date;
  vorgabe: Geraetesatz;
  canWrite: boolean;
  /** Nur an der jüngsten Bereitstellung darf der Zustand geändert werden. */
  istAktuell: boolean;
  onUebernehmen: () => void;
  onBearbeiten: () => void;
  onDruckabfrage: () => void;
  onGeraete: () => void;
  onEinsatzauftrag: () => void;
  /** Erneut bereitstellen bei derselben Einheit — ohne Abmarsch. */
  onBereitZumAbmarsch: () => void;
  onRueckkehr: () => void;
  /**
   * Statusknöpfe im Einsatz: Ankunft, Pause/Fortsetzen und Rückzug öffnen die
   * Druckabfrage mit vorgewähltem Ereignis. Ohne Handler entfallen sie.
   */
  onEreignis?: (ereignis: DruckabfrageEreignis) => void;
  /** Zurückgekehrter Trupp geht erneut hinein — als neue Bereitstellung. */
  onErneutEinsatz: () => void;
  /** Zurückgekehrter Trupp geht zurück an den Sammelplatz. */
  onAnSammelplatz: () => void;
  /** Eine erfasste Meldung korrigieren oder löschen. */
  onEditAbfrage?: (abfrage: Druckabfrage) => void;
  /** Zeit und Druck von Abmarsch oder Rückkehr korrigieren. */
  onEditEvent?: (event: TruppEvent) => void;
  /**
   * Änderungen am Trupp (z. B. die letzte Druckabfrage) liegen erst auf dem
   * Gerät — `snapshot.metadata.hasPendingWrites`.
   */
  pendingSync?: boolean;
}

/** Eine Zeile des Druckverlaufs: Uhrzeit, Druck, wofür der Wert steht. */
interface VerlaufZeile {
  key: string;
  zeitpunkt: string;
  druck?: number;
  label: string;
  /** Was das Bearbeiten dieser Zeile öffnet. */
  edit: () => void;
}

const FARBE: Record<Dringlichkeit, 'success' | 'warning' | 'error'> = {
  ok: 'success',
  achtung: 'warning',
  kritisch: 'error',
  ueberschritten: 'error',
};

export default function UeberwachungCard({
  trupp,
  jetzt,
  vorgabe,
  canWrite,
  istAktuell,
  onUebernehmen,
  onBearbeiten,
  onDruckabfrage,
  onGeraete,
  onEinsatzauftrag,
  onBereitZumAbmarsch,
  onRueckkehr,
  onEreignis,
  onErneutEinsatz,
  onAnSammelplatz,
  onEditAbfrage,
  onEditEvent,
  pendingSync = false,
}: UeberwachungCardProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const format = useFormatter();

  const uhrzeit = (iso?: string) =>
    iso
      ? format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' })
      : '';
  /** Für die Anzeige gerundet — Zehntel bar oder Sekunden hilft hier niemandem. */
  const rund = (wert: number) => Math.round(wert);

  const stand = berechneStand(trupp, jetzt, { vorgabe });
  const imEinsatz = trupp.status === 'imEinsatz';
  // Aus Sicht der Zeitkontrolle wartet ein zugeteilter Trupp auf seinen
  // Einsatzauftrag — genau wie ein bereitgestellter. Erst der Auftrag schickt
  // ihn unter Atemschutz.
  const wartetAufAuftrag =
    trupp.status === 'bereit' || trupp.status === 'zugeteilt';
  const stufe = stand && imEinsatz ? dringlichkeit(stand) : 'ok';
  const warnungen = imEinsatz
    ? faelligeWarnungen(trupp, jetzt, { vorgabe })
    : [];
  const abfragen = sortierteAbfragen(trupp);
  const kannKorrigieren = canWrite && !!onEditAbfrage && !!onEditEvent;
  // Die *ersten* Meldungen je Ereignis — dieselbe Wahl wie in
  // `berechneStand`: „Flaschendruck bei Erreichen des Einsatzzieles" gibt es
  // einmal, eine spätere Zeile mit demselben Haken ist keine zweite Ankunft.
  const ersteZielmeldung = abfragen.find((a) => a.amZiel === true);
  const ersteRueckzugsmeldung = abfragen.find((a) => a.rueckzug === true);
  const geraeteGruppen = gruppiereTruppGeraete(trupp.truppGeraete);
  const uebernommen = !!trupp.ueberwachungSeit;
  const uebergeben = !!trupp.ueberwachungBis;

  const zuordnung = zuordnungKey(trupp);
  const zuordnungLabel = istEinheitName(zuordnung)
    ? zuordnung
    : t(
        `ueberwachung.zuordnung.${
          zuordnung === ASSP_EINHEIT ? 'assp' : 'keine'
        }` as 'ueberwachung.zuordnung.assp',
      );

  /**
   * Der Druckverlauf als Zeilen.
   *
   * Der Abmarsch steht nicht in `abfragen` (er ist `abmarschZeit` +
   * `druckAbmarsch`), die Rückkehr auch nicht — für die Anzeige gehören alle
   * drei in dieselbe Spalte.
   */
  const verlauf: VerlaufZeile[] = [
    ...(trupp.abmarschZeit
      ? [
          {
            key: 'abmarsch',
            zeitpunkt: trupp.abmarschZeit,
            druck: trupp.druckAbmarsch,
            label: t('ueberwachung.abmarschUm'),
            edit: () => onEditEvent?.('abmarsch'),
          },
        ]
      : []),
    ...abfragen.map((a, i) => ({
      key: `abfrage-${i}-${a.zeitpunkt}`,
      zeitpunkt: a.zeitpunkt,
      druck: a.druck,
      // Eine gewöhnliche Zwischenabfrage bleibt unbeschriftet: Stünde an jeder
      // Zeile „Druckabfrage", fielen Ankunft, Rückzug und Rückkehr nicht mehr
      // auf. Eine Statusmeldung trägt dagegen ihre Bemerkung — sonst stünde
      // dort eine Zeile aus Uhrzeit und Gedankenstrich.
      //
      // Beschriftet wird nur die **erste** Meldung je Ereignis — dieselbe, mit
      // der `berechneStand` rechnet. Zeilen aus der Zeit, als der Dialog den
      // Haken vorbelegte, tragen `amZiel` an jeder Folgeabfrage; stünde
      // „Ankunft" an allen, wäre die eine, auf die es ankommt, nicht zu
      // finden.
      label:
        [
          a === ersteZielmeldung && t('ueberwachung.amZielKurz'),
          a === ersteRueckzugsmeldung && t('ueberwachung.rueckzugKurz'),
          a.pause === 'start' && t('ueberwachung.actions.pause'),
          a.pause === 'ende' && t('ueberwachung.actions.fortsetzen'),
        ]
          .filter(Boolean)
          .join(' · ') || (a.bemerkung ?? ''),
      edit: () => onEditAbfrage?.(a),
    })),
    ...(trupp.rueckkehrZeit
      ? [
          {
            key: 'rueckkehr',
            zeitpunkt: trupp.rueckkehrZeit,
            druck: trupp.druckRueckkehr,
            label: t('trupp.actions.rueckkehr'),
            edit: () => onEditEvent?.('rueckkehr'),
          },
        ]
      : []),
  ];

  return (
    <Card
      variant="outlined"
      sx={
        imEinsatz && stufe !== 'ok'
          ? { borderColor: `${FARBE[stufe]}.main`, borderWidth: 2 }
          : undefined
      }
    >
      <CardContent sx={{ pb: 1 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}
        >
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {truppLabel(trupp)}
          </Typography>
          <Chip
            size="small"
            color={imEinsatz ? 'warning' : wartetAufAuftrag ? 'success' : 'info'}
            label={t(`trupp.status.${trupp.status}`)}
          />
          {imEinsatz && stand?.pausiertSeit && (
            <Chip
              size="small"
              color="info"
              icon={<PauseIcon />}
              label={t('ueberwachung.pausiertSeit', { zeit: uhrzeit(stand.pausiertSeit) })}
            />
          )}
          {trupp.laufendeNummer > 1 && (
            <Chip
              size="small"
              variant="outlined"
              label={t('trupp.laufendeNummer', { n: trupp.laufendeNummer })}
            />
          )}
          {uebergeben && (
            // Der Trupp ist regeneriert oder wird es gerade — er steht nicht
            // mehr unter dieser Zeitkontrolle. Ohne diesen Vermerk stünde am
            // Ende des Einsatzes an jedem Trupp ein Gruppenkommandant, der ihn
            // „überwacht".
            <Chip
              size="small"
              variant="outlined"
              color="info"
              label={t('ueberwachung.uebergeben', {
                zeit: uhrzeit(trupp.ueberwachungBis),
              })}
            />
          )}
          {!uebernommen && (
            // Der sichtbare Unterschied zwischen „steht in der Liste" und
            // „ich habe die Zeitkontrolle": Die Übergabe ist der Punkt, an dem
            // die Verantwortung wechselt, und sie soll nicht dadurch
            // stattfinden, dass jemand die Seite offen hat.
            <Tooltip title={t('ueberwachung.uebernehmenKurz')} describeChild>
              <Chip
                size="small"
                variant="outlined"
                color="default"
                label={t('ueberwachung.nichtUebernommen')}
              />
            </Tooltip>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {canWrite && (
            <>
              <Tooltip title={t('ueberwachung.geraeteTitle')}>
                <span>
                  <IconButton
                    size="small"
                    aria-label={t('ueberwachung.geraeteTitle')}
                    onClick={onGeraete}
                  >
                    <BuildIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={t('ueberwachung.bearbeitenTitle')}>
                <span>
                  <IconButton
                    size="small"
                    aria-label={tCommon('edit')}
                    onClick={onBearbeiten}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </>
          )}
        </Stack>

        <Typography variant="body2">{trupp.mitglieder.join(' · ')}</Typography>

        {/* Die Zuordnung steht in der Textzeile und nicht als Chip: Im Kopf
            stehen schon Zustand, Bereitstellung und die Vermerke der Übergabe —
            ein weiterer Chip macht die Karte nicht klarer, sondern voller.
            Genannt wird sie **immer**, auch ohne Einheit: Eine leere Stelle
            wäre nicht von „steht am Sammelplatz" zu unterscheiden. */}
        <Typography variant="body2" color="text.secondary" component="div">
          {[
            `${t('ueberwachung.einheitKurz')}: ${zuordnungLabel}`,
            trupp.auftrag &&
              `${t('ueberwachung.auftragKurz')}: ${trupp.auftrag}`,
            trupp.einsatzziel &&
              `${t('ueberwachung.einsatzziel')}: ${trupp.einsatzziel}`,
            trupp.ueberwachtVon &&
              `${t('ueberwachung.ueberwachtVon')}: ${trupp.ueberwachtVon}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>

        {imEinsatz && stand && (
          <>
            {warnungen.map((w) => {
              // Vor dem Zeitpunkt orange und „vorwarnen", ab dem Zeitpunkt rot
              // und „auffordern": Ein roter Fehler-Alert mit dem Wort
              // „vorwarnen" wäre ein Widerspruch in sich.
              const vorwarnung = istVorwarnung(stand, w.key);
              const severity =
                w.key === 'rueckzug' && !vorwarnung ? 'error' : 'warning';
              let text: string;
              if (vorwarnung) {
                text = t('ueberwachung.warnungen.rueckzugVoraus', {
                  minuten: Math.max(1, rund(stand.minutenBisRueckzug)),
                  zeit: uhrzeit(stand.rueckzugZeit),
                });
              } else if (w.key === 'rueckzug') {
                text = t('ueberwachung.warnungen.rueckzug', {
                  minuten: rund(-stand.minutenBisRueckzug),
                });
              } else {
                text = t(
                  `ueberwachung.warnungen.${w.key}` as 'ueberwachung.warnungen.drittel',
                  { zeit: uhrzeit(w.faelligSeit) },
                );
              }
              return (
                <Alert key={w.key} severity={severity} sx={{ mt: 1 }}>
                  {text}
                </Alert>
              );
            })}

            <Box sx={{ mt: 1.5 }}>
              <LinearProgress
                variant="determinate"
                color={FARBE[stufe]}
                value={fortschrittProzent(stand)}
                sx={{ height: 8, borderRadius: 1 }}
              />
            </Box>

            <Stack
              direction="row"
              spacing={2}
              sx={{ mt: 1.5, flexWrap: 'wrap', rowGap: 1 }}
            >
              {/* Links der Abmarsch: Jede Zahl rechts davon ist von diesem
                  Zeitpunkt aus gerechnet, und ohne ihn lässt sich nicht
                  einschätzen, wie belastbar die Schätzung ist. */}
              <Box>
                <Typography variant="caption" color="text.secondary">
                  {t('ueberwachung.abmarschUm')}
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  {uhrzeit(trupp.abmarschZeit)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t('ueberwachung.seitMinuten', {
                    minuten: rund(stand.einsatzMinuten),
                  })}
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  {t('ueberwachung.vermuteterDruck')}
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  <SpeedIcon
                    fontSize="small"
                    sx={{ verticalAlign: 'text-bottom', mr: 0.5 }}
                  />
                  {t('ueberwachung.bar', {
                    druck: rund(stand.vermuteterDruck),
                  })}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  component="div"
                >
                  {/* Woher der Wert fortgeschrieben ist — ein Wert, der auf
                      einer halben Stunde alten Ablesung beruht, ist etwas
                      anderes als einer von vor zwei Minuten. */}
                  {t('ueberwachung.standBasis', {
                    zeit: uhrzeit(stand.letzterPunkt.zeitpunkt),
                    druck: rund(stand.letzterPunkt.druck),
                  })}
                </Typography>
              </Box>
              {/* Nach der Rückzugsmeldung steht hier nicht mehr die Frist,
                  sondern der Rückweg: Die Prognose ist erfüllt, und „in −8 min"
                  wäre eine Mahnung an einen Trupp, der schon unterwegs ist. */}
              <Box>
                <Typography variant="caption" color="text.secondary">
                  {stand.rueckzugSeit
                    ? t('ueberwachung.rueckzugSeit')
                    : t('ueberwachung.rueckzugUm')}
                </Typography>
                <Typography
                  variant="h6"
                  sx={{ fontWeight: 700 }}
                  color={`${FARBE[stufe]}.main`}
                >
                  {uhrzeit(stand.rueckzugSeit ?? stand.rueckzugZeit)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {stand.rueckzugSeit
                    ? t('ueberwachung.seitMinuten', {
                        minuten: rund(
                          (jetzt.getTime() -
                            new Date(stand.rueckzugSeit).getTime()) /
                            60_000,
                        ),
                      })
                    : stand.minutenBisRueckzug >= 0
                      ? t('ueberwachung.inMinuten', {
                          minuten: rund(stand.minutenBisRueckzug),
                        })
                      : t('ueberwachung.ueberfaelligSeit', {
                          minuten: rund(-stand.minutenBisRueckzug),
                        })}
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  {t('ueberwachung.restdruckWarnung', {
                    druck: RESERVEDRUCK_BAR,
                  })}
                </Typography>
                <Typography variant="body1">
                  {uhrzeit(stand.restdruckZeit)}
                </Typography>
              </Box>
            </Stack>

            <Stack
              direction="row"
              spacing={1}
              sx={{ mt: 1, flexWrap: 'wrap', rowGap: 1 }}
            >
              <Chip
                size="small"
                variant="outlined"
                color={FARBE[stufe]}
                label={t(
                  `ueberwachung.grund.${stand.rueckzugsGrund}` as 'ueberwachung.grund.restdruck',
                  { druck: rund(stand.rueckzugsDruck) },
                )}
              />
              <Chip
                size="small"
                variant="outlined"
                label={t(
                  `ueberwachung.verbrauch.${stand.verbrauch.quelle}` as 'ueberwachung.verbrauch.standard',
                  {
                    liter: Math.round(stand.verbrauch.literProMin),
                    bar: Math.round(stand.verbrauch.barProMin * 10) / 10,
                  },
                )}
              />
              <Chip
                size="small"
                variant="outlined"
                label={t('ueberwachung.geraetesatz', {
                  anzahl: stand.satz.flaschenAnzahl,
                  volumen: stand.satz.flaschenVolumen,
                  druck: stand.satz.fuellDruck,
                  dauer: rund(stand.erwarteteDauerMin),
                })}
              />
              {stand.startdruckGeschaetzt && (
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label={t('ueberwachung.startdruckGeschaetzt')}
                />
              )}
              {/* „Keine Ankunftsmeldung" fragt nach der **Meldung**, nicht
                  nach dem Druck: Über Funk kommt die Ankunft auch ohne Zahl,
                  und dann stand hier ein Hinweis auf etwas, das längst
                  erfasst war. Auf dem Rückweg entfällt er ganz — er zielt
                  darauf, eine Ankunft nachzutragen, damit der Rückmarschdruck
                  rechenbar wird, und dafür ist es dann zu spät. */}
              {stand.zielSeit == null && stand.rueckzugSeit == null && (
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label={t('ueberwachung.zielMeldungFehlt')}
                />
              )}
            </Stack>
          </>
        )}

        {wartetAufAuftrag && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {trupp.status === 'zugeteilt' && trupp.uebergabeZeit
              ? t('ueberwachung.zugeteiltSeit', {
                  zeit: uhrzeit(trupp.uebergabeZeit),
                })
              : t('trupp.seit', { zeit: uhrzeit(trupp.bereitSeit) })}
          </Typography>
        )}

        {(trupp.abmarschZeit || abfragen.length > 0) && (
          <>
            <Divider sx={{ my: 1.5 }} />
            <Typography variant="caption" color="text.secondary">
              {t('ueberwachung.druckverlauf')}
              {pendingSync && <PendingSyncIcon />}
            </Typography>
            {/* Eine Zeile je Wert und keine Kette mit Pfeilen: Am
                Einsatzort wird das im Vorbeigehen gelesen, und drei
                Zeitangaben in einer umgebrochenen Zeile sind genau dann nicht
                zu erfassen. Drei Spalten, damit Uhrzeiten und Drücke
                untereinander stehen. */}
            <Box
              sx={{
                mt: 0.5,
                display: 'grid',
                gridTemplateColumns: kannKorrigieren
                  ? 'auto auto 1fr auto'
                  : 'auto auto 1fr',
                alignItems: 'center',
                columnGap: 1.5,
                rowGap: 0.25,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {verlauf.map((zeile) => (
                <Fragment key={zeile.key}>
                  <Typography variant="body2" color="text.secondary">
                    {uhrzeit(zeile.zeitpunkt)}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, textAlign: 'right' }}
                  >
                    {zeile.druck != null
                      ? t('ueberwachung.bar', { druck: zeile.druck })
                      : '–'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {zeile.label}
                  </Typography>
                  {/* Ein vertippter Druck verschiebt die Prognose — er muss
                      sich berichtigen lassen, auch nach der Rückkehr. */}
                  {kannKorrigieren && (
                    <Tooltip title={t('ueberwachung.zeileBearbeiten')}>
                      <IconButton
                        size="small"
                        aria-label={t('ueberwachung.zeileBearbeiten')}
                        onClick={zeile.edit}
                        sx={{ p: 0.25 }}
                      >
                        <EditIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Fragment>
              ))}
            </Box>
            {/* Die Kurve unter den Zeilen: Die Zeilen tragen die genauen
                Werte, die Kurve die Steigung — „wie schnell geht die Luft
                weg?" ist aus Zahlen nicht abzulesen. */}
            {stand && (
              <DruckVerlaufChart trupp={trupp} stand={stand} jetzt={jetzt} />
            )}
          </>
        )}

        {/* Eine Zeile je Träger und nicht eine Kette aus allem: Gefragt ist
            „was trägt Huber?", nicht „was wurde als Drittes gescannt". Bei
            einem Trupp zu drei Personen mit Flasche, Maske und Gerät stehen
            sonst neun Angaben mit angehängten Namen in einem Absatz. */}
        {geraeteGruppen.length > 0 && (
          <Box sx={{ mt: 1 }}>
            {geraeteGruppen.map((gruppe) => (
              <Typography
                key={gruppe.person ?? ''}
                variant="body2"
                color="text.secondary"
                component="div"
              >
                <Box component="span" sx={{ fontWeight: 600 }}>
                  {gruppe.person ?? t('ueberwachung.geraetPersonKeine')}
                </Box>
                {': '}
                {gruppe.geraete.map(truppGeraetLabel).join(' · ')}
              </Typography>
            ))}
          </Box>
        )}

        {trupp.bemerkung && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {trupp.bemerkung}
          </Typography>
        )}
      </CardContent>

      {canWrite && istAktuell && trupp.status !== 'abgemeldet' && (
        <CardActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          {!uebernommen && (
            // Mit Erklärung: „Zeitkontrolle übernehmen" sagt nicht von selbst,
            // dass danach dieses Gerät die Warnungen bekommt.
            <Tooltip title={t('ueberwachung.uebernehmenKurz')} describeChild>
              <Button size="small" variant="contained" onClick={onUebernehmen}>
                {t('ueberwachung.actions.uebernehmen')}
              </Button>
            </Tooltip>
          )}
          {wartetAufAuftrag && (
            <Button
              size="small"
              variant={uebernommen ? 'contained' : 'outlined'}
              startIcon={<PlayArrowIcon />}
              onClick={onEinsatzauftrag}
            >
              {t('ueberwachung.actions.einsatzauftrag')}
            </Button>
          )}
          {imEinsatz && (
            <>
              <Button
                size="small"
                variant="contained"
                startIcon={<AirIcon />}
                onClick={onDruckabfrage}
              >
                {t('ueberwachung.actions.druckabfrage')}
              </Button>
              {/* Die Ereignisse als eigene Knöpfe: Am Funk zählt jeder
                  Handgriff, und „Druckabfrage / Status" verbirgt sie hinter
                  einem Haken. Ankunft und Rückzug nur, solange sie fehlen. */}
              {onEreignis && !ersteZielmeldung && !ersteRueckzugsmeldung && (
                <Button size="small" startIcon={<FlagIcon />} onClick={() => onEreignis('amZiel')}>
                  {t('ueberwachung.actions.amZiel')}
                </Button>
              )}
              {onEreignis &&
                (stand?.pausiertSeit ? (
                  <Button
                    size="small"
                    variant="contained"
                    color="info"
                    startIcon={<PlayArrowIcon />}
                    onClick={() => onEreignis('pauseEnde')}
                  >
                    {t('ueberwachung.actions.fortsetzen')}
                  </Button>
                ) : (
                  <Button
                    size="small"
                    startIcon={<PauseIcon />}
                    onClick={() => onEreignis('pauseStart')}
                  >
                    {t('ueberwachung.actions.pause')}
                  </Button>
                ))}
              {onEreignis && !ersteRueckzugsmeldung && (
                <Button
                  size="small"
                  startIcon={<UTurnLeftIcon />}
                  onClick={() => onEreignis('rueckzug')}
                >
                  {t('ueberwachung.actions.rueckzug')}
                </Button>
              )}
              <Button size="small" startIcon={<StopIcon />} onClick={onRueckkehr}>
                {t('trupp.actions.rueckkehr')}
              </Button>
            </>
          )}
          {trupp.status === 'zurueck' && !uebergeben && (
            <>
              {/* Der Trupp hat gefüllt und geht wieder hinein. Am Sammelplatz
                  führt der Weg über „wieder bereitstellen" — hier steht der
                  Gruppenkommandant selbst davor und schickt ihn direkt. */}
              <Button
                size="small"
                variant="contained"
                onClick={onErneutEinsatz}
              >
                {t('ueberwachung.actions.erneutInDenEinsatz')}
              </Button>
              {/* Ohne Sammelplatz: Die Einheit behält den Trupp, lässt ihn
                  regenerieren und schickt ihn später erneut. */}
              <Button size="small" onClick={onBereitZumAbmarsch}>
                {t('ueberwachung.actions.bereitZumAbmarsch')}
              </Button>
              {/* Oder eben nicht — dann ist der Trupp Sache des
                  Sammelplatzes, und die Zeitkontrolle ist hier zu Ende. */}
              <Button size="small" onClick={onAnSammelplatz}>
                {t('ueberwachung.actions.anSammelplatz')}
              </Button>
            </>
          )}
        </CardActions>
      )}
    </Card>
  );
}
