'use client';

import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useContext, useMemo, useState } from 'react';
import { SimpleMap } from '../../common/types';
import { formatTimestamp } from '../../common/time-format';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useMapEditorCanEdit } from '../../hooks/useMapEditor';
import {
  FirecallContext,
  useAtsCountForVehicle,
  useFirecallId,
  useCrewCountForVehicle,
} from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useVehicles from '../../hooks/useVehicles';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import { CrewAssignment, FirecallItem } from '../firebase/firestore';
import { downloadRowsAsCsv } from '../firebase/download';
import { DownloadButton } from '../inputs/DownloadButton';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import { getItemInstance } from '../FirecallItems/elements';
import { FirecallVehicle } from '../FirecallItems/elements/FirecallVehicle';
import EinsatzmittelQuickAdd from './EinsatzmittelQuickAdd';
import StrengthTable from './StrengthTable';
import EinsatzmittelOverview from './EinsatzmittelOverview';
import useAssignToLocation from '../Einsatzorte/useAssignToLocation';
import { calculateStrength } from './fahrzeuge-utils';
import {
  availableSortModes,
  type EinsatzmittelSortMode,
  sortEinsatzmittel,
} from './einsatzmittel-sort';

function downloadEinsatzmittel(
  items: FirecallItem[],
  crewAssignments: CrewAssignment[],
  t: ReturnType<typeof useTranslations<'einsatzmittel'>>,
) {
  const { rows } = calculateStrength(items, crewAssignments);
  downloadRowsAsCsv(
    [
      [
        t('cols.name'),
        t('cols.fw'),
        // Eigen oder fremd steht neben der Feuerwehr: Die Spalte beantwortet
        // dieselbe Frage — wer ist das —, und die Tabelle trennt danach.
        t('cols.force'),
        t('cols.type'),
        t('cols.strength'),
        t('cols.ats'),
        t('cols.description'),
        t('cols.alarmierung'),
        t('cols.eintreffen'),
        t('cols.abruecken'),
      ],
      ...rows.map((r) => {
        const item = items.find((i) => i.name === r.name);
        return [
          r.name,
          r.fw,
          r.fremd ? t('forceForeign') : t('forceOwn'),
          r.typ,
          r.mann,
          r.ats,
          item?.beschreibung || '',
          r.alarmierung ? formatTimestamp(r.alarmierung) : '',
          r.eintreffen ? formatTimestamp(r.eintreffen) : '',
          r.abruecken ? formatTimestamp(r.abruecken) : '',
        ];
      }),
    ],
    t('csvFilename'),
  );
}

function CompactItemCard({
  item,
  onEdit,
}: {
  item: FirecallItem;
  onEdit: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const canEdit = useMapEditorCanEdit();
  const vehicleId = item.type === 'vehicle' ? item.id : undefined;
  const crewCount = useCrewCountForVehicle(vehicleId);
  const atsCount = useAtsCountForVehicle(vehicleId);
  const instance = useMemo(() => {
    const inst = getItemInstance(item);
    if (item.type === 'vehicle' && 'crewCount' in inst) {
      (inst as FirecallVehicle).crewCount = crewCount;
      (inst as FirecallVehicle).atsCount = atsCount;
    }
    return inst;
  }, [item, crewCount, atsCount]);
  const iconUrl = useMemo(() => {
    try {
      return instance.icon()?.options?.iconUrl;
    } catch {
      return undefined;
    }
  }, [instance]);

  return (
    <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3, xl: 2 }}>
      <Card>
        <CardContent sx={{ py: 1, '&:last-child': { pb: 1 } }}>
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, cursor: 'pointer' }}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {iconUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={iconUrl}
                alt=""
                style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }}
              />
            )}
            <Typography
              variant="body1"
              component="div"
              sx={{
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {instance.title()}
            </Typography>
            {!iconUrl && (
              <Chip
                label={instance.markerName()}
                size="small"
                variant="outlined"
                sx={{ flexShrink: 0 }}
              />
            )}
            <IconButton
              size="small"
              sx={{
                transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s',
              }}
            >
              <ExpandMoreIcon fontSize="small" />
            </IconButton>
          </Box>
          <Collapse in={expanded}>
            <Box sx={{ mt: 1 }}>
              {canEdit && (
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit();
                  }}
                  aria-label="edit"
                  sx={{ float: 'right', ml: 0.5 }}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              )}
              <Typography color="text.secondary" variant="body2">
                {instance.info()}
              </Typography>
              <Typography variant="body2" component="div">
                {instance.body()}
              </Typography>
            </Box>
          </Collapse>
        </CardContent>
      </Card>
    </Grid>
  );
}

function LayerGroup({
  layerName,
  items,
  allItems,
  defaultExpanded,
}: {
  layerName: string;
  items: FirecallItem[];
  /** Alle Einsatzmittel — die Einheit eines Fahrzeugs kann woanders liegen. */
  allItems: FirecallItem[];
  defaultExpanded: boolean;
}) {
  const t = useTranslations('einsatzmittel');
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [editItem, setEditItem] = useState<FirecallItem | null>(null);
  // Je Ebene eigens wählbar: Auf einer Ebene mit Nachbarwehren hilft die
  // Feuerwehr, auf einer mit KHD-Zügen die Einheit.
  const [sortMode, setSortMode] = useState<EinsatzmittelSortMode>('time');
  const sortModes = useMemo(() => availableSortModes(items), [items]);
  // The chosen order can go away with the last item that has a brigade or unit.
  const activeMode = sortModes.includes(sortMode) ? sortMode : 'time';
  const sortedItems = useMemo(
    () => sortEinsatzmittel(items, activeMode, allItems),
    [items, activeMode, allItems],
  );

  return (
    <Box sx={{ mb: 2 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          cursor: 'pointer',
          py: 0.5,
          '&:hover': { bgcolor: 'action.hover' },
          borderRadius: 1,
        }}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <IconButton
          size="small"
          sx={{
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s',
            mr: 1,
          }}
        >
          <ExpandMoreIcon />
        </IconButton>
        <Typography variant="h6" component="h3" sx={{ flex: 1 }}>
          {layerName}{' '}
          <Chip label={items.length} size="small" />
        </Typography>
        {sortModes.length > 0 && (
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 1, mr: 1, cursor: 'default' }}
            onClick={(e) => e.stopPropagation()}
          >
            <Typography variant="body2" color="text.secondary">
              {t('layerSort.label')}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={activeMode}
              onChange={(_e, value) => value && setSortMode(value)}
              aria-label={t('layerSort.label')}
            >
              {sortModes.map((mode) => (
                <ToggleButton key={mode} value={mode} sx={{ py: 0.25 }}>
                  {t(`layerSort.${mode}`)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        )}
      </Box>
      <Collapse in={expanded} timeout={300}>
        <Grid container spacing={1} sx={{ mt: 0.5 }}>
          {sortedItems.map((item) => (
            <CompactItemCard
              key={item.id}
              item={item}
              onEdit={() => setEditItem(item)}
            />
          ))}
        </Grid>
      </Collapse>
      {editItem && (
        <FirecallItemUpdateDialog
          item={editItem}
          callback={() => setEditItem(null)}
        />
      )}
    </Box>
  );
}

export default function Fahrzeuge() {
  const t = useTranslations('einsatzmittel');
  const { isAuthorized } = useFirebaseLogin();
  const { crewAssignments } = useContext(FirecallContext);
  const { displayItems } = useVehicles();
  const layers = useFirecallLayers();
  const canWrite = useFirecallWriteAccess();
  // Ohne gewählten Einsatz landete ein neues Element unter `call/unknown`.
  const firecallId = useFirecallId();
  const canAdd = canWrite && firecallId !== 'unknown';
  const { locations, updateLocation } = useFirecallLocations();
  // Wie in der Tabelle: dieselbe Zuordnung samt Tagebuch, Karte und Fahrzeugen
  // einer Einheit — nur mit Schreibrecht.
  const assign = useAssignToLocation(locations, updateLocation, displayItems);
  // Ohne Wahl: mit Einsatzorten die Gliederung nach Einsatzort, sonst die
  // Tabelle — eine Ansicht nach Einsatzort ohne Einsatzorte wäre eine Liste.
  const [chosenView, setChosenView] = useState<'table' | 'locations'>();
  const view = chosenView ?? (locations.length > 0 ? 'locations' : 'table');

  const groupedByLayer = useMemo(() => {
    const groups: SimpleMap<FirecallItem[]> = {};

    for (const key of Object.keys(layers)) {
      groups[key] = [];
    }
    groups['default'] = [];

    for (const item of displayItems) {
      if (item.type === 'layer' || item.type === 'diary') continue;
      const layerId = item.layer;
      if (layerId && groups[layerId]) {
        groups[layerId].push(item);
      } else {
        groups['default'].push(item);
      }
    }

    return groups;
  }, [displayItems, layers]);

  const totalItems = useMemo(
    () => Object.values(groupedByLayer).reduce((sum, items) => sum + items.length, 0),
    [groupedByLayer]
  );

  if (!isAuthorized) {
    return <></>;
  }

  return (
    <Box sx={{ p: 2, m: 2 }}>
      <Typography variant="h4" gutterBottom>
        {t('title')}{' '}
        <DownloadButton
          tooltip={t('downloadCsvTooltip')}
          onClick={() =>
            downloadEinsatzmittel(displayItems, crewAssignments, t)
          }
        />
      </Typography>

      {canAdd && <EinsatzmittelQuickAdd items={displayItems} />}

      <ToggleButtonGroup
        exclusive
        size="small"
        value={view}
        onChange={(_e, value) => value && setChosenView(value)}
        aria-label={t('view.label')}
        sx={{ mb: 2 }}
      >
        <ToggleButton value="locations">{t('view.locations')}</ToggleButton>
        <ToggleButton value="table">{t('view.table')}</ToggleButton>
      </ToggleButtonGroup>

      {view === 'locations' ? (
        <EinsatzmittelOverview
          items={displayItems}
          locations={locations}
          onAssign={canAdd ? assign : undefined}
        />
      ) : (
        <StrengthTable items={displayItems} editable={canAdd} filterable />
      )}

      {totalItems > 0 && (
        <Box sx={{ mt: 4, mb: 1 }}>
          <Typography variant="h5" component="h2">
            {t('allItems.title', { count: totalItems })}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('allItems.hint')}
          </Typography>
        </Box>
      )}

      {Object.entries(layers).map(([layerId, layer]) => {
        const items = groupedByLayer[layerId] || [];
        if (items.length === 0) return null;
        return (
          <LayerGroup
            key={layerId}
            layerName={layer.name}
            items={items}
            allItems={displayItems}
            defaultExpanded={true}
          />
        );
      })}

      {groupedByLayer['default'] && groupedByLayer['default'].length > 0 && (
        <LayerGroup
          layerName={t('unassigned')}
          items={groupedByLayer['default']}
          allItems={displayItems}
          defaultExpanded={true}
        />
      )}
    </Box>
  );
}
