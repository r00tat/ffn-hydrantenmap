// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { Firecall, FirecallItem, FirecallLocation } from '../firebase/firestore';

vi.mock('../firebase/firebase', () => ({ default: {}, firestore: {}, auth: {} }));

import { PrintBasisdaten, PrintEinsatzorte } from './PrintBasis';

const firecall = {
  id: 'fc1',
  name: 'Zimmerbrand',
  fw: 'Musterdorf',
  date: '2026-09-02T10:00:00',
  eintreffen: '2026-09-02T10:10:00',
  abruecken: '2026-09-02T12:30:00',
  lat: 47.9,
  lng: 16.8,
} as Firecall;

const location = {
  id: 'l1',
  name: 'Keller',
  street: 'Musterstraße',
  number: '1',
  city: 'Musterdorf',
  description: 'Wasser 30 cm',
  info: 'Schlüssel beim Nachbarn',
  auftragsNummer: 'A-17',
  status: 'erledigt',
  vehicles: { v1: 'TLF alt' },
  created: '',
  creator: '',
} as unknown as FirecallLocation;

describe('PrintBasisdaten', () => {
  it('zeigt Zeiten, Dauer und Koordinaten', () => {
    render(<PrintBasisdaten firecall={firecall} items={[]} locations={[]} />);
    expect(screen.getByText('02.09.2026 10:00')).toBeInTheDocument();
    expect(screen.getByText('02.09.2026 10:10')).toBeInTheDocument();
    expect(screen.getByText('02.09.2026 12:30')).toBeInTheDocument();
    expect(screen.getByText('2 h 30 min')).toBeInTheDocument();
    expect(screen.getByText('47.9, 16.8')).toBeInTheDocument();
    expect(screen.queryByText('Einsatz')).not.toBeInTheDocument();
  });

  it('kennzeichnet eine Übung', () => {
    render(<PrintBasisdaten firecall={{ ...firecall, art: 'uebung' }} items={[]} locations={[]} />);
    expect(screen.getByText('Übung')).toBeInTheDocument();
  });

  it('nennt den Ort nur, wenn es einer ist', () => {
    const { unmount } = render(
      <PrintBasisdaten firecall={firecall} items={[]} locations={[location]} />,
    );
    expect(screen.getByText('Musterstraße 1, Musterdorf')).toBeInTheDocument();
    unmount();
    render(
      <PrintBasisdaten
        firecall={firecall}
        items={[]}
        locations={[location, { ...location, id: 'l2' }]}
      />,
    );
    expect(screen.queryByText(/Musterstraße/)).not.toBeInTheDocument();
  });
});

describe('PrintEinsatzorte', () => {
  it('druckt Auftragsnummer, Beschreibung und Information mit', () => {
    render(
      <PrintEinsatzorte
        locations={[location]}
        units={[{ id: 'v1', name: 'TLF', type: 'vehicle' } as FirecallItem]}
      />,
    );
    expect(screen.getByText('Keller')).toBeInTheDocument();
    const notes = screen.getByText(/Wasser 30 cm/);
    expect(notes).toHaveTextContent('Auftrag A-17');
    expect(notes).toHaveTextContent('Schlüssel beim Nachbarn');
  });

  it('ohne Notizen keine zweite Zeile, ohne Orte kein Abschnitt', () => {
    const bare = { ...location, description: '', info: '', auftragsNummer: undefined };
    const { unmount } = render(<PrintEinsatzorte locations={[bare]} units={[]} />);
    expect(screen.getAllByRole('row')).toHaveLength(2);
    unmount();
    const { container } = render(<PrintEinsatzorte locations={[]} units={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
