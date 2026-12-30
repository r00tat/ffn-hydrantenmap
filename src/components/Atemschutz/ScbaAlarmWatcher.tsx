'use client';

import NotificationsOffIcon from '@mui/icons-material/NotificationsOff';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import { where } from 'firebase/firestore';
import { useFormatter, useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  type AtemschutzTrupp,
} from '../../common/atemschutz';
import { ueberwachungUrl } from '../../common/atemschutzPush';
import { vorgabeGeraetesatz } from '../../common/atemschutzUeberwachung';
import useAtemschutzGeraete, {
  useAtemschutzSearchGroupIds,
} from '../../hooks/useAtemschutzGeraete';
import useFirebaseCollection from '../../hooks/useFirebaseCollection';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall, { useFirecallId } from '../../hooks/useFirecall';
import useTicker from '../../hooks/useTicker';
import { FIRECALL_COLLECTION_ID } from '../firebase/firestore';
import { closeAlarmTone, playAlarmTone, unlockAlarmTone } from './alarmTone';
import { istEinheitName, leseEinheit, truppsToWatch } from './einheiten';
import {
  acknowledge,
  dueScbaAlarms,
  isAckStorageEvent,
  readAcknowledged,
} from './scbaAlarm';
import { buildUeberwachungPush } from './ueberwachungPushModel';

const REPEAT_MS = 60_000;
const REPEAT_CRITICAL_MS = 30_000;
/** More rows would cover the page on a phone. */
const MAX_ROWS = 3;

const ONLY_DEPLOYED = [where('status', '==', 'imEinsatz')];

function DeployedTeamsAlarm({
  firecallId,
  teams,
  now,
}: {
  firecallId: string;
  teams: AtemschutzTrupp[];
  now: Date;
}) {
  const t = useTranslations('atemschutz.ueberwachung');
  const format = useFormatter();
  const firecall = useFirecall();
  // The same assumed cylinders as on the monitoring page, otherwise the two
  // would name different retreat times.
  const { flaschen } = useAtemschutzGeraete(
    useAtemschutzSearchGroupIds(firecall?.group),
  );
  const vorgabe = useMemo(() => vorgabeGeraetesatz(flaschen), [flaschen]);
  const [acknowledged, setAcknowledged] = useState(readAcknowledged);
  const [silent, setSilent] = useState(false);

  const alarms = useMemo(
    () => dueScbaAlarms(teams, now, vorgabe).filter((a) => !(a.alarmId in acknowledged)),
    [acknowledged, now, teams, vorgabe],
  );
  const critical = alarms.some((a) => a.critical);
  const alarmKey = alarms.map((a) => a.alarmId).join('|');

  useEffect(() => {
    const unlock = () => {
      unlockAlarmTone();
      setSilent(false);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // Acknowledged in another tab of this device.
    const onStorage = (event: StorageEvent) => {
      if (isAckStorageEvent(event)) setAcknowledged(readAcknowledged());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('storage', onStorage);
      closeAlarmTone();
    };
  }, []);

  const sound = useEffectEvent(() => {
    setSilent(!playAlarmTone(critical));
    navigator.vibrate?.(critical ? [600, 200, 600, 200, 600] : [400, 200, 400]);
  });
  const sounded = useRef(new Set<string>());

  useEffect(() => {
    if (!alarmKey) return;
    const ids = alarmKey.split('|');
    // Acknowledging one of two alarms must not sound the other one again.
    if (ids.some((id) => !sounded.current.has(id))) sound();
    ids.forEach((id) => sounded.current.add(id));
    const timer = setInterval(
      () => sound(),
      critical ? REPEAT_CRITICAL_MS : REPEAT_MS,
    );
    return () => clearInterval(timer);
  }, [alarmKey, critical]);

  if (alarms.length === 0) return null;

  const clock = (iso: string) =>
    format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' });
  return (
    <Alert severity={critical ? 'error' : 'warning'} variant="filled" role="alert">
      <AlertTitle>{t('alarm.title')}</AlertTitle>
      {alarms.slice(0, MAX_ROWS).map((alarm) => {
        const text = buildUeberwachungPush({
          firecallId,
          firecallName: firecall?.name,
          trupp: alarm.trupp,
          stand: alarm.stand,
          warnung: alarm.warnung,
          t,
          uhrzeit: clock,
        });
        return (
          <Box
            key={alarm.alarmId}
            sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}
          >
            <Link
              component={NextLink}
              href={ueberwachungUrl(firecallId)}
              color="inherit"
              sx={{ flex: 1 }}
            >
              {text.zeile}
            </Link>
            <Button
              color="inherit"
              size="small"
              variant="outlined"
              startIcon={<NotificationsOffIcon />}
              aria-label={t('alarm.acknowledgeTeam', { warning: text.title })}
              onClick={() =>
                setAcknowledged((current) =>
                  acknowledge(current, alarm.alarmId, Date.now()),
                )
              }
            >
              {t('alarm.acknowledge')}
            </Button>
          </Box>
        );
      })}
      {alarms.length > MAX_ROWS && (
        <div>{t('alarm.more', { count: alarms.length - MAX_ROWS })}</div>
      )}
      {silent && <div>{t('alarm.silent')}</div>}
    </Alert>
  );
}

function ResponsibleAlarm({
  firecallId,
  teams,
}: {
  firecallId: string;
  teams: AtemschutzTrupp[];
}) {
  const { uid } = useFirebaseLogin();
  // The clock also picks up a unit chosen on the monitoring page meanwhile.
  const now = useTicker();
  const ownUnit = leseEinheit();
  // Without an own unit only the teams this account has worked on: a tone on
  // every page is not for everyone who merely looks at the firecall.
  const watched = useMemo(
    () =>
      istEinheitName(ownUnit)
        ? truppsToWatch(teams, ownUnit, uid)
        : teams.filter((team) => !!uid && team.ueberwachungUids?.includes(uid)),
    [ownUnit, teams, uid],
  );
  if (watched.length === 0) return null;
  return <DeployedTeamsAlarm firecallId={firecallId} teams={watched} now={now} />;
}

/**
 * Warns about the teams this device or account is responsible for on every
 * page, with a tone that repeats until someone acknowledges it. Without a
 * deployed team there is one query without results and nothing else.
 */
export default function ScbaAlarmWatcher() {
  const firecallId = useFirecallId();
  const known = !!firecallId && firecallId !== 'unknown';
  const teams = useFirebaseCollection<AtemschutzTrupp>({
    collectionName: known ? FIRECALL_COLLECTION_ID : '',
    pathSegments: known ? [firecallId, ATEMSCHUTZ_TRUPP_COLLECTION_ID] : [],
    queryConstraints: ONLY_DEPLOYED,
  });
  if (!known || teams.length === 0) return null;
  // The key drops acknowledgement and tone state with the firecall.
  return <ResponsibleAlarm key={firecallId} firecallId={firecallId} teams={teams} />;
}
