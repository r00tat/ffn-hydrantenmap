// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const firebaseLoginMock = vi.fn();
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => firebaseLoginMock(),
}));

vi.mock('../../hooks/useFahrtenbuchGroup', () => ({
  default: () => ({
    groups: [
      { id: 'g1', name: 'FF Musterdorf' },
      { id: 'g2', name: 'FF Anderswo' },
    ],
    groupId: 'g1',
    setGroupId: vi.fn(),
  }),
}));

// Der Editor selbst ist in VehicleOrderTab.test.tsx getestet.
vi.mock('./einteilung/VehicleOrderTab', () => ({
  default: ({ groupId }: { groupId: string }) => <div>VehicleOrderTab {groupId}</div>,
}));

vi.mock('./einteilung/PersonRanksTab', () => ({
  default: ({ groupId }: { groupId: string }) => <div>PersonRanksTab {groupId}</div>,
}));
vi.mock('./einteilung/HiddenRecipientsTab', () => ({
  default: ({ groupId }: { groupId: string }) => <div>HiddenRecipientsTab {groupId}</div>,
}));
vi.mock('./einteilung/CrewFunktionenTab', () => ({
  default: ({ groupId }: { groupId: string }) => <div>CrewFunktionenTab {groupId}</div>,
}));
vi.mock('./einteilung/EinteilungRulesAdmin', () => ({
  default: ({ groupId }: { groupId: string }) => <div>EinteilungRulesAdmin {groupId}</div>,
}));

import DispatchOrderPage from './DispatchOrderPage';

const asGroupAdmin = () =>
  firebaseLoginMock.mockReturnValue({
    isAuthorized: true,
    isAdmin: false,
    groupRoles: { g1: ['gruppenadmin'] },
  });

beforeEach(() => vi.clearAllMocks());

describe('DispatchOrderPage', () => {
  it('zeigt die Ausrückeordnung der Gruppe, die man verwalten darf', () => {
    firebaseLoginMock.mockReturnValue({
      isAuthorized: true,
      isAdmin: false,
      groupRoles: { g1: ['gruppenadmin'] },
    });

    renderWithIntl(<DispatchOrderPage />);

    expect(screen.getByRole('heading', { name: 'Ausrückeordnung' })).toBeInTheDocument();
    expect(screen.getByText('VehicleOrderTab g1')).toBeInTheDocument();
    expect(screen.queryByText('FF Anderswo')).toBeNull();
  });

  it('sperrt ein einfaches Gruppenmitglied aus', () => {
    firebaseLoginMock.mockReturnValue({
      isAuthorized: true,
      isAdmin: false,
      groupRoles: { g1: [] },
    });

    renderWithIntl(<DispatchOrderPage />);

    expect(screen.queryByText(/VehicleOrderTab/)).toBeNull();
    expect(screen.getByText('Du hast keine Berechtigung für diese Seite.')).toBeInTheDocument();
  });

  it('zeigt die ausgeblendeten Empfänger in einem eigenen Reiter', () => {
    asGroupAdmin();
    renderWithIntl(<DispatchOrderPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Ausgeblendet' }));
    expect(screen.getByText('HiddenRecipientsTab g1')).toBeInTheDocument();
  });

  it('zeigt die Einteilungsregeln in einem eigenen Reiter', () => {
    asGroupAdmin();
    renderWithIntl(<DispatchOrderPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Einteilungsregeln' }));
    expect(screen.getByText('EinteilungRulesAdmin g1')).toBeInTheDocument();
    expect(screen.queryByText('VehicleOrderTab g1')).toBeNull();
  });

  it('zeigt den Rang je Qualifikation in einem eigenen Reiter', () => {
    asGroupAdmin();
    renderWithIntl(<DispatchOrderPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rang je Qualifikation' }));
    expect(screen.getByText('PersonRanksTab g1')).toBeInTheDocument();
  });

  it('zeigt die Funktionen der Besatzung in einem eigenen Reiter', () => {
    asGroupAdmin();
    renderWithIntl(<DispatchOrderPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Funktionen' }));
    expect(screen.getByText('CrewFunktionenTab g1')).toBeInTheDocument();
  });
});
