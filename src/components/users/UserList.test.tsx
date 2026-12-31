// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserRecordExtended } from '../../common/users';
import { renderWithIntl } from '../../test-utils/intlRender';
import UserList from './UserList';

const user = (data: Partial<UserRecordExtended>) => data as UserRecordExtended;

const members = Array.from({ length: 30 }, (_, i) =>
  user({
    uid: `m${i}`,
    displayName: `Muster ${String(i).padStart(2, '0')}`,
    email: `muster${i}@example.org`,
    authorized: true,
    groupRoles: { ffnd: [] },
  }),
);
const monitor = user({ uid: 'mon', displayName: 'Monitor Wache', monitorLinkId: 'l1' });
const testUser = user({ uid: 'tst', displayName: 'Testbenutzer' });

function renderList(users: UserRecordExtended[]) {
  const onToggleAuthorized = vi.fn();
  const onEdit = vi.fn();
  renderWithIntl(
    <UserList
      users={users}
      groups={{ ffnd: 'FF Neusiedl' }}
      onToggleAuthorized={onToggleAuthorized}
      onEdit={onEdit}
    />,
  );
  return { onToggleAuthorized, onEdit };
}

function narrowScreen() {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('UserList', () => {
  it('hides link and test users until they are asked for', async () => {
    renderList([members[0], monitor, testUser]);
    expect(screen.queryByText('Monitor Wache')).toBeNull();
    expect(screen.queryByText('Testbenutzer')).toBeNull();

    await userEvent.click(screen.getByRole('checkbox', { name: /Link-Benutzer.*\(1\)/ }));
    expect(screen.getByText('Monitor Wache')).toBeInTheDocument();
    expect(screen.queryByText('Testbenutzer')).toBeNull();

    await userEvent.click(screen.getByRole('checkbox', { name: /Testbenutzer.*\(1\)/ }));
    expect(screen.getByText('Testbenutzer')).toBeInTheDocument();
  });

  it('pages through the users and returns to the first page on a search', async () => {
    renderList(members);
    expect(screen.queryByText('Muster 25')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    expect(screen.getByText('Muster 25')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox'), 'muster 0');
    expect(screen.getByText('Muster 00')).toBeInTheDocument();
  });

  it('shows all details and actions as a card on a narrow screen', async () => {
    narrowScreen();
    const { onEdit, onToggleAuthorized } = renderList([members[0]]);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText(/muster0@example.org/)).toBeInTheDocument();
    expect(screen.getByText('FF Neusiedl')).toBeInTheDocument();
    expect(screen.getByText('Freigeschaltet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Muster 00 bearbeiten' }));
    expect(onEdit).toHaveBeenCalledWith(members[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Sperren' }));
    expect(onToggleAuthorized).toHaveBeenCalledWith(members[0]);
  });
});
