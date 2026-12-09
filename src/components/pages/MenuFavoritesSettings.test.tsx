// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import deMessages from '../../../messages/de.json';

vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ isAuthorized: true, isAdmin: false, isSignedIn: true }),
}));
vi.mock('../../hooks/useFirecall', () => ({
  useFirecall: () => ({ id: 'unknown', group: undefined }),
}));
vi.mock('../bugReport/BugReportProvider', () => ({
  useBugReport: () => ({ open: vi.fn() }),
}));

const favoritesMock = vi.fn<() => string[]>(() => []);
const toggleMock = vi.fn();
const moveMock = vi.fn();
const reorderMock = vi.fn();
vi.mock('../../hooks/useMenuFavorites', () => ({
  default: () => ({
    favorites: favoritesMock(),
    enabled: true,
    isFavorite: (id: string) => favoritesMock().includes(id),
    toggle: toggleMock,
    move: moveMock,
    reorder: reorderMock,
  }),
}));

import MenuFavoritesSettings from './MenuFavoritesSettings';

function renderSettings() {
  return render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <MenuFavoritesSettings />
    </NextIntlClientProvider>,
  );
}

describe('MenuFavoritesSettings', () => {
  beforeEach(() => {
    toggleMock.mockClear();
    moveMock.mockClear();
  });

  it('zeigt ohne Favoriten einen Hinweis', () => {
    favoritesMock.mockReturnValue([]);
    renderSettings();
    expect(screen.getByText(/Noch keine Favoriten/)).toBeInTheDocument();
  });

  it('listet die Favoriten in Reihenfolge und überspringt unsichtbare', () => {
    // `users` ist nur für Admins sichtbar.
    favoritesMock.mockReturnValue(['maengel', 'users', 'diary']);
    renderSettings();

    const list = screen.getByRole('list', { name: 'Menü-Favoriten' });
    const rows = within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(rows).toEqual(['Mängel', 'Einsatz Tagebuch']);
  });

  it('verschiebt gegen die angezeigte Reihenfolge, ausgeblendete Favoriten zählen nicht', async () => {
    // `users` ist nur für Admins sichtbar, der Benutzer hier ist keiner.
    favoritesMock.mockReturnValue(['maengel', 'users', 'diary']);
    const user = userEvent.setup();
    renderSettings();

    await user.click(
      screen.getByRole('button', { name: 'Einsatz Tagebuch nach oben' }),
    );
    expect(moveMock).toHaveBeenCalledWith(
      'diary',
      -1,
      new Set(['maengel', 'diary']),
    );
  });

  it('bietet an jedem Favoriten einen Griff zum Ziehen', () => {
    favoritesMock.mockReturnValue(['maengel', 'diary']);
    renderSettings();
    expect(
      screen.getByRole('button', { name: 'Mängel verschieben' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Einsatz Tagebuch verschieben' }),
    ).toBeInTheDocument();
  });

  it('sortiert um und sperrt die Pfeile am Rand', async () => {
    favoritesMock.mockReturnValue(['maengel', 'diary']);
    const user = userEvent.setup();
    renderSettings();

    expect(
      screen.getByRole('button', { name: 'Mängel nach oben' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Einsatz Tagebuch nach unten' }),
    ).toBeDisabled();

    await user.click(
      screen.getByRole('button', { name: 'Einsatz Tagebuch nach oben' }),
    );
    expect(moveMock).toHaveBeenCalledWith('diary', -1, new Set(['maengel', 'diary']));

    await user.click(screen.getByRole('button', { name: 'Mängel nach unten' }));
    expect(moveMock).toHaveBeenCalledWith('maengel', 1, new Set(['maengel', 'diary']));
  });

  it('entfernt einen Favoriten', async () => {
    favoritesMock.mockReturnValue(['diary']);
    const user = userEvent.setup();
    renderSettings();

    await user.click(
      screen.getByRole('button', { name: 'Einsatz Tagebuch entfernen' }),
    );
    expect(toggleMock).toHaveBeenCalledWith('diary');
  });

  it('fügt einen Favoriten über die Liste aller Menüpunkte hinzu', async () => {
    favoritesMock.mockReturnValue(['diary']);
    const user = userEvent.setup();
    renderSettings();

    await user.click(screen.getByText('Favoriten hinzufügen'));
    expect(
      screen.getByRole('checkbox', { name: 'Einsatz Tagebuch' }),
    ).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Ebenen' }));
    expect(toggleMock).toHaveBeenCalledWith('layers');
  });
});
