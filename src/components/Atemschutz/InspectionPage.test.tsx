// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtemschutzGeraet } from '../../common/atemschutz';
import type { Inspection } from '../../common/atemschutzInspection';

const { pushMock, startMock, pdfMock, downloadMock, search, roles, inspections } = vi.hoisted(
  () => ({
    pushMock: vi.fn(),
    startMock: vi.fn(),
    pdfMock: vi.fn(),
    downloadMock: vi.fn(),
    search: { value: '' },
    roles: { value: {} as Record<string, string[]> },
    inspections: { value: [] as Inspection[] },
  }),
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: pushMock }),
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
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ isAuthorized: true, isAdmin: false, groupRoles: roles.value }),
}));
vi.mock('./inspectionActions', () => ({
  startInspection: startMock,
  exportInspectionYearPdf: pdfMock,
}));
vi.mock('../firebase/download', () => ({ downloadBlob: downloadMock }));

import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';
import { renderWithIntl } from '../../test-utils/intlRender';
import InspectionPage from './InspectionPage';

const YEAR = new Date().getFullYear();

function inspection(over: Partial<Inspection> = {}): Inspection {
  return {
    id: 'p1',
    status: 'closed',
    typeId: 'monat',
    typeName: 'Monatsprüfung',
    date: `${YEAR}-01-01`,
    devices: [
      {
        geraetId: 'm1',
        typ: 'maske',
        label: 'MU-1',
        passed: true,
        inspectorNames: ['Max Muster'],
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
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  search.value = '';
  roles.value = { ffnd: ['atemschutzwart'] };
  inspections.value = [];
});
afterEach(cleanup);

describe('InspectionPage', () => {
  it('starts an inspection of the chosen type and opens its page', async () => {
    startMock.mockResolvedValue({ success: true, id: 'new' });
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    await user.click(screen.getByRole('button', { name: 'Prüfung starten' }));
    await user.click(screen.getByRole('menuitem', { name: 'Jahresprüfung' }));
    expect(startMock).toHaveBeenCalledWith('ffnd', 'jahr');
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/atemschutz/pruefungen/ffnd/new'));
  });

  it('shows running inspections to every member, whatever the year filter says', () => {
    roles.value = { ffnd: [] };
    const open = inspection({ id: 'p2', status: 'open', date: '2020-01-01' });
    open.devices.push({
      ...open.devices[0],
      geraetId: 'm2',
      points: [{ id: 'sicht', label: 'Sichtprüfung' }],
    });
    inspections.value = [open, inspection()];
    renderWithIntl(<InspectionPage />);

    expect(screen.queryByRole('button', { name: 'Prüfung starten' })).toBeNull();
    expect(screen.getByText('Laufende Prüfungen')).toBeInTheDocument();
    expect(screen.getByText(/1 von 2 Geräten geprüft/)).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: /Monatsprüfung/ }).map((a) => a.getAttribute('href')),
    ).toEqual(['/atemschutz/pruefungen/ffnd/p2', '/atemschutz/pruefungen/ffnd/p1']);
  });

  it('shows never inspected devices on the due tab', () => {
    search.value = 'tab=faelligkeit';
    renderWithIntl(<InspectionPage />);
    expect(screen.getAllByText('noch nie geprüft')).toHaveLength(2);
  });

  it('downloads the year report', async () => {
    pdfMock.mockResolvedValue({ success: true, pdfBase64: btoa('x'), fileName: 'a.pdf' });
    const user = userEvent.setup();
    renderWithIntl(<InspectionPage />);
    await user.click(screen.getByRole('button', { name: `Jahresbericht ${YEAR} (PDF)` }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith(expect.any(Blob), 'a.pdf'));
    expect(pdfMock).toHaveBeenCalledWith('ffnd', YEAR);
  });
});
