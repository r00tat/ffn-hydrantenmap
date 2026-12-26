// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { AtemschutzTrupp } from '../../common/atemschutz';
import TruppCard from './TruppCard';

function trupp(over: Partial<AtemschutzTrupp> = {}): AtemschutzTrupp {
  return {
    id: 't1',
    truppKey: 'k1',
    laufendeNummer: 1,
    feuerwehr: 'Neusiedl am See',
    mitglieder: ['Anna Beispiel', 'Bernd Beispiel', 'Clara Beispiel'],
    status: 'bereit',
    bereitSeit: '2026-08-29T10:00:00.000Z',
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
    ...over,
  };
}

function render(t: AtemschutzTrupp, canWrite = true, istAktuell = true) {
  renderWithIntl(
    <TruppCard
      trupp={t}
      canWrite={canWrite}
      istAktuell={istAktuell}
      onZuteilen={vi.fn()}
      onHandover={vi.fn()}
      onRueckkehr={vi.fn()}
      onWiederBereit={vi.fn()}
      onAbmelden={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
}

describe('TruppCard', () => {
  it('zeigt einsatzbereit Zuteilen und Abmelden', () => {
    render(trupp({ status: 'bereit' }));
    expect(screen.getByRole('button', { name: 'Einer Einheit zuteilen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trupp abmelden' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Einsatz beenden' })).toBeNull();
  });

  it('zeigt im Einsatz nur „Einsatz beenden“ — nicht Abmelden', () => {
    // Ein Trupp, der draußen ist, muss erst zurückkommen.
    render(trupp({ status: 'imEinsatz', entsendetAn: 'GRKDT Huber' }));
    expect(screen.getByRole('button', { name: 'Einsatz beenden' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trupp abmelden' })).toBeNull();
  });

  it('weist einen von der Überwachung übergebenen Trupp aus', () => {
    // Der Gruppenkommandant hat die Zeitkontrolle beendet; ab hier ist der
    // Trupp Sache des Sammelplatzes.
    render(
      trupp({
        status: 'zurueck',
        rueckkehrZeit: '2026-08-29T11:00:00.000Z',
        ueberwachungSeit: '2026-08-29T10:20:00.000Z',
        ueberwachungBis: '2026-08-29T11:20:00.000Z',
      }),
    );
    expect(
      screen.getByText(/Von der Atemschutzüberwachung übergeben/),
    ).toBeInTheDocument();
  });

  it('zeigt nach dem Einsatz „Wieder einsatzbereit“', () => {
    render(trupp({ status: 'zurueck' }));
    expect(
      screen.getByRole('button', { name: 'Wieder einsatzbereit' }),
    ).toBeInTheDocument();
  });

  it('zeigt bei einem abgemeldeten Trupp keine Aktion', () => {
    render(trupp({ status: 'abgemeldet' }));
    expect(screen.queryByRole('button', { name: 'Einer Einheit zuteilen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Einsatz beenden' })).toBeNull();
  });

  it('blendet ohne Schreibrecht alle Aktionen aus', () => {
    render(trupp({ status: 'bereit' }), false);
    expect(screen.queryByRole('button', { name: 'Einer Einheit zuteilen' })).toBeNull();
  });

  it('weist die zweite Bereitstellung aus', () => {
    render(trupp({ laufendeNummer: 3 }));
    expect(screen.getByText('3. Einsatz')).toBeInTheDocument();
  });

  it('nennt bei der ersten Bereitstellung keine laufende Nummer', () => {
    render(trupp({ laufendeNummer: 1 }));
    expect(screen.queryByText('1. Einsatz')).toBeNull();
  });

  it('zeigt die Truppmitglieder', () => {
    render(trupp());
    expect(
      screen.getByText('Anna Beispiel · Bernd Beispiel · Clara Beispiel'),
    ).toBeInTheDocument();
  });

  it('nennt die Feuerwehr vor dem Truppnamen', () => {
    // „Trupp 1" gibt es am Sammelplatz mehrfach — die Wehr gehört davor.
    render(trupp({ truppName: 'Trupp 1' }));
    expect(
      screen.getByRole('heading', { name: 'Neusiedl am See Trupp 1' }),
    ).toBeInTheDocument();
  });

  it('nennt ohne Truppnamen nur die Feuerwehr', () => {
    render(trupp({ truppName: undefined }));
    expect(
      screen.getByRole('heading', { name: 'Neusiedl am See' }),
    ).toBeInTheDocument();
  });

  it('bietet an einer älteren Bereitstellung keine Aktion an', () => {
    // Der gemeldete Fall: Der Trupp ist längst abgemeldet, die ältere Zeile im
    // Protokoll bot trotzdem weiter „Abmelden" an.
    render(trupp({ status: 'zurueck' }), true, false);
    expect(screen.queryByRole('button', { name: 'Trupp abmelden' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Wieder einsatzbereit' }),
    ).toBeNull();
  });
});

describe('TruppCard: zugeteilt', () => {
  const zugeteilt = () =>
    trupp({
      status: 'zugeteilt',
      entsendetAn: 'LFA',
      uebergabeZeit: '2026-09-03T08:10:00.000Z',
      druckUebergabe: 300,
    });

  it('takes an assigned team back or dismisses it, but never sends it in', () => {
    render(zugeteilt());
    expect(screen.getByText('Einsatzbereit')).toBeInTheDocument();
    const names = screen.getAllByRole('button').map((b) => b.textContent).filter(Boolean);
    expect(names).toEqual(['An den ASSP übergeben', 'Trupp abmelden']);
  });

  it('shows a pause as its own status', () => {
    const zeitpunkt = '2026-09-03T08:20:00.000Z';
    render(trupp({ status: 'imEinsatz', abfragen: [{ zeitpunkt, pause: 'start' }] as AtemschutzTrupp['abfragen'] }));
    expect(screen.getByText('Pause')).toBeInTheDocument();
  });

  it('nennt beim zugeteilten Trupp Einheit, Übergabezeit und Druck', () => {
    render(zugeteilt());
    expect(screen.getByText(/Zugeteilt an/)).toBeInTheDocument();
    expect(screen.getByText(/LFA/)).toBeInTheDocument();
    expect(screen.getByText(/300 bar/)).toBeInTheDocument();
  });
});
