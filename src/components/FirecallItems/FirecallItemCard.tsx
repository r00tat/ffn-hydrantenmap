'use client';
import { useDraggable } from '@dnd-kit/core';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RestoreIcon from '@mui/icons-material/Restore';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Grid, { GridBaseProps } from '@mui/material/Grid';
import IconButton, { IconButtonProps } from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { SxProps, Theme, styled } from '@mui/material/styles';
import { ReactNode, Ref, useCallback, useMemo, useState } from 'react';
import copyAndSaveFirecallItems from '../../hooks/copyLayer';
import {
  useAtsCountForVehicle,
  useCrewCountForVehicle,
  useFirecallId,
} from '../../hooks/useFirecall';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import useFirecallItemRestore from '../../hooks/useFirecallItemRestore';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { useSnackbar } from '../providers/SnackbarProvider';
import { FirecallItem } from '../firebase/firestore';
import LayerExportMenu from '../firebase/LayerExportMenu';
import FirecallItemUpdateDialog from './FirecallItemUpdateDialog';
import { getItemInstance } from './elements';
import { FirecallVehicle } from './elements/FirecallVehicle';
import useMapEditor, { useMapEditorCanEdit } from '../../hooks/useMapEditor';

interface ExpandMoreProps extends IconButtonProps {
  expand: boolean;
}

const ExpandMore = styled((props: ExpandMoreProps) => {
  const { expand, ...other } = props;
  return <IconButton {...other} />;
})(({ theme, expand }) => ({
  transform: !expand ? 'rotate(0deg)' : 'rotate(180deg)',
  marginLeft: 'auto',
  transition: theme.transitions.create('transform', {
    duration: theme.transitions.duration.shortest,
  }),
}));

export interface FirecallItemCardOptions extends GridBaseProps {
  item: FirecallItem;
  close?: () => void;
  subItems?: FirecallItem[];
  allowTypeChange?: boolean;
  children?: ReactNode;
  draggable?: boolean;
  subItemsDraggable?: boolean;
  compact?: boolean;
  subItemsCompact?: boolean;
  cardRef?: Ref<HTMLDivElement>;
  cardSx?: SxProps<Theme>;
}

export default function FirecallItemCard({
  item: itemData,
  close,
  subItems,
  allowTypeChange,
  children,
  draggable = false,
  subItemsDraggable = false,
  compact = false,
  subItemsCompact = false,
  cardRef,
  cardSx,
  ...breakpoints
}: FirecallItemCardOptions) {
  const [displayUpdateDialog, setDisplayUpdateDialog] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const updateItem = useFirecallItemUpdate('record');
  const firecallId = useFirecallId();
  const [expanded, setExpanded] = useState(false);
  const canEdit = useMapEditorCanEdit();
  const { canWrite, historyModeActive, historyId } = useMapEditor();
  const restoreItem = useFirecallItemRestore();
  const showSnackbar = useSnackbar();
  const [isRestoreConfirmOpen, setIsRestoreConfirmOpen] = useState(false);
  // Zurückholen geht aus einem Verlauf-Snapshot oder bei einem gelöschten
  // Element (Ansicht „Gelöschte Elemente" für Admins).
  // Not from the replay: it is rebuilt from the log and not exact enough.
  const replaying = historyModeActive && !historyId;
  const canRestore =
    canWrite &&
    !replaying &&
    !!itemData.id &&
    (historyModeActive || itemData.deleted === true);
  const vehicleId = itemData.type === 'vehicle' ? itemData.id : undefined;
  const crewCount = useCrewCountForVehicle(vehicleId);
  const atsCount = useAtsCountForVehicle(vehicleId);

  const item = useMemo(() => {
    const inst = getItemInstance(itemData);
    if (itemData.type === 'vehicle' && 'crewCount' in inst) {
      (inst as FirecallVehicle).crewCount = crewCount;
      (inst as FirecallVehicle).atsCount = atsCount;
    }
    return inst;
  }, [itemData, crewCount, atsCount]);
  const iconUrl = useMemo(() => {
    if (!compact) return undefined;
    try {
      return item.icon()?.options?.iconUrl;
    } catch {
      return undefined;
    }
  }, [item, compact]);
  const deleteFn = useCallback(
    async (result: boolean) => {
      setIsConfirmOpen(false);
      if (result) {
        // Die Elemente einer Ebene löscht `useFirecallItemUpdate` mit.
        updateItem({ ...item.filteredData(), deleted: true });
      }
    },
    [updateItem, item]
  );

  const restoreFn = useCallback(
    async (result: boolean) => {
      setIsRestoreConfirmOpen(false);
      if (!result) return;
      try {
        await restoreItem(itemData, {
          // Zurück kommt immer der gewählte Stand: Snapshot oder aktuell.
          historyId: historyModeActive ? historyId : undefined,
        });
        showSnackbar(`${item.name || item.markerName()} wiederhergestellt`, 'success');
      } catch (err) {
        console.error('Failed to restore firecall item:', err);
        showSnackbar('Element konnte nicht wiederhergestellt werden.', 'error');
      }
    },
    [restoreItem, itemData, historyModeActive, historyId, showSnackbar, item]
  );

  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: '' + item.id,
    disabled: !draggable,
  });

  const mergedRef = useCallback((node: HTMLDivElement | null) => {
    setDragRef(node);
    if (typeof cardRef === 'function') {
      cardRef(node);
    }
  }, [setDragRef, cardRef]);

  const mergedSx = useMemo(() => {
    const base: Record<string, unknown> = compact ? { cursor: 'pointer' } : {};
    if (isDragging) {
      base.opacity = 0.4;
    }
    return cardSx ? { ...base, ...cardSx as object } : (Object.keys(base).length > 0 ? base : undefined);
  }, [compact, cardSx, isDragging]);

  return (
    <Grid size={{ xs: 12, md: 6, lg: 4 }} {...breakpoints}>
      <Card
        ref={mergedRef}
        {...listeners}
        {...attributes}
        sx={mergedSx}
        onClick={compact ? (
          subItems && subItems.length > 0
            ? () => setExpanded((prev) => !prev)
            : canEdit ? (e: React.MouseEvent) => { e.stopPropagation(); setDisplayUpdateDialog(true); } : undefined
        ) : undefined}
      >
        <CardContent sx={compact ? { py: 1, '&:last-child': { pb: 1 } } : undefined}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            {compact && iconUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={iconUrl}
                alt=""
                style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }}
              />
            )}
            <Tooltip title={compact ? item.title() : ''} enterDelay={300}>
              <Typography
                variant={compact ? 'body1' : 'h5'}
                component="div"
                sx={compact ? {
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                } : { flex: 1 }}
              >
                {compact ? item.name : item.title()} {item.deleted && <b>gelöscht</b>}
              </Typography>
            </Tooltip>
            {compact && !iconUrl && (
              <Chip
                label={item.markerName()}
                size="small"
                variant="outlined"
                sx={{ flexShrink: 0 }}
              />
            )}
            {compact && subItems && subItems.length > 0 && item.type === 'layer' && (
              <LayerExportMenu
                layerName={item.name}
                items={subItems}
              />
            )}
            {compact && subItems && subItems.length > 0 && canEdit && (
              <IconButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  setDisplayUpdateDialog(true);
                }}
                aria-label="edit"
              >
                <EditIcon fontSize="small" />
              </IconButton>
            )}
            {compact && canRestore && (
              <Tooltip title="Wiederherstellen">
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsRestoreConfirmOpen(true);
                  }}
                  aria-label="wiederherstellen"
                >
                  <RestoreIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {close && (
              <IconButton
                onClick={close}
                sx={{ right: 4, marginLeft: 'auto' }}
              >
                <CloseIcon color="warning" />
              </IconButton>
            )}
          </Box>
          {!compact && (
            <>
              <Typography sx={{ mb: 1.5 }} color="text.secondary">
                {item.info()}
              </Typography>
              <Typography variant="body2" component="div">
                {item.body()}
              </Typography>
            </>
          )}

          {children}
        </CardContent>
        {item.editable !== false && canEdit && !compact && (
          <CardActions>
            <Button
              size="small"
              startIcon={<EditIcon />}
              onClick={() => setDisplayUpdateDialog(true)}
            >
              Bearbeiten
            </Button>
            <Button
              size="small"
              startIcon={<ContentCopyIcon />}
              onClick={() => copyAndSaveFirecallItems(firecallId, item)}
            >
              Kopieren
            </Button>
            <Button
              size="small"
              startIcon={<DeleteIcon />}
              onClick={() => setIsConfirmOpen(true)}
              color="error"
            >
              Löschen
            </Button>
            {subItems && subItems.length > 0 && (
              <ExpandMore
                expand={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                aria-label="show more"
              >
                <ExpandMoreIcon />
              </ExpandMore>
            )}
          </CardActions>
        )}
        {canRestore && !compact && (
          <CardActions>
            <Button
              size="small"
              startIcon={<RestoreIcon />}
              onClick={() => setIsRestoreConfirmOpen(true)}
            >
              Wiederherstellen
            </Button>
          </CardActions>
        )}
        <Collapse in={expanded} timeout={1000} unmountOnExit>
          <CardContent>
            <Grid container spacing={2}>
              {subItems &&
                subItems.map((si) => (
                  <FirecallItemCard
                    item={si}
                    key={si.id}
                    size={subItemsCompact ? { xs: 12, sm: 6, md: 4, lg: 3, xl: 2 } : { xs: 12, md: 12, lg: 6, xl: 4 }}
                    draggable={subItemsDraggable}
                    compact={subItemsCompact}
                  />
                ))}
            </Grid>
          </CardContent>
        </Collapse>
      </Card>
      <div onClick={(e) => e.stopPropagation()} role="presentation">
        {displayUpdateDialog && (
          <FirecallItemUpdateDialog
            item={item.original || item}
            allowTypeChange={allowTypeChange}
            callback={() => {
              setDisplayUpdateDialog(false);
            }}
          />
        )}
        {isConfirmOpen && (
          <ConfirmDialog
            title={`${item.title()} löschen`}
            text={`${item.markerName()} ${item.name} wirklich löschen?`}
            onConfirm={deleteFn}
          />
        )}
        {isRestoreConfirmOpen && (
          <ConfirmDialog
            title={`${item.title()} wiederherstellen`}
            text={
              historyModeActive
                ? `${item.markerName()} ${item.name} auf den Stand aus dem Verlauf zurücksetzen? Der aktuelle Stand des Elements wird überschrieben.`
                : `${item.markerName()} ${item.name} wiederherstellen?`
            }
            onConfirm={restoreFn}
          />
        )}
      </div>
    </Grid>
  );
}
