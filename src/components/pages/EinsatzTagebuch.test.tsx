// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import { FirecallItem } from '../firebase/firestore';

const mocks = vi.hoisted(() => ({
  items: [] as unknown[],
  addItem: vi.fn(),
  onRequest: undefined as (() => void) | undefined,
}));
vi.mock('../../app/ai/aiQuery', () => ({
  useFirecallAIQueryStream: () => ({ query: vi.fn(), isQuerying: false }),
}));
vi.mock('../../hooks/useFirebaseCollection', () => ({
  useFirebaseCollectionState: () => ({
    records: mocks.items,
    fromCache: false,
    loading: false,
  }),
}));
vi.mock('../../hooks/useFirecall', async () => {
  const { createContext } = await import('react');
  return {
    default: () => ({ id: 'fc1', name: 'Brand', fw: 'Neusiedl am See' }),
    useFirecallId: () => 'fc1',
    FirecallContext: createContext({ crewAssignments: [] }),
  };
});
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => mocks.addItem }));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({ default: () => vi.fn() }));
vi.mock('../../hooks/usePendingDocIds', () => ({ default: () => new Set() }));
vi.mock('../firebase/firestoreHooks', () => ({ useFirecallItems: () => mocks.items }));
vi.mock('../Map/AiAssistantButton', () => ({ default: () => null }));
vi.mock('./DiaryButtons', () => ({ default: () => null }));
vi.mock('./useDocumentEntryDialog', () => ({
  useDocumentEntryDialog: () => ({ open: vi.fn(), isOpen: false, dialog: null }),
}));
vi.mock('../hotkeys/HotkeyProvider', () => ({ useHotkey: () => undefined }));
vi.mock('../hotkeys/useHighlightedEntry', () => ({
  default: (_kind: string, _ready: boolean, onRequest?: () => void) => {
    mocks.onRequest = onRequest;
    return undefined;
  },
}));
const NO_HISTORY: string[] = [];
vi.mock('../../hooks/useMapEditor', () => ({
  useHistoryPathSegments: () => NO_HISTORY,
  useMapEditorCanEdit: () => true,
}));

const { EinsatzTagebuch } = await import('./EinsatzTagebuch');

describe('EinsatzTagebuch', () => {
  beforeEach(() => {
    mocks.addItem.mockReset();
    mocks.items = [
      { id: 'a', type: 'diary', art: 'B', name: 'Wasser marsch', datum: '2026-12-30T10:00:00Z' },
      { id: 'b', type: 'diary', art: 'M', name: 'Lage stabil', datum: '2026-12-30T10:05:00Z' },
      {
        id: 'v',
        type: 'vehicle',
        name: 'RLF',
        fw: 'Weiden am See',
        eintreffen: '2026-12-30T10:10:00Z',
      },
    ] as unknown as FirecallItem[];
  });

  it('filters by text and by open entries, and shows an entry asked for', async () => {
    const user = userEvent.setup();
    renderWithIntl(<EinsatzTagebuch />);
    expect(await screen.findByText('Lage stabil')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Suchen'), 'lage');
    expect(screen.queryByText('Wasser marsch')).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Nur offene' }));
    expect(screen.getByText('Kein Eintrag passt zum Filter.')).toBeInTheDocument();

    // The global search opens an entry: no filter may hide it.
    act(() => mocks.onRequest?.());
    expect(screen.getByText('Lage stabil')).toBeInTheDocument();
    expect(screen.getByText('Wasser marsch')).toBeInTheDocument();
  });

  it('offers the done mark for stored entries only', async () => {
    renderWithIntl(<EinsatzTagebuch />);
    await screen.findByText('RLF Weiden am See eingetroffen');
    const marks = screen.getAllByRole('button', { name: /als erledigt markieren$/ });
    expect(marks).toHaveLength(2);
    // With the other buttons at the end of the row.
    for (const mark of marks) {
      expect(mark.closest('td')).toBe(mark.closest('tr')?.lastElementChild);
    }
  });

  it('fills the recipient with a tap', async () => {
    const user = userEvent.setup();
    renderWithIntl(<EinsatzTagebuch />);
    await screen.findByText('Lage stabil');
    await user.click(screen.getByPlaceholderText('an'));
    await user.click(screen.getByRole('option', { name: 'RLF Weiden am See' }));
    await user.type(screen.getByPlaceholderText('Information'), 'Rückmeldung{Enter}');
    expect(mocks.addItem.mock.calls[0][0]).toMatchObject({
      an: 'RLF Weiden am See',
      name: 'Rückmeldung',
    });
  });
});
