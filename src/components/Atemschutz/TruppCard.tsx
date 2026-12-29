'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import {
  isWithUnit,
  truppLabel,
  type AtemschutzTrupp,
} from '../../common/atemschutz';
import { pauseIntervals, sortierteAbfragen } from '../../common/atemschutzUeberwachung';

export interface TruppCardProps {
  trupp: AtemschutzTrupp;
  canWrite: boolean;
  /**
   * Ob dies die jüngste Bereitstellung dieses Trupps ist.
   *
   * Nur dort darf der Zustand geändert werden. Eine ältere Zeile im Protokoll
   * bot sonst weiterhin „Abmelden" an, obwohl der Trupp längst abgemeldet ist
   * — und ein Klick darauf öffnete eine zweite Wahrheit über denselben Trupp.
   */
  istAktuell: boolean;
  /** Hands the team to a unit. */
  onZuteilen: () => void;
  /** The unit gives the team back without a deployment. */
  onHandover: () => void;
  onRueckkehr: () => void;
  onWiederBereit: () => void;
  onAbmelden: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

const STATUS_FARBE: Record<
  AtemschutzTrupp['status'],
  'success' | 'warning' | 'info' | 'default'
> = {
  bereit: 'success',
  // Dieselbe Farbe wie „im Einsatz": Aus Sicht des Sammelplatzes ist der Trupp
  // weg — ob er schon anliegt, weiß hier niemand.
  zugeteilt: 'warning',
  imEinsatz: 'warning',
  zurueck: 'info',
  abgemeldet: 'default',
};

export default function TruppCard({
  trupp,
  canWrite,
  istAktuell,
  onZuteilen,
  onHandover,
  onRueckkehr,
  onWiederBereit,
  onAbmelden,
  onEdit,
  onDelete,
}: TruppCardProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const format = useFormatter();

  const waiting = trupp.status === 'bereit' || trupp.status === 'zugeteilt';
  const withUnit = isWithUnit(trupp);
  const paused =
    trupp.status === 'imEinsatz' && pauseIntervals(sortierteAbfragen(trupp)).some((p) => !p.ende);

  const uhrzeit = (iso?: string) =>
    iso
      ? format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' })
      : '';

  return (
    <Card variant="outlined">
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
            color={STATUS_FARBE[trupp.status]}
            label={t(paused ? 'ueberwachung.actions.pause' : `ueberwachung.status.${trupp.status}`)}
          />
          {trupp.laufendeNummer > 1 && (
            <Chip
              size="small"
              variant="outlined"
              label={t('trupp.laufendeNummer', { n: trupp.laufendeNummer })}
            />
          )}
          {trupp.ueberwachungBis && (
            // Die Gegenseite der Übergabe: Der Gruppenkommandant hat die
            // Zeitkontrolle beendet, der Trupp ist wieder Sache des
            // Sammelplatzes — Regeneration, Flaschen, neu ausrüsten. Eine
            // Übergabe, die nur der Übergebende sieht, ist keine.
            <Chip
              size="small"
              variant="outlined"
              color="info"
              label={t('trupp.vonUeberwachung', {
                zeit: uhrzeit(trupp.ueberwachungBis),
              })}
            />
          )}
          <Box sx={{ flexGrow: 1 }} />
          {canWrite && (
            <>
              <IconButton size="small" aria-label={tCommon('edit')} onClick={onEdit}>
                <EditIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                color="warning"
                aria-label={t('trupp.delete')}
                onClick={onDelete}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </>
          )}
        </Stack>

        {trupp.mitglieder.length > 0 && (
          <Typography variant="body2">{trupp.mitglieder.join(' · ')}</Typography>
        )}

        <Typography variant="body2" color="text.secondary" component="div">
          {trupp.status === 'bereit' &&
            [trupp.entsendetAn, t('trupp.seit', { zeit: uhrzeit(trupp.bereitSeit) })]
              .filter(Boolean)
              .join(' · ')}
          {trupp.status === 'zugeteilt' && (
            <>
              {t('trupp.zugeteiltAn')}: {trupp.entsendetAn} ·{' '}
              {t('trupp.uebergabeZeit')} {uhrzeit(trupp.uebergabeZeit)}
              {trupp.druckUebergabe != null && ` · ${trupp.druckUebergabe} bar`}
            </>
          )}
          {trupp.status === 'imEinsatz' && (
            <>
              {t('trupp.entsendetAn')}: {trupp.entsendetAn} ·{' '}
              {t('trupp.abmarschZeit')} {uhrzeit(trupp.abmarschZeit)}
              {trupp.druckAbmarsch != null && ` · ${trupp.druckAbmarsch} bar`}
            </>
          )}
          {(trupp.status === 'zurueck' || trupp.status === 'abgemeldet') && (
            <>
              {trupp.abmarschZeit && (
                <>
                  {uhrzeit(trupp.abmarschZeit)}
                  {trupp.druckAbmarsch != null && ` (${trupp.druckAbmarsch} bar)`}
                  {' → '}
                </>
              )}
              {trupp.rueckkehrZeit && (
                <>
                  {uhrzeit(trupp.rueckkehrZeit)}
                  {trupp.druckRueckkehr != null &&
                    ` (${trupp.druckRueckkehr} bar)`}
                </>
              )}
              {trupp.entsendetAn && ` · ${trupp.entsendetAn}`}
            </>
          )}
        </Typography>

        {trupp.bemerkung && (
          <Typography variant="body2" color="text.secondary">
            {trupp.bemerkung}
          </Typography>
        )}
      </CardContent>

      {canWrite && istAktuell && trupp.status !== 'abgemeldet' && (
        <CardActions>
          {waiting && !withUnit && (
            <Button size="small" variant="contained" onClick={onZuteilen}>
              {t('trupp.actions.zuteilen')}
            </Button>
          )}
          {waiting && withUnit && (
            <Button size="small" variant="contained" onClick={onHandover}>
              {t('ueberwachung.actions.anSammelplatz')}
            </Button>
          )}
          {/* No way to send a team in: that is up to the unit. Its end can be
              recorded here in case the unit has not done so. */}
          {trupp.status === 'imEinsatz' && (
            <Button size="small" onClick={onRueckkehr}>
              {t('ueberwachung.actions.einsatzBeenden')}
            </Button>
          )}
          {trupp.status === 'zurueck' && (
            <Button size="small" variant="contained" onClick={onWiederBereit}>
              {t('ueberwachung.actions.bereitZumAbmarsch')}
            </Button>
          )}
          {trupp.status !== 'imEinsatz' && (
            <Button size="small" onClick={onAbmelden}>
              {t('ueberwachung.actions.dismiss')}
            </Button>
          )}
        </CardActions>
      )}
    </Card>
  );
}
