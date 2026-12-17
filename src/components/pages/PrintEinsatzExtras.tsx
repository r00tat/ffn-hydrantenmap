'use client';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useNow, useTimeZone, useTranslations } from 'next-intl';
import { useContext, useMemo } from 'react';
import { geraetKennung } from '../../common/atemschutz';
import { countConfirmations, type BlaulichtSmsAlarm } from '../../common/blaulichtsms';
import useAtemschutzFuellungen from '../../hooks/useAtemschutzFuellungen';
import useAtemschutzGeraete from '../../hooks/useAtemschutzGeraete';
import useFahrtenbuchEntries from '../../hooks/useFahrtenbuchEntries';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall, { FirecallContext } from '../../hooks/useFirecall';
import {
  buildFuellprotokollExport,
  type FuellprotokollTranslate,
} from '../Atemschutz/fuellprotokollExportModel';
import { PrintFact } from './PrintBasis';
import { AusgabeTable, GeraeteTable, TruppProtokollView } from './sybos/SybosAtemschutz';
import { buildFahrtenRows } from './sybos/sybosExtras';
import { formatSybosTime, sortCrew } from './sybos/sybosReport';
import {
  CrewTable,
  EinsatzGeraeteTable,
  FahrtenTable,
  TitledTable,
  TruppTable,
} from './sybos/SybosTables';
import {
  useAtemschutzReport,
  useEinsatzGeraetRows,
  useFirecallAlarms,
} from './sybos/useEinsatzReport';

/**
 * Abschnitte der Druckseite, die aus der Sybos-Seite kommen: Sie lesen aus
 * eigenen Sammlungen (Fahrtenbuch, Atemschutz, Geräte, BlaulichtSMS) und verwenden
 * dieselben Tabellen, damit Ausdruck und Sybos-Übertrag übereinstimmen.
 */

const preLine = { whiteSpace: 'pre-line' } as const;

function TextBlock({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {title}
      </Typography>
      <Typography variant="body1" sx={preLine}>
        {text}
      </Typography>
    </Box>
  );
}

/**
 * Die zugeordneten Alarmierungen: Text, wer wann welche Gruppen alarmiert hat und
 * wie viele zugesagt haben. Ohne Namen — wer dabei war, steht in der Mannschaft.
 */
function AlarmBlock({ alarms }: { alarms: BlaulichtSmsAlarm[] }) {
  const t = useTranslations('print.alarm');
  const tSybos = useTranslations('sybos');
  if (alarms.length === 0) return null;
  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {tSybos('alarmtext')}
      </Typography>
      <Stack spacing={1}>
        {alarms.map((alarm) => {
          const groups = (alarm.alarmGroups ?? [])
            .map((g) => g.groupName)
            .filter(Boolean)
            .join(', ');
          const { total, functions } = countConfirmations(alarm);
          const byFunction = functions.map((f) => `${f.shortForm} ${f.count}`).join(', ');
          return (
            <Box key={alarm.alarmId}>
              <Typography variant="body1" sx={preLine}>
                {alarm.alarmText?.trim()}
              </Typography>
              <Typography variant="body2" component="div">
                <PrintFact label={t('time')} value={formatSybosTime(alarm.alarmDate)} />
                {alarm.authorName && <PrintFact label={t('author')} value={alarm.authorName} />}
                {groups && <PrintFact label={t('groups')} value={groups} />}
                <PrintFact
                  label={t('confirmed')}
                  value={byFunction ? `${total} (${byFunction})` : total}
                />
              </Typography>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}

/** Alarmierung und der Einsatzablauf, wie er für Sybos geschrieben wurde. */
export function PrintEinsatzablauf() {
  const t = useTranslations('print');
  const tSybos = useTranslations('sybos');
  const firecall = useFirecall();
  const alarms = useFirecallAlarms(firecall);
  const ablauf = firecall.sybosEinsatzablauf || '';
  const taetigkeit = firecall.sybosTaetigkeit || '';

  if (alarms.length === 0 && !ablauf && !taetigkeit) return null;
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {t('sectionAblauf')}
      </Typography>
      <Stack spacing={2}>
        <AlarmBlock alarms={alarms} />
        <TextBlock title={tSybos('einsatzablauf')} text={ablauf} />
        <TextBlock title={tSybos('taetigkeit')} text={taetigkeit} />
      </Stack>
    </Box>
  );
}

/** Namentliche Mannschaft und die Fahrten aus dem Fahrtenbuch. */
export function PrintMannschaft() {
  const t = useTranslations('print');
  const tSybos = useTranslations('sybos');
  const firecall = useFirecall();
  const { crewAssignments } = useContext(FirecallContext);
  const crew = useMemo(() => sortCrew(crewAssignments), [crewAssignments]);
  const fahrtenbuch = useFahrtenbuchEntries(firecall.group, { firecallId: firecall.id });
  const fahrten = useMemo(() => buildFahrtenRows(fahrtenbuch), [fahrtenbuch]);

  if (crew.length === 0 && fahrten.length === 0) return null;
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {t('sectionMannschaft')}
      </Typography>
      <Stack spacing={2}>
        <CrewTable title={tSybos('mannschaft')} crew={crew} />
        <FahrtenTable title={tSybos('fahrten')} rows={fahrten} />
      </Stack>
    </Box>
  );
}

/** Geräte und Verbrauchsmaterial, eine Zeile je Artikel wie auf der Sybos-Seite. */
export function PrintGeraete() {
  const t = useTranslations('print');
  const tSybos = useTranslations('sybos');
  const firecall = useFirecall();
  const rows = useEinsatzGeraetRows(firecall);

  if (rows.length === 0) return null;
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {t('sectionGeraete')}
      </Typography>
      <EinsatzGeraeteTable title={tSybos('geraete')} rows={rows} print />
    </Box>
  );
}

/** Atemschutz: Sammelplatz, Trupps, Geräte, Ausgabe und das Protokoll je Trupp. */
export function PrintAtemschutz() {
  const t = useTranslations('print');
  const tSybos = useTranslations('sybos');
  const firecall = useFirecall();
  const { vorgabe, truppRows, truppsById, protokolle, geraeteRows, ausgabeRows } =
    useAtemschutzReport(firecall);
  const fuellpersonal = firecall.asspFuellpersonal ?? [];

  if (
    truppRows.length === 0 &&
    ausgabeRows.length === 0 &&
    !firecall.asspLeiter &&
    fuellpersonal.length === 0
  ) {
    return null;
  }
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {t('sectionAtemschutz')}
      </Typography>
      <Stack spacing={2}>
        {(firecall.asspLeiter || fuellpersonal.length > 0) && (
          <Typography variant="body1" component="div">
            {firecall.asspLeiter && (
              <div>
                <b>{tSybos('asspLeiter')}:</b> {firecall.asspLeiter}
              </div>
            )}
            {fuellpersonal.length > 0 && (
              <div>
                <b>{tSybos('asspFuellpersonal')}:</b> {fuellpersonal.join(', ')}
              </div>
            )}
          </Typography>
        )}
        <TruppTable title={tSybos('trupps')} rows={truppRows} />
        <GeraeteTable title={tSybos('truppGeraete')} rows={geraeteRows} />
        <AusgabeTable title={tSybos('ausgaben')} rows={ausgabeRows} />
        {protokolle.length > 0 && <Typography variant="h6">{tSybos('truppProtokolle')}</Typography>}
        {protokolle.map((pr) => {
          const trupp = truppsById.get(pr.id);
          return trupp ? (
            <TruppProtokollView key={pr.id} protokoll={pr} trupp={trupp} vorgabe={vorgabe} />
          ) : null;
        })}
      </Stack>
    </Box>
  );
}

/**
 * Die Flaschenfüllungen dieses Einsatzes. Zeilen und Spalten kommen aus
 * demselben Modell wie der PDF-Export des Füllprotokolls; nur „Anlass" fällt
 * weg, dort stünde in jeder Zeile dieser Einsatz.
 *
 * Das Füllprotokoll liegt unter der Gruppe und ist deren Mitgliedern
 * vorbehalten — für einen Einsatz-Gast wird gar nicht erst abgefragt.
 */
export function PrintFuellprotokoll() {
  const tA = useTranslations('atemschutz');
  const firecall = useFirecall();
  const { groups } = useFirebaseLogin();
  const timeZone = useTimeZone() ?? 'Europe/Vienna';
  const now = useNow();

  const hasFirecall = !!firecall.id && firecall.id !== 'unknown';
  const groupId =
    hasFirecall && firecall.group && groups?.includes(firecall.group) ? firecall.group : undefined;
  const { fuellungen } = useAtemschutzFuellungen(groupId, { firecallId: firecall.id });
  const { geraete } = useAtemschutzGeraete(useMemo(() => (groupId ? [groupId] : []), [groupId]));
  const kennungById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of geraete) {
      const kennung = geraetKennung(g);
      if (g.id && kennung) map.set(g.id, kennung);
    }
    return map;
  }, [geraete]);

  if (fuellungen.length === 0) return null;

  // `tA` ist über den Katalog typisiert, das Modell arbeitet mit freien Schlüsseln.
  const translate: FuellprotokollTranslate = (key, values) =>
    tA(key as Parameters<typeof tA>[0], values as never);
  // Zeitraum, Gruppe und Erstelldatum sind Pflichtfelder für Titel und Fußzeile
  // des Exports, die hier nicht gedruckt werden.
  const generatedAt = now.toISOString();
  const day = generatedAt.slice(0, 10);
  const model = buildFuellprotokollExport(
    { fuellungen, kennungById, from: day, to: day, timeZone, groupName: '', generatedAt },
    translate,
  );
  const visible = model.columns.map((c, i) => ({ ...c, i })).filter((c) => c.key !== 'anlass');

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {tA('fuellprotokoll.title')}
      </Typography>
      <TitledTable
        title=""
        head={visible.map((c) => c.label)}
        rows={model.rows.map((row) =>
          visible.map(({ i }) => (
            <span key={i} style={preLine}>
              {row.cells[i]}
            </span>
          )),
        )}
      />
      <Typography variant="body2" sx={{ mt: 1 }}>
        {model.summary}
      </Typography>
    </Box>
  );
}
