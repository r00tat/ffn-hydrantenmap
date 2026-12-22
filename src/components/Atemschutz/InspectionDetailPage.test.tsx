// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtemschutzGeraet } from '../../common/atemschutz';
import type { Inspection, InspectionChange } from '../../common/atemschutzInspection';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  change: vi.fn(),
  close: vi.fn(),
  reopen: vi.fn(),
  remove: vi.fn(),
  upload: vi.fn(),
  roles: { value: {} as Record<string, string[]> },
  online: { value: true },
  /** Callback of the page's subscription. */
  listener: { current: undefined as ((snapshot: unknown) => void) | undefined },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  doc: vi.fn(),
  onSnapshot: (_ref: unknown, next: (snapshot: unknown) => void) => {
    h.listener.current = next;
    return () => undefined;
  },
}));
vi.mock('../firebase/firebase', () => ({ default: {}, firestore: {} }));
vi.mock('../../hooks/useAtemschutzGeraete', () => {
  const device = (id: string) =>
    ({
      id,
      typ: 'maske',
      bezeichnung: 'Vollmaske',
      inventarNr: `MU-${id}`,
      feuerwehr: 'Musterdorf',
      active: true,
    }) as AtemschutzGeraet;
  const result = { geraete: [device('1'), device('2')] };
  return { default: () => result };
});
vi.mock('../../hooks/useAtemschutzInspections', () => ({
  useInspectionTypes: () => ({ types: TEST_INSPECTION_TYPES, loaded: true }),
}));
vi.mock('../../hooks/useFahrtenbuchPersons', () => {
  const result = { persons: [], activePersons: [] };
  return { default: () => result };
});
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({
    displayName: 'Max Muster',
    isAuthorized: true,
    isAdmin: false,
    groupRoles: h.roles.value,
  }),
}));
vi.mock('../../hooks/useOnline', () => ({ default: () => h.online.value }));
vi.mock('./inspectionActions', () => ({
  changeInspection: h.change,
  closeInspection: h.close,
  reopenInspection: h.reopen,
  deleteInspection: h.remove,
  exportInspectionPdf: vi.fn(),
  inspectionImageUrls: async () => ({ success: true, urls: {} }),
}));
vi.mock('./uploadInspectionImage', () => ({ uploadInspectionImage: h.upload }));
vi.mock('../Fahrtenbuch/compressImage', () => ({
  MangelImageError: class extends Error {},
  prepareMangelImage: async (file: File) => file,
}));
vi.mock('./BarcodeScannerDialog', () => ({ default: () => null }));

import { applyInspectionChange, startInspection } from '../../common/atemschutzInspection';
import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';
import { renderWithIntl } from '../../test-utils/intlRender';
import InspectionDetailPage from './InspectionDetailPage';

const CONTEXT = {
  groupId: 'ffnd',
  id: 'p1',
  type: TEST_INSPECTION_TYPES[0],
  geraet: {
    id: '1',
    typ: 'maske',
    bezeichnung: 'Vollmaske',
    inventarNr: 'MU-1',
  } as AtemschutzGeraet,
};

const withMask = () =>
  applyInspectionChange(
    startInspection(TEST_INSPECTION_TYPES[0], '2026-01-10', {
      userId: 'u1',
      userName: 'Max Muster',
      now: '',
    }),
    { kind: 'addDevice', geraetId: '1' },
    CONTEXT,
  );
const apply = (state: Inspection, ...changes: InspectionChange[]) =>
  changes.reduce((current, change) => applyInspectionChange(current, change, CONTEXT), state);
const allOk: InspectionChange = {
  kind: 'rateOpenOk',
  geraetId: '1',
  inspectorName: 'Eva Beispiel',
};

function receive(inspection?: Inspection) {
  act(() =>
    h.listener.current?.({ id: 'p1', data: () => inspection, metadata: { fromCache: false } }),
  );
}

function open(inspection: Inspection) {
  renderWithIntl(<InspectionDetailPage groupId="ffnd" id="p1" />);
  receive(inspection);
}

const card = () => screen.getByRole('group', { name: /MU-1/ });
const points = () => within(within(card()).getByRole('group', { name: 'Sichtprüfung' }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.roles.value = { ffnd: ['atemschutzwart'] };
  h.online.value = true;
  h.change.mockResolvedValue({ success: true, revision: 1 });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('InspectionDetailPage', () => {
  it('lets a member without the role rate, but not close or delete', async () => {
    h.roles.value = { ffnd: [] };
    const user = userEvent.setup();
    open(withMask());
    await user.click(points().getByRole('button', { name: 'i.O.' }));
    expect(h.change).toHaveBeenCalledWith('ffnd', 'p1', {
      kind: 'rate',
      geraetId: '1',
      pointId: 'sicht',
      result: 'ok',
      inspectorName: 'Max Muster',
    });
    expect(screen.queryByRole('button', { name: 'Prüfung abschließen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Prüfung löschen' })).toBeNull();
  });

  it('shows the own rating at once and keeps it when somebody else saves first', async () => {
    let answer: (result: unknown) => void = () => undefined;
    h.change.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    open(withMask());
    await user.click(points().getByRole('button', { name: 'Mangel' }));
    const pressed = () => points().getByRole('button', { name: 'Mangel' });
    expect(pressed()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Wird gespeichert');

    // The snapshot with the work of the other person does not contain mine yet.
    const other = apply(withMask(), {
      kind: 'rate',
      geraetId: '1',
      pointId: 'dichtheit',
      result: 'ok',
      inspectorName: 'Eva Beispiel',
    });
    receive({ ...other, revision: 1 });
    expect(pressed()).toHaveAttribute('aria-pressed', 'true');
    expect(card()).toHaveTextContent('Eva Beispiel, Max Muster');

    await act(async () => answer({ success: true, revision: 2 }));
    expect(pressed()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Alles gespeichert');
  });

  it('takes a rejected rating back and says why', async () => {
    h.change.mockResolvedValue({ success: false, error: 'inspectionClosed' });
    const user = userEvent.setup();
    open(withMask());
    await user.click(points().getByRole('button', { name: 'i.O.' }));
    expect(await screen.findByText(/bereits abgeschlossen/)).toBeInTheDocument();
    expect(points().getByRole('button', { name: 'i.O.' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('remembers the name of the inspector on this device', async () => {
    const user = userEvent.setup();
    open(withMask());
    const field = screen.getByLabelText(/Ich prüfe als/);
    await user.clear(field);
    await user.type(field, 'Eva Beispiel');
    await user.tab();
    await user.click(within(card()).getByRole('button', { name: 'Offene Punkte i.O.' }));
    expect(h.change).toHaveBeenCalledWith('ffnd', 'p1', allOk);

    cleanup();
    open(withMask());
    expect(screen.getByLabelText(/Ich prüfe als/)).toHaveValue('Eva Beispiel');
  });

  it('adds a scanned device', async () => {
    const user = userEvent.setup();
    open(withMask());
    await user.type(screen.getByLabelText('Gerät hinzufügen'), 'MU-2{Enter}');
    expect(h.change).toHaveBeenCalledWith('ffnd', 'p1', { kind: 'addDevice', geraetId: '2' });
  });

  it('saves a remark on leaving the field', async () => {
    const user = userEvent.setup();
    open(withMask());
    await user.type(within(card()).getByLabelText('Bemerkung'), 'Kratzer');
    expect(h.change).not.toHaveBeenCalled();
    await user.tab();
    expect(h.change).toHaveBeenCalledWith('ffnd', 'p1', {
      kind: 'remark',
      geraetId: '1',
      remark: 'Kratzer',
    });
  });

  it('uploads a photo right away', async () => {
    h.upload.mockResolvedValue('groups/ffnd/atemschutzPruefung/p1/a.jpg');
    const user = userEvent.setup();
    open(withMask());
    const input = card().querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
    await user.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    await waitFor(() =>
      expect(h.change).toHaveBeenCalledWith('ffnd', 'p1', {
        kind: 'addImage',
        geraetId: '1',
        path: 'groups/ffnd/atemschutzPruefung/p1/a.jpg',
      }),
    );
  });

  it('closes only when every point is rated', async () => {
    h.close.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    open(withMask());
    await user.click(screen.getByRole('button', { name: 'Prüfung abschließen' }));
    expect(screen.getByText('Bitte jeden Prüfpunkt bewerten.')).toBeInTheDocument();

    receive(apply(withMask(), allOk));
    await user.click(screen.getByRole('button', { name: 'Alle (1)' }));
    await user.click(screen.getByRole('button', { name: 'Prüfung abschließen' }));
    await user.click(await screen.findByRole('button', { name: 'Ja' }));
    expect(h.close).toHaveBeenCalledWith('ffnd', 'p1');
  });

  it('shows a closed inspection read-only and offers to reopen it', async () => {
    h.reopen.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    open({ ...apply(withMask(), allOk), status: 'closed', passed: true });
    expect(screen.queryByLabelText('Gerät hinzufügen')).toBeNull();
    await user.click(within(card()).getByText(/MU-1/));
    expect(within(card()).queryByRole('button', { name: 'Mangel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Wieder öffnen' }));
    expect(h.reopen).toHaveBeenCalledWith('ffnd', 'p1');
  });

  it('takes no input offline', () => {
    h.online.value = false;
    open(withMask());
    expect(points().getByRole('button', { name: 'i.O.' })).toBeDisabled();
  });

  it('says when the inspection does not exist', () => {
    renderWithIntl(<InspectionDetailPage groupId="ffnd" id="p1" />);
    receive(undefined);
    expect(screen.getByText('Diese Prüfung gibt es nicht mehr.')).toBeInTheDocument();
  });
});
