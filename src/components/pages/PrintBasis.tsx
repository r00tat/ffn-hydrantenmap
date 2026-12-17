'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { Fragment, useMemo, type ReactNode } from 'react';
import { assignedUnitLabel } from '../Einsatzorte/locationDiary';
import type { Firecall, FirecallItem, FirecallLocation } from '../firebase/firestore';
import { buildBasisdaten, formatAddress, type BasisKey } from './sybos/sybosReport';

/** Eine Zeile „Bezeichnung: Wert". */
export function PrintFact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <b>{label}:</b> <span>{value}</span>
    </div>
  );
}

/**
 * Die Kopfdaten unter dem Einsatznamen. Zeiten und Dauer kommen aus derselben
 * Ableitung wie auf der Sybos-Seite.
 *
 * Bei mehreren Einsatzorten bleibt der Ort weg: Ein Unwetter hat Dutzende, und
 * sie stehen alle in ihrer eigenen Tabelle.
 */
export function PrintBasisdaten({
  firecall,
  items,
  locations,
}: {
  firecall: Firecall;
  items: FirecallItem[];
  locations: FirecallLocation[];
}) {
  const t = useTranslations('print');
  const tBasis = useTranslations('sybos.basis');
  const tArt = useTranslations('firecallArt');
  const fields = useMemo(() => {
    const omitted: BasisKey[] = ['name', 'beschreibung'];
    if (locations.length > 1) omitted.push('einsatzort');
    return buildBasisdaten({ firecall, items, locations }).filter((f) => !omitted.includes(f.key));
  }, [firecall, items, locations]);

  return (
    <>
      <Typography variant="body1" component="div">
        {firecall.art && firecall.art !== 'einsatz' && (
          <PrintFact label={t('headerArt')} value={tArt(firecall.art)} />
        )}
        {fields.map((f) => (
          <PrintFact key={f.key} label={tBasis(f.key)} value={f.value} />
        ))}
      </Typography>
      {firecall.description && (
        <Typography variant="body1" sx={{ mt: 1, whiteSpace: 'pre-line' }}>
          {firecall.description}
        </Typography>
      )}
    </>
  );
}

const thStyle = { textAlign: 'left', borderBottom: '2px solid #333', padding: '4px 8px' } as const;
const tdStyle = { padding: '4px 8px', verticalAlign: 'top' } as const;
const rowLine = '1px solid #ccc';

/**
 * Die Einsatzorte. Auftragsnummer, Beschreibung und Information stehen in einer
 * eigenen Zeile über die ganze Breite — als weitere Spalten passten sie nicht
 * auf A4 hoch.
 */
export function PrintEinsatzorte({
  locations,
  units,
}: {
  locations: FirecallLocation[];
  units: FirecallItem[];
}) {
  const t = useTranslations('print');
  if (locations.length === 0) return null;
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {t('sectionEinsatzorte')}
      </Typography>
      <table className="print-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={thStyle}>{t('cols.plainName')}</th>
            <th style={thStyle}>{t('cols.address')}</th>
            <th style={thStyle}>{t('cols.status')}</th>
            <th style={thStyle}>{t('cols.alarmTime')}</th>
            <th style={thStyle}>{t('cols.start')}</th>
            <th style={thStyle}>{t('cols.end')}</th>
            <th style={thStyle}>{t('cols.vehicles')}</th>
          </tr>
        </thead>
        <tbody>
          {locations.map((loc) => {
            const notes = [
              loc.auftragsNummer ? t('locationOrder', { number: loc.auftragsNummer }) : '',
              loc.description?.trim(),
              loc.info?.trim(),
            ]
              .filter(Boolean)
              .join('\n');
            const cell = { ...tdStyle, borderBottom: notes ? 'none' : rowLine };
            return (
              <Fragment key={loc.id}>
                <tr style={{ breakAfter: notes ? 'avoid' : undefined }}>
                  <td style={cell}>{loc.name}</td>
                  <td style={cell}>{formatAddress(loc)}</td>
                  <td style={cell}>{loc.status}</td>
                  <td style={cell}>{loc.alarmTime || ''}</td>
                  <td style={cell}>{loc.startTime || ''}</td>
                  <td style={cell}>{loc.doneTime || ''}</td>
                  <td style={cell}>
                    {Object.entries(loc.vehicles || {})
                      .map(([id, name]) => assignedUnitLabel(id, name, units))
                      .join(', ')}
                  </td>
                </tr>
                {notes && (
                  <tr>
                    <td
                      colSpan={7}
                      style={{
                        ...tdStyle,
                        paddingTop: 0,
                        borderBottom: rowLine,
                        whiteSpace: 'pre-line',
                      }}
                    >
                      {notes}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Box>
  );
}
