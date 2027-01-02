'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { Fragment, useState } from 'react';
import {
  crewFunktionChipSx,
  findCrewFunktion,
  type CrewFunktionDef,
} from '../../../common/crewFunktionen';
import {
  dispatchContext,
  selectDispatchOrder,
  sortByDispatchOrder,
  type DispatchOrder,
} from '../../../common/crewProposal/dispatchOrder';
import type { Position, ServiceArea } from '../../../common/crewProposal/serviceArea';
import {
  DEFAULT_QUALIFICATION_RANK,
  toRankRows,
  withDispatchOrder,
  withRequirementFunktionen,
  type EinteilungRules,
  type QualificationRank,
} from '../../../common/crewProposal/einteilungRules';
import { skippedText } from '../../pages/skippedVehicleText';
import type { ProposalAssignment } from '../../../common/crewProposal/proposeCrew';
import type {
  AlarmSample,
  CatalogQualification,
} from '../../../common/crewProposal/qualificationCatalog';
import { simulateProposal } from '../../../common/crewProposal/simulateProposal';
import type { FahrtenbuchPerson } from '../../../common/fahrtenbuch';
import DispatchOrderBar, { NO_DISPATCH_ORDER } from '../../pages/DispatchOrderBar';
import { QualificationChip } from './RankListEditor';

interface PreviewProps {
  rules: EinteilungRules;
  funktionen: readonly CrewFunktionDef[];
  catalog: readonly CatalogQualification[];
  alarms: readonly AlarmSample[];
  personal: readonly FahrtenbuchPerson[];
  /** Fahrzeuge, die Personen aufnehmen — zur Wahl im Testlauf. */
  vehicleNames: readonly string[];
  /** Feuerwehrhaus und Einsatzgebiet — für „überörtlich" wie am Tablet. */
  station?: Position;
  serviceArea?: ServiceArea;
}

function FunktionChip({
  funktion,
  funktionen,
}: {
  funktion: string;
  funktionen: readonly CrewFunktionDef[];
}) {
  const def = findCrewFunktion(funktionen, funktion);
  return (
    <Chip
      size="small"
      label={def.shortForm}
      title={def.name}
      sx={{ borderRadius: 1, ...crewFunktionChipSx(def) }}
    />
  );
}

/** Rangliste als Kette: „KDT → KDTSTV = ZKDT". */
function RankChain({
  list,
  catalog,
}: {
  list: readonly QualificationRank[];
  catalog: readonly CatalogQualification[];
}) {
  const rows = toRankRows(list);
  if (!rows.length) {
    return (
      <Typography variant="caption" color="error">
        –
      </Typography>
    );
  }
  return (
    <Stack direction="row" useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 0.5 }}>
      {rows.map((row, i) => (
        <Fragment key={`${row.shortForm}-${i}`}>
          {i > 0 && (
            <Typography variant="caption" color="text.secondary" aria-hidden>
              {row.tied ? '=' : '→'}
            </Typography>
          )}
          <QualificationChip shortForm={row.shortForm} catalog={catalog} />
        </Fragment>
      ))}
    </Stack>
  );
}

/** Ein Schritt der Ablaufkette: Nummer im Kreis, Linie zum nächsten. */
function FlowStep({
  marker,
  last,
  children,
}: {
  marker: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Box sx={{ display: 'flex', gap: 1.5 }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Box
          sx={{
            width: 26,
            height: 26,
            borderRadius: '50%',
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {marker}
        </Box>
        {!last && <Box sx={{ flex: 1, width: 2, bgcolor: 'divider', my: 0.5 }} />}
      </Box>
      <Stack spacing={0.5} sx={{ pb: last ? 0 : 2, minWidth: 0, flex: 1 }}>
        {children}
      </Stack>
    </Box>
  );
}

/**
 * Der Entscheidungsweg der Regeln als Kette: Stufe für Stufe, jede strikt vor
 * der nächsten, am Ende die Sitzplätze. Zeigt auch, was ins Leere läuft —
 * eine Stufe ohne Fahrzeug, eine Rangliste ohne Kürzel.
 */
/** Die Ausrückeordnungen über dem Ablauf, je Regel wann sie gilt und die Reihenfolge. */
function DispatchOrderSummary({ orders }: { orders: readonly DispatchOrder[] }) {
  const t = useTranslations('einteilungRules');
  if (!orders.length) {
    return (
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5 }}>
        {t('flowVehicleOrderNone')}
      </Typography>
    );
  }
  return (
    <Box sx={{ mb: 1.5 }}>
      <Typography variant="caption" color="text.secondary" component="p">
        {t('flowDispatchOrders')}
      </Typography>
      {orders.map((order, index) => {
        const when = [
          order.levels.length ? order.levels.join(', ') : t('flowDispatchAnyLevel'),
          ...(order.ueberoertlich === undefined
            ? []
            : [t(order.ueberoertlich ? 'dispatchScopeYes' : 'dispatchScopeNo')]),
        ].join(' · ');
        return (
          <Typography key={order.id} variant="caption" component="p" sx={{ pl: 1 }}>
            {t('flowDispatchOrder', {
              name: order.name || t('dispatchUnnamed', { n: index + 1 }),
              when,
              list: order.vehicles.length ? order.vehicles.join(' › ') : '–',
            })}
          </Typography>
        );
      })}
    </Box>
  );
}

export function RulesFlow({
  rules,
  funktionen: groupFunktionen,
  catalog,
}: Pick<PreviewProps, 'rules' | 'funktionen' | 'catalog'>) {
  const t = useTranslations('einteilungRules');
  // Anforderungen (Technik) zeigen ihren Namen statt der ID.
  const funktionen = withRequirementFunktionen(groupFunktionen, rules);
  const funktionName = (id: string) => findCrewFunktion(funktionen, id).shortForm;
  const seatVehicles = rules.vehicles.filter((v) => v.seats !== undefined);

  if (!rules.stages.length) {
    return <Typography color="text.secondary">{t('flowEmpty')}</Typography>;
  }

  return (
    <Box>
      <DispatchOrderSummary orders={rules.dispatchOrders ?? []} />
      {rules.stages.map((stage, index) => {
        // Je Position die Rangliste, die dort wirklich gilt: die eigene am
        // Fahrzeug, sonst die der Stufe. Leer heißt: bleibt immer offen.
        const onVehicles = rules.vehicles.flatMap((v) =>
          v.positions
            .filter((p) => p.funktion === stage.funktion)
            .map((p) => ({
              name: v.vehicleName,
              count: p.count ?? 1,
              own: !!p.qualifications?.length,
              list: p.qualifications?.length ? p.qualifications : stage.qualifications,
            })),
        );
        return (
          <FlowStep key={`${stage.funktion}-${index}`} marker={String(index + 1)}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <FunktionChip funktion={stage.funktion} funktionen={funktionen} />
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {findCrewFunktion(funktionen, stage.funktion).name}
              </Typography>
            </Stack>
            {stage.qualifications.length ? (
              <RankChain list={stage.qualifications} catalog={catalog} />
            ) : (
              <Typography variant="caption" color="text.secondary">
                {t('flowStageNoList')}
              </Typography>
            )}
            {stage.oncePerFirecall && (
              <Typography variant="caption" color="text.secondary">
                {t('flowOnce')}
                {stage.vehiclePreference?.length
                  ? ` · ${t('flowPreference', { list: stage.vehiclePreference.join(' › ') })}`
                  : ''}
              </Typography>
            )}
            {!!stage.replaces?.length && (
              <Typography variant="caption" color="text.secondary">
                {t('flowReplaces', {
                  funktion: stage.replaces.map(funktionName).join(t('flowReplacesOr')),
                })}
              </Typography>
            )}
            {!stage.oncePerFirecall &&
              (onVehicles.length ? (
                <Box
                  component="ul"
                  sx={{ m: 0, pl: 1, listStyle: 'none', display: 'grid', gap: 0.5 }}
                >
                  {onVehicles.map((v, i) => (
                    <Stack
                      key={`${v.name}-${i}`}
                      component="li"
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 500 }}>
                        {v.count > 1 ? `${v.name} (${v.count}×)` : v.name}
                      </Typography>
                      {v.list.length ? (
                        <>
                          <RankChain list={v.list} catalog={catalog} />
                          {!v.own && (
                            <Typography variant="caption" color="text.secondary">
                              {t('flowStageList')}
                            </Typography>
                          )}
                        </>
                      ) : (
                        <Typography variant="caption" color="error">
                          {t('flowPositionNoList')}
                        </Typography>
                      )}
                    </Stack>
                  ))}
                </Box>
              ) : (
                <Typography variant="caption" color="warning.main">
                  {t('flowNoVehicles')}
                </Typography>
              ))}
          </FlowStep>
        );
      })}
      <FlowStep marker="+" last>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {t('flowSeats')}
        </Typography>
        {seatVehicles.length ? (
          seatVehicles.map((v) => (
            <Stack
              key={v.vehicleName}
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', flexWrap: 'wrap' }}
            >
              <Typography variant="caption">
                {t('flowSeatCount', { name: v.vehicleName, seats: v.seats ?? 0 })}
              </Typography>
              {v.seatQualifications?.length ? (
                <RankChain list={v.seatQualifications} catalog={catalog} />
              ) : (
                <Typography variant="caption" color="text.secondary">
                  {t('flowSeatsAny')}
                </Typography>
              )}
            </Stack>
          ))
        ) : (
          <Typography variant="caption" color="text.secondary">
            {t('flowSeatsNone')}
          </Typography>
        )}
        {seatVehicles.length > 0 && (
          <Typography variant="caption" color="text.secondary" component="div">
            {t('flowSeatsOrder')}
          </Typography>
        )}
      </FlowStep>
    </Box>
  );
}

/**
 * Testlauf: die aktuellen, auch ungespeicherten Regeln an einem vergangenen
 * Alarm. Rechnet nur im Browser, schreibt nichts.
 */
export function RulesTestRun({
  rules,
  funktionen: groupFunktionen,
  catalog,
  alarms,
  personal,
  vehicleNames: catalogueNames,
  station,
  serviceArea,
}: PreviewProps) {
  const t = useTranslations('einteilungRules');
  const tDispatch = useTranslations('crewDispatch');
  const funktionen = withRequirementFunktionen(groupFunktionen, rules);
  const format = useFormatter();
  const [alarmId, setAlarmId] = useState<string>();
  const [chosen, setChosen] = useState<readonly string[]>();
  const [ueberoertlichOverride, setUeberoertlich] = useState<boolean>();
  const [orderOverride, setOrderOverride] = useState<string>();

  // Zur Wahl nur, wo jemand zugesagt hat bzw. eingeteilt war; Einsätze nur
  // mit Fahrzeugen dienen der Historie eines Alarms (unten).
  const choices = alarms.filter((a) => a.participants.length > 0);
  const sample = choices.find((a) => a.alarmId === alarmId) ?? choices[0];
  // Ausrückeordnung wie am Tablet: aus Alarmtext und Koordinaten, umschaltbar.
  const orders = rules.dispatchOrders ?? [];
  const detected = dispatchContext(sample?.alarmText ?? sample?.title ?? '', {
    position: sample?.position,
    station,
    area: serviceArea,
  });
  const ueberoertlich = ueberoertlichOverride ?? detected.ueberoertlich;
  const order =
    orderOverride === undefined
      ? selectDispatchOrder(orders, { level: detected.level, ueberoertlich })
      : orders.find((o) => o.id === orderOverride);
  // In der Reihenfolge der Ausrückeordnung, wie am Tablet.
  const vehicleNames = sortByDispatchOrder(catalogueNames, (name) => name, order);
  // Historie: die Fahrzeuge des Einsatzes — bei einem Alarm die des Einsatzes,
  // der aus ihm entstand.
  const history =
    sample?.vehicleNames ??
    alarms.find((a) => a.source === 'firecall' && a.alarmIds?.includes(sample?.alarmId ?? ''))
      ?.vehicleNames;
  // Gewählt sind nur die Fahrzeuge, die du antippst, sonst die aus der
  // Historie (soweit sie Personen aufnehmen). Ist keines gewählt, rückt wie
  // am Tablet beim „Vorschlag“ die Ausrückeordnung aus — gerechnet, aber
  // nicht als gewählt angezeigt. Ohne Ausrückeordnung bleiben die Fahrzeuge
  // mit Regeln.
  // Ohne manuelles `useMemo`: Das übernimmt der React Compiler.
  const selected = vehicleNames.filter((name) => (chosen ?? history ?? []).includes(name));
  const autoVehicles = !selected.length && !!order;
  const active = selected.length
    ? selected
    : order
      ? vehicleNames.filter((name) => order.vehicles.includes(name))
      : vehicleNames.filter((name) => rules.vehicles.some((v) => v.vehicleName === name));

  const result =
    sample && active.length
      ? simulateProposal({
          sample,
          vehicleNames: active,
          personal,
          rules: withDispatchOrder(rules, order),
        })
      : undefined;

  if (!choices.length) {
    return <Typography color="text.secondary">{t('testNoAlarms')}</Typography>;
  }

  const toggle = (name: string) =>
    setChosen(
      selected.includes(name)
        ? selected.filter((n) => n !== name)
        : vehicleNames.filter((n) => n === name || selected.includes(n)),
    );

  const reasonText = (a: ProposalAssignment) => {
    const r = a.reason ?? {};
    if (r.stageIndex === undefined) {
      return r.shortForm ? t('reasonSeatQualified', { shortForm: r.shortForm }) : t('reasonSeat');
    }
    const parts = [
      t('reasonStage', {
        stage: r.stageIndex + 1,
        shortForm: r.shortForm ?? '',
        rank: r.qualificationRank ?? DEFAULT_QUALIFICATION_RANK,
      }),
    ];
    parts.push(
      r.personRank !== undefined
        ? t('reasonPersonRank', { rank: r.personRank })
        : t('reasonNoPersonRank'),
    );
    if (r.candidates !== undefined) parts.push(t('reasonCandidates', { count: r.candidates }));
    return parts.join(' · ');
  };

  const groups = [
    { key: 'testGroupAlarms' as const, items: choices.filter((a) => a.source !== 'firecall') },
    { key: 'testGroupFirecalls' as const, items: choices.filter((a) => a.source === 'firecall') },
  ];

  return (
    <Stack spacing={2}>
      <TextField
        select
        size="small"
        label={t('testAlarm')}
        value={sample?.alarmId ?? ''}
        onChange={(event) => {
          setAlarmId(event.target.value);
          // Ein anderer Einsatz bringt seine eigenen Fahrzeuge und seine
          // eigene Ausrückeordnung mit.
          setChosen(undefined);
          setUeberoertlich(undefined);
          setOrderOverride(undefined);
        }}
      >
        {groups.flatMap((group) =>
          group.items.length
            ? [
                <ListSubheader key={`h-${group.key}`}>{t(group.key)}</ListSubheader>,
                ...group.items.map((a) => (
                  <MenuItem key={a.alarmId} value={a.alarmId}>
                    {t(a.source === 'firecall' ? 'testFirecallOption' : 'testAlarmOption', {
                      date: a.alarmDate
                        ? format.dateTime(new Date(a.alarmDate), {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '–',
                      title: a.title || '–',
                      count: a.participants.length,
                    })}
                  </MenuItem>
                )),
              ]
            : [],
        )}
      </TextField>

      {orders.length > 0 && (
        <DispatchOrderBar
          orders={orders}
          level={detected.level}
          selectedId={order?.id ?? NO_DISPATCH_ORDER}
          onSelect={(id) => {
            setOrderOverride(id);
            setChosen(undefined);
          }}
          ueberoertlich={ueberoertlich}
          basis={ueberoertlichOverride === undefined ? detected.basis : 'manual'}
          onUeberoertlich={(value) => {
            setUeberoertlich(value);
            setOrderOverride(undefined);
            setChosen(undefined);
          }}
        />
      )}

      <Box>
        <Typography variant="caption" color="text.secondary">
          {t('testVehicles')}
        </Typography>
        {autoVehicles && order && (
          <Typography variant="caption" color="text.secondary" component="p">
            {t('testAutoVehicles', {
              name: order.name || t('dispatchUnnamed', { n: orders.indexOf(order) + 1 }),
            })}
          </Typography>
        )}
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
          {vehicleNames.map((name) => (
            <Chip
              key={name}
              label={name}
              size="small"
              color={selected.includes(name) ? 'primary' : 'default'}
              variant={selected.includes(name) ? 'filled' : 'outlined'}
              onClick={() => toggle(name)}
              aria-pressed={selected.includes(name)}
            />
          ))}
        </Stack>
      </Box>

      {!result ? (
        <Typography color="text.secondary">{t('testNoVehicles')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {active.map((vehicleName) => {
            const positions = result.positions.assignments.filter(
              (a) => a.vehicleName === vehicleName,
            );
            const seats = result.seats.assignments.filter((a) => a.vehicleName === vehicleName);
            const open = result.open.filter((o) => o.vehicleName === vehicleName);
            const replaced = result.positions.replaced.filter((r) => r.vehicleName === vehicleName);
            const seatCount = rules.vehicles.find((v) => v.vehicleName === vehicleName)?.seats;
            return (
              <Paper key={vehicleName} variant="outlined" sx={{ p: 1.5 }}>
                <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                  {seatCount !== undefined
                    ? t('testVehicleSeats', {
                        name: vehicleName,
                        count: positions.length + seats.length,
                        seats: seatCount,
                      })
                    : vehicleName}
                </Typography>
                <Stack spacing={0.5}>
                  {[...positions, ...seats].map((a) => (
                    <Stack
                      key={a.personId}
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: 'baseline' }}
                    >
                      <FunktionChip funktion={a.funktion} funktionen={funktionen} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2">{result.names[a.personId]}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {reasonText(a)}
                        </Typography>
                      </Box>
                    </Stack>
                  ))}
                  {open.map((o, i) => (
                    <Stack
                      key={`open-${i}`}
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: 'center' }}
                    >
                      <FunktionChip funktion={o.funktion} funktionen={funktionen} />
                      <Typography variant="body2" color="error">
                        {o.kind === 'seat' ? t('testOpenSeat') : t('testOpenPosition')}
                      </Typography>
                    </Stack>
                  ))}
                  {replaced.map((r, i) => (
                    <Typography key={`rep-${i}`} variant="caption" color="text.secondary">
                      {t('testReplaced', {
                        funktion: findCrewFunktion(funktionen, r.funktion).shortForm,
                        by: findCrewFunktion(funktionen, r.by).shortForm,
                      })}
                    </Typography>
                  ))}
                  {!positions.length && !seats.length && !open.length && (
                    <Typography variant="caption" color="text.secondary">
                      {t('testVehicleEmpty')}
                    </Typography>
                  )}
                </Stack>
              </Paper>
            );
          })}

          {result.skipped.length > 0 && (
            <Typography variant="body2" color="text.secondary">
              {tDispatch('notStaffed', {
                list: result.skipped.map((v) => skippedText(v, tDispatch)).join(', '),
              })}
            </Typography>
          )}
          {result.unassigned.length > 0 && (
            <Box>
              <Typography variant="subtitle2">
                {t('testUnassigned', { count: result.unassigned.length })}
              </Typography>
              <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                {result.unassigned.map((p) => (
                  <Chip
                    key={p.id}
                    size="small"
                    variant="outlined"
                    label={p.shortForms.length ? `${p.name} (${p.shortForms.join(', ')})` : p.name}
                  />
                ))}
              </Stack>
            </Box>
          )}
          {result.reserve.length > 0 && (
            <Typography variant="caption" color="text.secondary">
              {t('testReserve', { count: result.reserve.length, names: result.reserve.join(', ') })}
            </Typography>
          )}
        </Stack>
      )}
    </Stack>
  );
}

/** Seitenleiste der Einteilungsregeln: Ablauf und Testlauf. */
export default function EinteilungPreview(props: PreviewProps) {
  const t = useTranslations('einteilungRules');
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        position: { lg: 'sticky' },
        top: { lg: 80 },
        maxHeight: { lg: 'calc(100vh - 100px)' },
        overflow: { lg: 'auto' },
      }}
    >
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6">{t('flowTitle')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('flowIntro')}
          </Typography>
        </Box>
        <RulesFlow rules={props.rules} funktionen={props.funktionen} catalog={props.catalog} />
        <Divider />
        <Box>
          <Typography variant="h6">{t('testTitle')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('testIntro')}
          </Typography>
        </Box>
        <RulesTestRun {...props} />
      </Stack>
    </Paper>
  );
}
