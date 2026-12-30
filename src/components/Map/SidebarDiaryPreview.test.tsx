// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import { Diary } from '../firebase/firestore';

const update = vi.fn();
let canEdit = true;
let entries: Diary[] = [];
vi.mock('../../hooks/useFirecallItemUpdate', () => ({ default: () => update }));
vi.mock('../../hooks/useMapEditor', () => ({ useMapEditorCanEdit: () => canEdit }));
vi.mock('../../hooks/useDiaryEntries', () => ({
  useDiaryEntries: () => ({ entries, totalCount: entries.length, diaryCounter: 2 }),
}));
vi.mock('../pages/useDocumentEntryDialog', () => ({
  useDocumentEntryDialog: () => ({ open: vi.fn(), dialog: null }),
}));
vi.mock('../FirecallItems/DeleteFirecallItemDialog', () => ({ default: () => null }));
vi.mock('../FirecallItems/FirecallItemUpdateDialog', () => ({ default: () => null }));

const { default: SidebarDiaryPreview } = await import('./SidebarDiaryPreview');

const stored: Diary = {
  id: 'd1',
  type: 'diary',
  art: 'B',
  name: 'Wasser marsch',
  beschreibung: 'Rohr 1',
  datum: '2026-12-30T10:00:00.000Z',
};

describe('SidebarDiaryPreview', () => {
  beforeEach(() => {
    update.mockReset();
    update.mockResolvedValue(undefined);
    canEdit = true;
    entries = [{ ...stored, datum: '30.12.2026 11:00:00', editable: true, original: stored }];
  });

  it('marks an entry as done without opening it', async () => {
    const user = userEvent.setup();
    renderWithIntl(<SidebarDiaryPreview />);
    await user.click(screen.getByRole('button', { name: /Wasser marsch.*erledigt/i }));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'd1', erledigt: expect.stringMatching(/^\d{4}-/) }),
      stored,
    );
    expect(screen.queryByText('Rohr 1')).toBeNull();
  });

  it('has no done button without write access', () => {
    canEdit = false;
    renderWithIntl(<SidebarDiaryPreview />);
    expect(screen.getByText('Wasser marsch')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /erledigt/i })).toBeNull();
  });
});
