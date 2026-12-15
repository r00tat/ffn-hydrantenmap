// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Position, ServiceArea } from '../../common/crewProposal/serviceArea';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const { saveMock, findMock, state } = vi.hoisted(() => ({
  saveMock: vi.fn(async (_req: { groupId: string; area: ServiceArea }) => ({ success: true })),
  findMock: vi.fn(),
  state: { area: undefined as ServiceArea | undefined },
}));

const SQUARE: Position[] = [
  { lat: 47.96, lng: 16.82 },
  { lat: 47.96, lng: 16.88 },
  { lat: 47.93, lng: 16.88 },
  { lat: 47.93, lng: 16.82 },
];

vi.mock('../../app/groups/serviceAreaActions', () => ({
  saveGroupServiceArea: (req: { groupId: string; area: ServiceArea }) => saveMock(req),
  findMunicipalityBoundaries: (req: unknown) => findMock(req),
}));
vi.mock('../../hooks/useGroupFeuerwehrName', () => ({ default: () => 'Musterdorf' }));
vi.mock('../../hooks/useGroupServiceArea', () => ({ default: () => state.area }));
vi.mock('../../hooks/useFahrtenbuchGroupStandort', () => ({
  default: () => ({ standort: { lat: 47.9484, lng: 16.8484 }, configured: true }),
}));
// Die Karte steht hier nicht im Test: Der Ersatz „zeichnet" ein Quadrat.
vi.mock('next/dynamic', () => ({
  default:
    () =>
    ({ onConfirm }: { onConfirm: (points: Position[]) => void }) => (
      <button onClick={() => onConfirm(SQUARE)}>Quadrat zeichnen</button>
    ),
}));

const { default: ServiceAreaSettings } = await import('./ServiceAreaSettings');

const saved = () => saveMock.mock.calls.at(-1)![0];

beforeEach(() => {
  vi.clearAllMocks();
  state.area = undefined;
});

describe('ServiceAreaSettings', () => {
  it('zeigt ohne Gebiet den Umkreis mit der Vorgabe', () => {
    render(<ServiceAreaSettings groupId="g1" />);
    expect(screen.getByText(/Umkreis von 4 km/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Einsatzgebiet speichern' })).toBeDisabled();
  });

  it('speichert einen geänderten Umkreis in Metern', async () => {
    render(<ServiceAreaSettings groupId="g1" />);
    fireEvent.change(screen.getByLabelText('Umkreis um das Feuerwehrhaus'), {
      target: { value: '6,5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Einsatzgebiet speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(saved()).toEqual({ groupId: 'g1', area: { polygon: undefined, radiusM: 6500 } });
  });

  it('lehnt einen ungültigen Umkreis ab', () => {
    render(<ServiceAreaSettings groupId="g1" />);
    fireEvent.change(screen.getByLabelText('Umkreis um das Feuerwehrhaus'), {
      target: { value: '0' },
    });
    expect(screen.getByText('Zwischen 0 und 100 km.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Einsatzgebiet speichern' })).toBeDisabled();
  });

  it('speichert ein auf der Karte gezeichnetes Gebiet sofort', async () => {
    render(<ServiceAreaSettings groupId="g1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Auf Karte zeichnen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quadrat zeichnen' }));
    expect(screen.getByText('Gebiet gezeichnet (4 Eckpunkte).')).toBeInTheDocument();
    // Ohne „Einsatzgebiet speichern“: Wer auf der Karte bestätigt, hat gespeichert.
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    expect(saved().area).toEqual({ polygon: SQUARE, radiusM: 4000 });
  });

  it('löscht ein gespeichertes Gebiet', async () => {
    state.area = { polygon: SQUARE, radiusM: 3000 };
    render(<ServiceAreaSettings groupId="g1" />);
    expect(screen.getByText('Gebiet gezeichnet (4 Eckpunkte).')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gebiet löschen' }));
    expect(screen.getByText(/Umkreis von 3 km/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Einsatzgebiet speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(saved().area).toEqual({ polygon: undefined, radiusM: 3000 });
  });

  it('übernimmt die Gemeindegrenze aus OpenStreetMap und öffnet die Karte', async () => {
    findMock.mockResolvedValue({
      success: true,
      candidates: [{ name: 'Musterdorf, Österreich', kind: 'administrative', polygon: SQUARE }],
    });
    render(<ServiceAreaSettings groupId="g1" />);
    expect(screen.getByLabelText('Gemeinde')).toHaveValue('Musterdorf');
    fireEvent.click(screen.getByRole('button', { name: 'In OSM suchen' }));
    await waitFor(() =>
      expect(findMock).toHaveBeenCalledWith({ groupId: 'g1', query: 'Musterdorf' }),
    );
    fireEvent.click(await screen.findByText('Musterdorf, Österreich'));
    expect(screen.getByText('Gebiet gezeichnet (4 Eckpunkte).')).toBeInTheDocument();
    // Die Karte ist offen (hier der Ersatz) — zum Prüfen und Nachbessern.
    expect(screen.getByRole('button', { name: 'Quadrat zeichnen' })).toBeInTheDocument();
  });

  it('meldet, wenn OpenStreetMap nichts findet', async () => {
    findMock.mockResolvedValue({ success: true, candidates: [] });
    render(<ServiceAreaSettings groupId="g1" />);
    fireEvent.click(screen.getByRole('button', { name: 'In OSM suchen' }));
    expect(await screen.findByText('Keine Gemeindegrenze gefunden.')).toBeInTheDocument();
  });
});
