// @vitest-environment jsdom
import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import deMessages from '../../../messages/de.json';

const pathnameMock = vi.fn<() => string>(() => '/');
const firebaseLoginMock = vi.fn<
  () => {
    isAdmin: boolean;
    isSignedIn: boolean;
    groupRoles?: Record<string, string[]>;
  }
>(() => ({ isAdmin: true, isSignedIn: true }));

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameMock(),
}));
// `isAuthorized` fest: `useCan`/`useCanAny` prüfen es, die Tests hier nicht.
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ isAuthorized: true, ...firebaseLoginMock() }),
}));
const firecallIdMock = vi.fn<() => string>(() => 'unknown');
const firecallGroupMock = vi.fn<() => string | undefined>(() => undefined);
vi.mock('../../hooks/useFirecall', () => ({
  useFirecallId: () => firecallIdMock(),
  useFirecall: () => ({ id: firecallIdMock(), group: firecallGroupMock() }),
}));
vi.mock('../bugReport/BugReportProvider', () => ({
  useBugReport: () => ({ open: vi.fn() }),
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const favoritesMock = vi.fn<() => string[]>(() => []);
const favoritesEnabledMock = vi.fn<() => boolean>(() => true);
const toggleFavoriteMock = vi.fn();
vi.mock('../../hooks/useMenuFavorites', () => ({
  // Wie der echte Hook: ohne Anmeldung keine Favoriten.
  default: () => ({
    favorites: favoritesEnabledMock() ? favoritesMock() : [],
    enabled: favoritesEnabledMock(),
    isFavorite: (id: string) => favoritesMock().includes(id),
    toggle: toggleFavoriteMock,
    move: vi.fn(),
  }),
}));

import AppDrawer from './AppDrawer';

function renderDrawer() {
  const setIsOpen = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <AppDrawer isOpen={true} setIsOpen={setIsOpen} />
    </NextIntlClientProvider>,
  );
  const rerender = () =>
    view.rerender(
      <NextIntlClientProvider locale="de" messages={deMessages}>
        <AppDrawer isOpen={true} setIsOpen={setIsOpen} />
      </NextIntlClientProvider>,
    );
  return { setIsOpen, rerender, unmount: view.unmount };
}

/** Die Menüpunkte, die ohne Aufklappen erreichbar bleiben müssen. */
const DIREKT = ['Karte', 'Details', 'Einsätze'];

const GRUPPEN = [
  'Lageführung',
  'Einsatz-Dokumentation',
  'Atemschutz',
  'Fahrzeuge & Ausrüstung',
  'Werkzeuge',
  'Schadstoff',
  'Gruppenverwaltung',
  'Administration',
  'Hilfe & Konto',
];

describe('AppDrawer Gruppierung', () => {
  it('zeigt eingeklappt nur die direkten Punkte und die Gruppen', () => {
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('unknown');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    renderDrawer();

    for (const text of [...DIREKT, ...GRUPPEN]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // Kinder sind eingeklappt, solange die Gruppe nicht die aktive Seite enthält.
    for (const text of ['Ebenen', 'Einsatz Tagebuch', 'Fahrtenbuch', 'Users']) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });

  it('zeigt die Gruppen in fester Reihenfolge', () => {
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('unknown');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    renderDrawer();

    const text = document.body.textContent ?? '';
    const positions = GRUPPEN.map((gruppe) => text.indexOf(gruppe));
    expect(positions.every((pos) => pos >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('hält Karte und Details als Links ohne Aufklappen erreichbar', () => {
    pathnameMock.mockReturnValue('/einsaetze');
    firecallIdMock.mockReturnValue('unknown');
    renderDrawer();

    expect(screen.getByRole('link', { name: 'Karte' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('rendert Gruppenköpfe als Aufklapper und nicht als Link', () => {
    pathnameMock.mockReturnValue('/');
    renderDrawer();

    for (const gruppe of GRUPPEN) {
      expect(screen.queryByRole('link', { name: gruppe })).toBeNull();
    }
  });

  it('klappt eine Gruppe auf und zu, ohne das Menü zu schließen', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    const user = userEvent.setup();
    const { setIsOpen } = renderDrawer();

    expect(screen.queryByText('Ebenen')).toBeNull();
    await user.click(screen.getByText('Lageführung'));
    expect(screen.getByText('Ebenen')).toBeInTheDocument();
    expect(screen.getByText('Löschwasserversorgung')).toBeInTheDocument();
    // Hochwasser vor Dammbau: die überflutete Fläche sagt, wo ein Damm hin muss.
    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links.indexOf('Hochwasser')).toBeLessThan(links.indexOf('Dammbau'));
    expect(setIsOpen).not.toHaveBeenCalled();

    await user.click(screen.getByText('Lageführung'));
    expect(screen.queryByText('Ebenen')).toBeNull();
  });

  it('öffnet die Gruppe der aktuellen Seite', () => {
    pathnameMock.mockReturnValue('/fahrtenbuch/maengel');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    renderDrawer();

    expect(screen.getByText('Mängel')).toBeInTheDocument();
    // Andere Gruppen bleiben zu.
    expect(screen.queryByText('Ebenen')).toBeNull();
  });

  it('setzt den Aufklapp-Zustand beim Seitenwechsel auf die neue Gruppe zurück', async () => {
    pathnameMock.mockReturnValue('/');
    const user = userEvent.setup();
    const { rerender } = renderDrawer();

    await user.click(screen.getByText('Werkzeuge'));
    expect(screen.getByText('Kennzeichenabfrage')).toBeInTheDocument();

    pathnameMock.mockReturnValue('/fahrtenbuch');
    rerender();

    expect(screen.getByText('Fahrtenbuch')).toBeInTheDocument();
    // Die zugeklappte Gruppe verschwindet erst nach der Collapse-Animation.
    await waitFor(() =>
      expect(screen.queryByText('Kennzeichenabfrage')).toBeNull(),
    );
  });
});

describe('AppDrawer aktive Seite', () => {
  it('markiert den längsten passenden Menüpunkt', () => {
    // /fahrtenbuch/maengel darf nicht zusätzlich das Fahrtenbuch markieren.
    pathnameMock.mockReturnValue('/fahrtenbuch/maengel');
    firecallIdMock.mockReturnValue('unknown');
    renderDrawer();

    expect(screen.getByText('Mängel').closest('[aria-current="page"]')).not.toBeNull();
    expect(
      screen.getByText('Fahrtenbuch').closest('[aria-current="page"]'),
    ).toBeNull();
  });

  it('markiert die Karte nur auf der Karten-Seite', () => {
    pathnameMock.mockReturnValue('/');
    renderDrawer();
    expect(screen.getByText('Karte').closest('[aria-current="page"]')).not.toBeNull();
    expect(screen.getByText('Details').closest('[aria-current="page"]')).toBeNull();
  });

  it('markiert den Gruppenkopf, wenn die Gruppe der aktiven Seite zugeklappt wird', async () => {
    pathnameMock.mockReturnValue('/fahrtenbuch/maengel');
    const user = userEvent.setup();
    renderDrawer();

    // Aufgeklappt trägt das Kind die Markierung, nicht der Kopf.
    expect(
      screen.getByText('Fahrzeuge & Ausrüstung').closest('[aria-current]'),
    ).toBeNull();

    await user.click(screen.getByText('Fahrzeuge & Ausrüstung'));
    expect(
      screen.getByText('Fahrzeuge & Ausrüstung').closest('[aria-current="true"]'),
    ).not.toBeNull();
  });

  it('markiert einsatzbezogene Punkte auf der Einsatz-URL', () => {
    pathnameMock.mockReturnValue('/einsatz/f1/tagebuch');
    firecallIdMock.mockReturnValue('f1');
    renderDrawer();

    expect(
      screen.getByText('Einsatz Tagebuch').closest('[aria-current="page"]'),
    ).not.toBeNull();
    expect(screen.getByText('Karte').closest('[aria-current="page"]')).toBeNull();
  });
});

describe('AppDrawer Tab-Titel', () => {
  it('trägt die aktive Seite in den Tab-Titel ein', () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', '');
    pathnameMock.mockReturnValue('/einsatz/f1/einsatzmittel');
    firecallIdMock.mockReturnValue('f1');
    renderDrawer();
    expect(document.title).toBe('Einsatzmittel - Einsatzkarte FFN');
    vi.unstubAllEnvs();
  });

  it('folgt einem Seitenwechsel ohne Neuladen', () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', '');
    pathnameMock.mockReturnValue('/einsatz/f1/einsatzmittel');
    firecallIdMock.mockReturnValue('f1');
    const { rerender } = renderDrawer();
    pathnameMock.mockReturnValue('/einsatz/f1/einsatzorte');
    rerender();
    expect(document.title).toBe('Einsatzorte - Einsatzkarte FFN');
    vi.unstubAllEnvs();
  });

  it('fällt ohne passenden Menüpunkt auf den App-Namen zurück', () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', '');
    pathnameMock.mockReturnValue('/gibt-es-nicht');
    firecallIdMock.mockReturnValue('unknown');
    renderDrawer();
    expect(document.title).toBe('Einsatzkarte FFN');
    vi.unstubAllEnvs();
  });
});

describe('AppDrawer Berechtigungen', () => {
  it('blendet Administration und Gruppenverwaltung für einfache Mitglieder aus', () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: true });
    renderDrawer();

    expect(screen.queryByText('Administration')).toBeNull();
    expect(screen.queryByText('Gruppenverwaltung')).toBeNull();
  });

  it('führt Tokens und verbundene Anwendungen unter „Hilfe & Konto"', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: true });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Hilfe & Konto'));
    expect(screen.getByRole('link', { name: 'Tokens' })).toHaveAttribute(
      'href',
      '/tokens',
    );
    expect(screen.getByText('Verbundene Anwendungen')).toBeInTheDocument();
  });

  it('zeigt einem Admin in der Administration keine Aufgaben der Gruppenverwaltung', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Administration'));
    expect(screen.getByText('Users')).toBeInTheDocument();
    expect(screen.queryByText('Personal')).toBeNull();
    expect(screen.queryByText('Fahrtenbuch-Verwaltung')).toBeNull();
  });

  it('zeigt die Fahrtenbuch-Verwaltung auch einem Gerätemeister ohne Adminrecht', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['geraetemeister'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Gruppenverwaltung'));
    expect(screen.getByText('Fahrtenbuch-Verwaltung')).toBeInTheDocument();
    expect(screen.queryByText('Administration')).toBeNull();
  });

  it('führt einen Gruppen-Admin zu „Mitglieder und Rollen" seiner Gruppe', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffxy: ['geraetemeister'], ffnd: ['gruppenadmin'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Gruppenverwaltung'));
    expect(
      screen.getByRole('link', { name: 'Mitglieder und Rollen' }),
    ).toHaveAttribute('href', '/groups/ffnd');
  });

  it('verbirgt „Mitglieder und Rollen" ohne rollen.assign', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['geraetemeister'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Gruppenverwaltung'));
    expect(screen.queryByText('Mitglieder und Rollen')).toBeNull();
  });

  it('verbirgt die Fahrtenbuch-Verwaltung ohne jede Rolle', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: true });
    const user = userEvent.setup();
    renderDrawer();

    // Ohne Rolle bleibt die ganze Gruppenverwaltung zu.
    expect(screen.queryByText('Gruppenverwaltung')).toBeNull();
    expect(screen.queryByText('Fahrtenbuch-Verwaltung')).toBeNull();
  });

  it('verbirgt die Bekleidung vor einem einfachen Mitglied', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['geraetemeister'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Fahrzeuge & Ausrüstung'));
    expect(screen.getByText('Geräte & Material')).toBeInTheDocument();
    expect(screen.queryByText('Bekleidung')).toBeNull();
  });

  it('zeigt die Bekleidung einem Bekleidungswart', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['bekleidungswart'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Fahrzeuge & Ausrüstung'));
    expect(screen.getByText('Bekleidung').closest('a')).toHaveAttribute(
      'href',
      '/bekleidung',
    );
  });

  it('zeigt die Bekleidung einem Gruppen-Admin', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['gruppenadmin'] },
    });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Fahrzeuge & Ausrüstung'));
    expect(screen.getByText('Bekleidung')).toBeInTheDocument();
  });

  it('zeigt den Kostenersatz nur mit kostenersatz.use in der Gruppe des Einsatzes', async () => {
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('f1');
    firecallGroupMock.mockReturnValue('ffnd');
    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['gruppenadmin'], ffxy: ['kostenersatz'] },
    });
    const user = userEvent.setup();
    const { unmount } = renderDrawer();

    // Gruppen-Admin enthält den Kostenersatz bewusst nicht, und die
    // Freischaltung in einer anderen Gruppe zählt am Einsatz nicht.
    await user.click(screen.getByText('Einsatz-Dokumentation'));
    expect(screen.queryByText('Kostenersatz')).toBeNull();
    unmount();

    firebaseLoginMock.mockReturnValue({
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffnd: ['kostenersatz'] },
    });
    renderDrawer();
    await user.click(screen.getByText('Einsatz-Dokumentation'));
    expect(screen.getByText('Kostenersatz').closest('a')).toHaveAttribute(
      'href',
      '/einsatz/f1/kostenersatz',
    );
    firecallIdMock.mockReturnValue('unknown');
    firecallGroupMock.mockReturnValue(undefined);
  });

  it('zeigt den Profil-Eintrag nur angemeldet', async () => {
    pathnameMock.mockReturnValue('/');
    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: true });
    const user = userEvent.setup();
    const { unmount } = renderDrawer();

    await user.click(screen.getByText('Hilfe & Konto'));
    expect(screen.getByText('Profil')).toBeInTheDocument();
    unmount();

    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: false });
    renderDrawer();
    await user.click(screen.getByText('Hilfe & Konto'));
    expect(screen.queryByText('Profil')).toBeNull();
  });
});

describe('AppDrawer Atemschutz', () => {
  it('fasst alle Atemschutz-Seiten in einer Gruppe zusammen', async () => {
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('unknown');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Atemschutz'));
    const links = screen.getAllByRole('link').map((l) => l.textContent);
    const ats = [
      'ATS-Überwachung',
      'ATS-Sammelplatz',
      'Füllprotokoll',
      'Atemschutz-Prüfungen',
      'ATS-Ausrüstung',
    ];
    const start = links.indexOf(ats[0]);
    expect(links.slice(start, start + ats.length)).toEqual(ats);
  });

  it('öffnet die Atemschutz-Gruppe auf dem Füllprotokoll', () => {
    pathnameMock.mockReturnValue('/atemschutz/fuellprotokoll');
    firecallIdMock.mockReturnValue('unknown');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    renderDrawer();

    expect(
      screen.getByText('Füllprotokoll').closest('[aria-current="page"]'),
    ).not.toBeNull();
    // Nicht mehr unter „Fahrzeuge" bzw. „Lageführung".
    expect(screen.queryByText('Fahrtenbuch')).toBeNull();
    expect(screen.queryByText('Ebenen')).toBeNull();
  });
});

describe('AppDrawer Einsatz-Links', () => {
  it('führt das Fahrtenbuch auch bei laufendem Einsatz auf /fahrtenbuch', async () => {
    // Das Fahrtenbuch wird auch ohne Einsatz geführt. Zeigte der Menüpunkt auf
    // die Einsatz-Sammelerfassung, gäbe es keinen Weg zur Fahrzeugübersicht.
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('f1');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Fahrzeuge & Ausrüstung'));
    expect(screen.getByRole('link', { name: 'Fahrtenbuch' })).toHaveAttribute(
      'href',
      '/fahrtenbuch',
    );

    // Zum Vergleich ein Menüpunkt, der bewusst in den Einsatz führt.
    await user.click(screen.getByText('Einsatz-Dokumentation'));
    expect(
      screen.getByRole('link', { name: 'Einsatz Tagebuch' }),
    ).toHaveAttribute('href', '/einsatz/f1/tagebuch');
  });
});

describe('AppDrawer Favoriten', () => {
  function reset(favorites: string[], enabled = true) {
    pathnameMock.mockReturnValue('/');
    firecallIdMock.mockReturnValue('unknown');
    firebaseLoginMock.mockReturnValue({ isAdmin: true, isSignedIn: true });
    favoritesMock.mockReturnValue(favorites);
    favoritesEnabledMock.mockReturnValue(enabled);
    toggleFavoriteMock.mockClear();
  }

  it('zeigt ohne Favoriten keinen Favoritenblock', () => {
    reset([]);
    renderDrawer();
    expect(screen.queryByText('Favoriten')).toBeNull();
  });

  it('zeigt Favoriten direkt unter Karte, Details und Einsätze in der gespeicherten Reihenfolge', () => {
    reset(['maengel', 'diary']);
    renderDrawer();

    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links.slice(0, 5)).toEqual([
      ...DIREKT,
      'Mängel',
      'Einsatz Tagebuch',
    ]);
    expect(screen.getByText('Favoriten')).toBeInTheDocument();
  });

  it('überspringt unbekannte und nicht sichtbare Favoriten', () => {
    reset(['gibtsNicht', 'users', 'diary']);
    firebaseLoginMock.mockReturnValue({ isAdmin: false, isSignedIn: true });
    renderDrawer();

    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links[DIREKT.length]).toBe('Einsatz Tagebuch');
    expect(screen.queryByText('Users')).toBeNull();
  });

  it('schaltet den Favoriten per Stern um, ohne zu navigieren oder zu schließen', async () => {
    reset([]);
    const user = userEvent.setup();
    const { setIsOpen } = renderDrawer();

    await user.click(screen.getByText('Lageführung'));
    await user.click(
      screen.getByRole('button', { name: 'Ebenen zu den Favoriten hinzufügen' }),
    );

    expect(toggleFavoriteMock).toHaveBeenCalledWith('layers');
    expect(setIsOpen).not.toHaveBeenCalled();
  });

  it('entfernt einen Favoriten direkt im Favoritenblock', async () => {
    reset(['diary']);
    const user = userEvent.setup();
    renderDrawer();

    const button = screen.getByRole('button', {
      name: 'Einsatz Tagebuch aus den Favoriten entfernen',
    });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await user.click(button);
    expect(toggleFavoriteMock).toHaveBeenCalledWith('diary');
  });

  it('hält rechts Platz für den Stern frei, damit er den Text nicht verdeckt', async () => {
    reset(['diary']);
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByText('Lageführung'));
    const inGroup = screen.getByRole('link', { name: 'Ebenen' }).firstElementChild!;
    const inFavorites = screen.getByRole('link', { name: 'Einsatz Tagebuch' })
      .firstElementChild!;
    expect(getComputedStyle(inGroup).paddingRight).toBe('48px');
    expect(getComputedStyle(inFavorites).paddingRight).toBe('48px');
    // Ohne Stern bleibt der normale Abstand.
    const map = screen.getByRole('link', { name: 'Karte' }).firstElementChild!;
    expect(getComputedStyle(map).paddingRight).not.toBe('48px');
  });

  it('zeigt keine Sterne an Karte, Details und Einsätze', () => {
    reset([]);
    renderDrawer();
    expect(
      screen.queryByRole('button', { name: /Karte zu den Favoriten/ }),
    ).toBeNull();
  });

  it('zeigt ohne Anmeldung weder Sterne noch Favoriten', async () => {
    reset(['diary'], false);
    const user = userEvent.setup();
    renderDrawer();

    expect(screen.queryByText('Favoriten')).toBeNull();
    await user.click(screen.getByText('Lageführung'));
    expect(
      screen.queryByRole('button', { name: /zu den Favoriten/ }),
    ).toBeNull();
  });
});
