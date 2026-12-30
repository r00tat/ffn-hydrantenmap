// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test-utils/intlRender';
import type { Diary } from '../../firebase/firestore';
import { type DashboardContextValue, DashboardProvider, WidgetSlotProvider } from '../dashboardContext';

const expand = vi.fn();
const update = vi.fn(async () => undefined);
let canEdit = true;
let entries: Diary[] = [];
vi.mock('../../../hooks/useFirecallItemUpdate', () => ({ default: () => update }));
vi.mock('../../../hooks/useMapEditor', () => ({ useMapEditorCanEdit: () => canEdit }));
vi.mock('../../../hooks/useDiaryEntries', () => ({
  useDiaryEntries: () => ({ entries, totalCount: entries.length, diaryCounter: 2 }),
}));
vi.mock('../../pages/useDocumentEntryDialog', () => ({
  useDocumentEntryDialog: () => ({ open: vi.fn(), dialog: null }),
}));
vi.mock('../../pages/EinsatzTagebuchWrapper', () => ({ default: () => null }));
vi.mock('../../FirecallItems/DeleteFirecallItemDialog', () => ({ default: () => null }));
vi.mock('../../FirecallItems/FirecallItemUpdateDialog', () => ({ default: () => null }));

const { default: DiaryWidget } = await import('./DiaryWidget');

const stored: Diary = {
  id: 'd1',
  type: 'diary',
  art: 'B',
  name: 'Wasser marsch',
  beschreibung: 'Rohr 1',
  datum: '2026-12-30T10:00:00.000Z',
};
const show = () =>
  renderWithIntl(
    <DashboardProvider value={{ canWrite: canEdit } as DashboardContextValue}>
      <WidgetSlotProvider value={{ actionsElement: null, expand }}>
        <DiaryWidget size="M" />
      </WidgetSlotProvider>
    </DashboardProvider>,
  );

describe('DiaryWidget', () => {
  beforeEach(() => {
    update.mockClear();
    canEdit = true;
    entries = [{ ...stored, datum: '30.12.2026 11:00:00', editable: true, original: stored }];
  });

  it('opens and closes the details of an entry', () => {
    show();
    expect(screen.queryByText('Rohr 1')).toBeNull();
    fireEvent.click(screen.getByText('Wasser marsch'));
    expect(screen.getByText('Rohr 1')).toBeVisible();
    fireEvent.click(screen.getByText('Wasser marsch'));
    expect(screen.queryByText('Rohr 1')).toBeNull();
  });

  it('marks an entry as done without opening it', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Wasser marsch.*erledigt/i }));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'd1', erledigt: expect.stringMatching(/^\d{4}-/) }),
      stored,
    );
    expect(screen.queryByText('Rohr 1')).toBeNull();
  });

  it('opens the whole diary from the number of entries', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: '1 Eintrag' }));
    expect(expand).toHaveBeenCalled();
  });

  it('only shows entries without write access', () => {
    canEdit = false;
    show();
    fireEvent.click(screen.getByText('Wasser marsch'));
    expect(screen.getByText('Rohr 1')).toBeVisible();
    expect(screen.queryByRole('button', { name: /erledigt|Bearbeiten|Löschen/i })).toBeNull();
  });
});
