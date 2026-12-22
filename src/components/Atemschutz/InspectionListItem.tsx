'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PrintIcon from '@mui/icons-material/Print';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  allInspectionImages,
  formatDay,
  formatValue,
  type Inspection,
} from '../../common/atemschutzInspection';
import ImagePicker from '../Fahrtenbuch/ImagePicker';
import OnlineOnly from '../site/OnlineOnly';
import useInspectionImageUrls from './useInspectionImageUrls';

export interface InspectionListItemProps {
  groupId: string;
  inspection: Inspection;
  canInspect: boolean;
  busy?: boolean;
  onPdf: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function InspectionListItem({
  groupId,
  inspection,
  canInspect,
  busy,
  onPdf,
  onEdit,
  onDelete,
}: InspectionListItemProps) {
  const t = useTranslations('atemschutz');
  const [expanded, setExpanded] = useState(false);
  // Signed only once the entry is opened — a list of a year would sign hundreds.
  const { urls, loading, loadError } = useInspectionImageUrls(
    groupId,
    expanded && allInspectionImages(inspection).length > 0 ? inspection.id : undefined,
  );
  const defects = inspection.devices.filter((d) => !d.passed).length;
  const photos = (paths?: string[]) =>
    paths &&
    paths.length > 0 && (
      <ImagePicker readOnly images={paths} urls={urls} loading={loading} loadError={loadError} />
    );

  return (
    <Accordion
      expanded={expanded}
      onChange={(_, next) => setExpanded(next)}
      slotProps={{ transition: { unmountOnExit: true } }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ alignItems: 'center', flexWrap: 'wrap', width: '100%' }}
        >
          <Box sx={{ flexGrow: 1 }}>
            <Typography>{`${formatDay(inspection.date)} · ${inspection.typeName}`}</Typography>
            <Typography variant="body2" color="text.secondary">
              {`${inspection.inspectorName} · ${t('pruefung.deviceCount', { count: inspection.devices.length })}`}
            </Typography>
          </Box>
          <Chip
            size="small"
            color={inspection.passed ? 'success' : 'error'}
            label={
              inspection.passed
                ? t('pruefung.result.ok')
                : t('pruefung.defectCount', { count: defects })
            }
          />
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <OnlineOnly>
              <Button size="small" startIcon={<PrintIcon />} disabled={busy} onClick={onPdf}>
                {t('pruefung.pdf')}
              </Button>
            </OnlineOnly>
            {canInspect && (
              <>
                <OnlineOnly>
                  <Button size="small" startIcon={<EditIcon />} disabled={busy} onClick={onEdit}>
                    {t('pruefung.edit')}
                  </Button>
                </OnlineOnly>
                <OnlineOnly>
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteIcon />}
                    disabled={busy}
                    onClick={onDelete}
                  >
                    {t('pruefung.delete')}
                  </Button>
                </OnlineOnly>
              </>
            )}
          </Stack>
          {inspection.remark && <Typography variant="body2">{inspection.remark}</Typography>}
          {photos(inspection.images)}
          {inspection.devices.map((device) => (
            <Box key={device.geraetId}>
              <Typography variant="subtitle2">
                {`${device.label} (${t(`typ.${device.typ}`)})`}
              </Typography>
              {device.points.map((point) => (
                <Typography
                  key={point.id}
                  variant="body2"
                  color={point.result === 'defect' ? 'error' : 'text.secondary'}
                >
                  {[
                    `${point.label}: ${t(`pruefung.result.${point.result}`)}`,
                    point.value != null ? `(${formatValue(point.value, point.unit)})` : '',
                  ].join(' ')}
                </Typography>
              ))}
              {device.remark && <Typography variant="body2">{device.remark}</Typography>}
              {photos(device.images)}
            </Box>
          ))}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
