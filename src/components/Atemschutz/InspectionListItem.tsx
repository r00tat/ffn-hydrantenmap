'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  formatDay,
  inspectorsOf,
  isOpen,
  isRated,
  type Inspection,
} from '../../common/atemschutzInspection';

export interface InspectionListItemProps {
  groupId: string;
  inspection: Inspection;
}

/** One inspection in the list; everything else happens on its own page. */
export default function InspectionListItem({ groupId, inspection }: InspectionListItemProps) {
  const t = useTranslations('atemschutz');
  const open = isOpen(inspection);
  const total = inspection.devices.length;
  const rated = inspection.devices.filter(isRated).length;
  const defects = inspection.devices.filter((d) =>
    d.points.some((p) => p.result === 'defect'),
  ).length;

  return (
    <Card variant="outlined" sx={{ mb: 1 }}>
      <CardActionArea
        component={Link}
        href={`/atemschutz/pruefungen/${encodeURIComponent(groupId)}/${inspection.id}`}
        sx={{ p: 2 }}
      >
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Box sx={{ flexGrow: 1 }}>
            <Typography>{`${formatDay(inspection.date)} · ${inspection.typeName}`}</Typography>
            <Typography variant="body2" color="text.secondary">
              {[
                inspectorsOf(inspection).join(', '),
                open
                  ? t('pruefung.progress', { rated, total })
                  : t('pruefung.deviceCount', { count: total }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          </Box>
          {defects > 0 && (
            <Chip size="small" color="error" label={t('pruefung.defectCount', { count: defects })} />
          )}
          {open ? (
            <Chip size="small" color="info" label={t('pruefung.statusOpen')} />
          ) : (
            defects === 0 && (
              <Chip size="small" color="success" label={t('pruefung.result.ok')} />
            )
          )}
        </Stack>
        {open && total > 0 && (
          <LinearProgress variant="determinate" value={(rated / total) * 100} sx={{ mt: 1 }} />
        )}
      </CardActionArea>
    </Card>
  );
}
