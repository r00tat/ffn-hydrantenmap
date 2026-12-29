'use client';

import type { Diary } from '../firebase/firestore';
import { useDiaries } from './EinsatzTagebuch';
import { DocumentEntryDialog } from './useDocumentEntryDialog';

/** The usual dialog for a new diary entry, filled with measured values. */
export default function MeasurementDiaryDialog({
  entry,
  firecallId,
  onClose,
}: {
  entry: Diary;
  firecallId: string;
  onClose: () => void;
}) {
  const { diaryCounter, loading } = useDiaries();
  // The dialog takes over the number when it opens, so wait for the real one.
  if (loading) return null;
  return (
    <DocumentEntryDialog
      kind="diary"
      nummer={diaryCounter}
      prefill={entry}
      firecallId={firecallId}
      onClose={onClose}
      autoFocusField="name"
    />
  );
}
