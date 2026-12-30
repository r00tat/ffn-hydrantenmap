'use client';

import AddIcon from '@mui/icons-material/Add';
import Box from '@mui/material/Box';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useDiaryEntries } from '../../../hooks/useDiaryEntries';
import { useMapEditorCanEdit } from '../../../hooks/useMapEditor';
import DiaryEntryRow from '../../pages/DiaryEntryRow';
import EinsatzTagebuchWrapper from '../../pages/EinsatzTagebuchWrapper';
import { useDocumentEntryDialog } from '../../pages/useDocumentEntryDialog';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { ActionIcon, WidgetActions, WidgetEmpty, WidgetMore } from '../widgetUi';

const ROWS_M = 4;

/** Latest entries of the operational diary, new ones from the header. */
export default function DiaryWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.diary');
  const tDashboard = useTranslations('firecallDashboard');
  const { canWrite } = useDashboard();
  const canEdit = useMapEditorCanEdit();
  const [openId, setOpenId] = useState<string>();
  const { entries, totalCount, diaryCounter } = useDiaryEntries(ROWS_M);
  const dialog = useDocumentEntryDialog('diary', diaryCounter, { autoFocusField: 'von' });

  // The whole diary brings its own button.
  if (size === 'L') return <EinsatzTagebuchWrapper hideTitle />;
  return (
    <>
      {canWrite && (
        <WidgetActions>
          <ActionIcon label={t('add')} onClick={dialog.open}>
            <AddIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      {entries.length > 0 && (
        <Box sx={{ mx: -1 }}>
          {entries.slice(0, size === 'S' ? 1 : ROWS_M).map((diary) => (
            <DiaryEntryRow
              key={diary.id}
              diary={diary}
              isExpanded={openId === diary.id}
              onClick={() => setOpenId(openId === diary.id ? undefined : diary.id)}
              canEdit={canEdit}
            />
          ))}
        </Box>
      )}
      {entries.length > 0 ? (
        <WidgetMore>{tDashboard('entries', { count: totalCount })}</WidgetMore>
      ) : (
        <WidgetEmpty>{tDashboard('noEntries')}</WidgetEmpty>
      )}
      {dialog.dialog}
    </>
  );
}
