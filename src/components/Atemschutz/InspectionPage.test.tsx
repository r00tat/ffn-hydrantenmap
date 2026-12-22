// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtemschutzGeraet } from '../../common/atemschutz';
import type { Inspection } from '../../common/atemschutzInspection';
import type { GroupRoles } from '../../common/permissions';

const { search, roles, inspections, saveMock, uploadMock, deleteMock, pdfMock, downloadMock } =
  vi.hoisted(() => ({
    search: { value: '' },
    roles: { value: {} as GroupRoles },
    inspections: { value: [] as Inspection[] },
    saveMock: vi.fn(),
    uploadMock: vi.fn(),
    deleteMock: vi.fn(),
    pdfMock: vi.fn(),
    downloadMock: vi.fn(),
  }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock('../../hooks/useAtemschutzGeraete', () => {
  const mask = {
    id: 'm1',
    typ: 'maske',
    bezeichnung: 'Vollmaske',
    inventarNr: 'MU-1',
    feuerwehr: 'Musterdorf',
    active: true,
  } as AtemschutzGeraet;
  const result = { geraete: [mask] };
  return { default: () => result };
});
vi.mock('../../hooks/useAtemschutzInspections', () => ({
  default: () => ({ inspections: inspections.value, loading: false }),
  useInspectionTypes: () => ({ types: TEST_INSPECTION_TYPES, loaded: true }),
}));
vi.mock('../../hooks/useFahrtenbuchGroup', () => ({
  default: () => ({
    groups: [{ id: 'ffnd', name: 'Musterdorf' }],
    groupId: 'ffnd',
    setGroupId: vi.fn(),
  }),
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
    groupRoles: roles.value,
  }),
}));
vi.mock('./inspectionActions', () => ({
  saveInspection: saveMock,
  deleteInspection: deleteMock,
  exportInspectionPdf: pdfMock,
  exportInspectionYearPdf: pdfMock,
  inspectionImageUrls: async () => ({ success: true, urls: {} }),
}));
vi.mock('./uploadInspectionImage', () => ({ uploadInspectionImage: uploadMock }));
vi.mock('../firebase/download', () => ({ downloadBlob: downloadMock }));
vi.mock('./BarcodeScannerDialog', () => ({ default: () => null }));

import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';
import { renderWithIntl } from '../../test-utils/intlRender';
import InspectionPage from './InspectionPage';

const YEAR = new Date().getFullYear();

function inspection(): Inspection {
  return {
    id: 'p1',
    typeId: 'monat',
    typeName: 'Monatsprüfung',
    date: `${YEAR}-01-01`,
    inspectorName: 'Paula Beispiel',
    devices: [
      {
        geraetId: 'm1',
        typ: 'maske',
        label: 'MU-1',
        passed: true,
        points: [{ id: 'sicht', label: 'Sichtprüfung', result: 'ok' }],
      },
    ],
    passed: true,
    deleted: false,
    createdAt: '',
    createdBy: 'u2',
    createdByName: '',
    updatedAt: '',
    updatedBy: '',
  };
}

async function addMask(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Prüfung erfassen' }));
  const field = screen.getByLabelText('Gerät hinzufügen');
  await user.type(field, 'MU-1{Enter}');
  return screen.getByRole('group', { name: /MU-1/ });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  search.value = '';
  roles.value = { ffnd: ['atemschutzwart'] };
  inspections.value = [];
  saveMock.mockResolvedValue({ success: true });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('InspectionPage', () => {
  it('lets a member read and print, but not record or edit', async () => {
    roles.value = { ffnd: [] };
    inspections.value = [inspection()];
    pdfMock.mockResolvedValue({ success: true, pdfBase64: btoa('x'), fileName: 'a.pdf' });
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);

    expect(screen.queryByRole('button', { name: 'Prüfung erfassen' })).toBeNull();
    await user.click(screen.getByText(/Monatsprüfung/));
    expect(screen.queryByRole('button', { name: 'Prüfung löschen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'PDF' }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith(expect.any(Blob), 'a.pdf'));
    expect(pdfMock).toHaveBeenCalledWith('ffnd', 'p1');
  });

  it('shows never inspected devices on the due tab', () => {
    search.value = 'tab=faelligkeit';
    renderWithIntl(<InspectionPage />);
    expect(screen.getAllByText('noch nie geprüft')).toHaveLength(2);
  });

  it('records an inspection with a photo', async () => {
    uploadMock.mockResolvedValue('groups/ffnd/atemschutzPruefung/x/a.jpg');
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    const card = await addMask(user);

    // Nothing is preset: a missing rating blocks saving.
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(screen.getByText('Bitte jeden Prüfpunkt bewerten.')).toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();

    await user.click(within(card).getByRole('button', { name: 'Offene Punkte i.O.' }));
    const fileInput = card.querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
    await user.upload(fileInput, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [groupId, id, input, mode] = saveMock.mock.calls[0];
    expect([groupId, mode]).toEqual(['ffnd', 'create']);
    expect(uploadMock).toHaveBeenCalledWith('ffnd', id, expect.anything());
    expect(input).toMatchObject({
      typeId: 'monat',
      inspectorName: 'Max Muster',
      devices: [{ geraetId: 'm1', images: ['groups/ffnd/atemschutzPruefung/x/a.jpg'] }],
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage).toHaveLength(0);
  });

  it('restores an unsaved inspection and keeps its ratings', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    const card = await addMask(user);
    await user.click(within(card).getAllByRole('button', { name: 'Mangel' })[0]);
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));

    await user.click(screen.getByRole('button', { name: 'Prüfung erfassen' }));
    expect(screen.getByText(/nicht gespeicherte Prüfung/)).toBeInTheDocument();
    const restored = screen.getByRole('group', { name: /MU-1/ });
    expect(within(restored).getAllByRole('button', { name: 'Mangel' })[0]).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Verwerfen' }));
    expect(screen.queryByRole('group', { name: /MU-1/ })).toBeNull();
  });

  it('keeps the form open when the server rejects it', async () => {
    saveMock.mockResolvedValue({ success: false, error: 'notPermitted' });
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    const card = await addMask(user);
    await user.click(within(card).getByRole('button', { name: 'Offene Punkte i.O.' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText(/Rolle Atemschutzwart/)).toBeInTheDocument();
  });

  it('deletes only after confirmation', async () => {
    inspections.value = [inspection()];
    deleteMock.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    await user.click(screen.getByText(/Monatsprüfung/));
    await user.click(screen.getByRole('button', { name: 'Prüfung löschen' }));
    expect(deleteMock).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Ja' }));
    expect(deleteMock).toHaveBeenCalledWith('ffnd', 'p1');
  });
});
