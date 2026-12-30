'use client';

import AddIcon from '@mui/icons-material/Add';
import { useTranslations } from 'next-intl';
import Geschaeftsbuch, { useGeschaeftsbuchEintraege } from '../../pages/Geschaeftsbuch';
import { useDocumentEntryDialog } from '../../pages/useDocumentEntryDialog';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import DocumentEntries from '../DocumentEntries';
import { ActionIcon, WidgetActions } from '../widgetUi';

/** Latest entries of the business log, new ones from the header. */
export default function BusinessLogWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.businessLog');
  const { canWrite } = useDashboard();
  const { eintraege, diaryCounter } = useGeschaeftsbuchEintraege();
  const dialog = useDocumentEntryDialog('gb', diaryCounter);

  if (size === 'L') return <Geschaeftsbuch />;
  return (
    <>
      {canWrite && (
        <WidgetActions>
          <ActionIcon label={t('add')} onClick={dialog.open}>
            <AddIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      <DocumentEntries size={size} entries={eintraege} total={eintraege.length} />
      {dialog.dialog}
    </>
  );
}
