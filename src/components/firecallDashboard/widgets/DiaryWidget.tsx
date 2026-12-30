'use client';

import AddIcon from '@mui/icons-material/Add';
import { useTranslations } from 'next-intl';
import { useDiaryEntries } from '../../../hooks/useDiaryEntries';
import EinsatzTagebuchWrapper from '../../pages/EinsatzTagebuchWrapper';
import { useDocumentEntryDialog } from '../../pages/useDocumentEntryDialog';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import DocumentEntries from '../DocumentEntries';
import { ActionIcon, WidgetActions } from '../widgetUi';

/** Latest entries of the operational diary, new ones from the header. */
export default function DiaryWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.diary');
  const { canWrite } = useDashboard();
  const { entries, totalCount, diaryCounter } = useDiaryEntries(4);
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
      <DocumentEntries size={size} entries={entries} total={totalCount} />
      {dialog.dialog}
    </>
  );
}
