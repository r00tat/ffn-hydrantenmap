// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { Firecall } from '../firebase/firestore';

const loginMock = vi.fn();
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => loginMock(),
}));

let records: Firecall[] = [];
vi.mock('../../hooks/useFirebaseCollection', () => ({
  useFirebaseCollectionState: () => ({ records, fromCache: false }),
}));

let desktop = true;
vi.mock('@mui/material/useMediaQuery', () => ({ default: () => desktop }));

vi.mock('../../hooks/useFirecall', () => ({
  useFirecallId: () => 'e1',
  useFirecallSelect: () => vi.fn(),
}));
vi.mock('../../hooks/useFirecallNavigate', () => ({
  default: () => vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/einsaetze',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('./einsaetze/useFirecallUpdate', () => ({
  default: () => vi.fn(),
}));
vi.mock('../firebase/FirecallImport', () => ({ default: () => null }));
vi.mock('../firebase/FirecallExport', () => ({ default: () => null }));
vi.mock('../firebase/LagekarteExport', () => ({ default: () => null }));
vi.mock('../site/OfflineListHint', () => ({ default: () => null }));
vi.mock('../FirecallItems/EinsatzDialog', () => ({ default: () => null }));
vi.mock('../firecallShare/FirecallShareDialog', () => ({ default: () => null }));
vi.mock('../Kostenersatz', () => ({ KostenersatzList: () => null }));
vi.mock('../archive/FirecallArchiveActions', () => ({
  FirecallArchiveRowActions: () => null,
  FirecallArchiveBulkActions: ({ firecalls }: { firecalls: Firecall[] }) => (
    <div data-testid="bulk">{firecalls.map((f) => f.id).join(',')}</div>
  ),
}));

import Einsaetze from './Einsaetze';

const base = { type: 'firecall', deleted: false } as const;
const einsaetze = [
  {
    ...base,
    id: 'e1',
    name: 'Brand Halle',
    date: '2026-03-01T10:00:00',
    group: 'ffnd',
    description: 'Vollbrand',
    readOnly: true,
  },
  {
    ...base,
    id: 'e2',
    name: 'Unfall A4',
    date: '2026-02-01T10:00:00',
    group: 'ffxy',
    archive: { status: 'archived', folderUrl: 'https://drive.example/f' },
  },
] as unknown as Firecall[];

function login(groupRoles: Record<string, string[]>) {
  loginMock.mockReturnValue({
    isAuthorized: true,
    isAdmin: false,
    email: 'a@b.c',
    groups: ['ffnd', 'ffxy'],
    groupRoles,
    myGroups: [
      { id: 'ffnd', name: 'FF Neusiedl' },
      { id: 'ffxy', name: 'FF Anderswo' },
    ],
  });
}

beforeEach(() => {
  desktop = true;
  records = einsaetze;
  login({ ffnd: ['gruppenadmin'] });
});

describe('Einsaetze', () => {
  it('zeigt am Desktop eine Tabelle mit einer Zeile je Einsatz', () => {
    renderWithIntl(<Einsaetze />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('columnheader', { name: 'Datum' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Gruppe' })).toBeInTheDocument();
    expect(screen.getByText('FF Anderswo')).toBeInTheDocument();
  });

  it('zeigt auf dem Handy eine Liste statt der Tabelle', () => {
    desktop = false;
    renderWithIntl(<Einsaetze />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('kennzeichnet Nur-lesen und Archiviert mit Link ins Archiv', () => {
    renderWithIntl(<Einsaetze />);
    expect(screen.getByText('Nur lesen')).toBeInTheDocument();
    const chip = screen.getByText('Archiviert').closest('a')!;
    expect(chip).toHaveAttribute('href', 'https://drive.example/f');
    expect(chip).toHaveAttribute('target', '_blank');
  });

  it('sperrt die Checkbox ohne gruppe.manage in der Gruppe', () => {
    renderWithIntl(<Einsaetze />);
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByRole('checkbox')).toBeEnabled();
    expect(within(rows[2]).getByRole('checkbox')).toBeDisabled();
  });

  it('wählt mit der Kopf-Checkbox nur auswählbare Zeilen und zeigt die Leiste', () => {
    renderWithIntl(<Einsaetze />);
    expect(screen.queryByText('1 ausgewählt')).toBeNull();
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Alle auswählbaren Einsätze des Jahres auswählen',
      }),
    );
    expect(screen.getByText('1 ausgewählt')).toBeInTheDocument();
    expect(screen.getByTestId('bulk')).toHaveTextContent('e1');
    fireEvent.click(screen.getByRole('button', { name: 'Auswahl aufheben' }));
    expect(screen.queryByText('1 ausgewählt')).toBeNull();
  });

  it('blendet die Auswahl am Handy aus', () => {
    desktop = false;
    renderWithIntl(<Einsaetze />);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
