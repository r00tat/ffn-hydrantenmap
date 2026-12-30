// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gruppiereTrupps, type AtemschutzTrupp } from '../../../common/atemschutz';
import { renderWithIntl } from '../../../test-utils/intlRender';
import { DashboardProvider, WidgetSlotProvider } from '../dashboardContext';

const NOW = new Date('2026-12-30T10:10:00.000Z');
const team = (over: Partial<AtemschutzTrupp>): AtemschutzTrupp => ({
  id: 't1',
  truppKey: 'k1',
  laufendeNummer: 1,
  truppName: 'Trupp 1',
  feuerwehr: 'Musterdorf',
  mitglieder: [],
  status: 'imEinsatz',
  bereitSeit: '2026-12-30T09:55:00.000Z',
  abmarschZeit: '2026-12-30T10:00:00.000Z',
  uebergabeZeit: '2026-12-30T10:00:00.000Z',
  druckAbmarsch: 300,
  createdAt: '2026-12-30T09:55:00.000Z',
  createdBy: 'u1',
  updatedAt: '2026-12-30T09:55:00.000Z',
  updatedBy: 'u1',
  ...over,
});

const mocks = vi.hoisted(() => ({
  teams: [] as unknown[],
  feature: true,
  openDialog: vi.fn(),
  hints: vi.fn(),
  handlers: {
    onDruckabfrage: vi.fn(),
    onEreignis: vi.fn(),
    onRueckkehr: vi.fn(),
    onEinsatzauftrag: vi.fn(),
    onBereitZumAbmarsch: vi.fn(),
    onAnSammelplatz: vi.fn(),
  },
}));
vi.mock('../../../hooks/useAtemschutzEinsatzdaten', () => ({
  default: () => ({
    trupps: gruppiereTrupps(mocks.teams as AtemschutzTrupp[]),
    truppsSettled: true,
    fromCache: false,
  }),
}));
vi.mock('../../Atemschutz/useTruppDialogs', () => ({
  default: () => ({
    openDialog: mocks.openDialog,
    dialogs: null,
    cardHandlers: () => mocks.handlers,
    vorgabe: undefined,
  }),
}));
vi.mock('../../Atemschutz/UeberwachungCard', () => ({ default: () => <div>card</div> }));
vi.mock('../../Atemschutz/useUeberwachungHinweise', () => ({ default: mocks.hints }));
vi.mock('../../Atemschutz/useReplanWarningsOnReconnect', () => ({ default: () => undefined }));
vi.mock('../../site/OfflineListHint', () => ({ default: () => null }));
vi.mock('../../../hooks/useFeature', () => ({ useFirecallFeature: () => mocks.feature }));
vi.mock('../../../hooks/useFirebaseLogin', () => ({ default: () => ({ uid: 'u1' }) }));
vi.mock('../../../hooks/useTicker', () => ({ default: () => NOW }));

import ScbaWidget from './ScbaWidget';

const renderWidget = (size: 'S' | 'M' | 'L', canWrite = true, expand = vi.fn()) =>
  renderWithIntl(
    <DashboardProvider
      value={{
        firecall: { id: 'fc1', name: 'Übung' },
        alarms: undefined,
        canWrite,
        patchFirecall: vi.fn(),
      }}
    >
      <WidgetSlotProvider value={{ actionsElement: null, expand }}>
        <ScbaWidget size={size} />
      </WidgetSlotProvider>
    </DashboardProvider>,
  );
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.teams = [team({})];
  mocks.feature = true;
  localStorage.clear();
});

describe('ScbaWidget', () => {
  it('records the steps of a deployed team directly', () => {
    renderWidget('S');
    click('Druckabfrage / Status');
    expect(mocks.handlers.onDruckabfrage).toHaveBeenCalled();
    click('Ziel erreicht');
    expect(mocks.handlers.onEreignis).toHaveBeenCalledWith('amZiel');
    click('Rückmarsch');
    expect(mocks.handlers.onEreignis).toHaveBeenCalledWith('rueckzug');
    click('Einsatz beenden');
    expect(mocks.handlers.onRueckkehr).toHaveBeenCalled();
  });

  it('starts a waiting team and adds a new one', () => {
    mocks.teams = [
      team({ status: 'bereit', abmarschZeit: undefined, uebergabeZeit: undefined }),
    ];
    renderWidget('M');
    click('Einsatz starten');
    expect(mocks.handlers.onEinsatzauftrag).toHaveBeenCalled();
    click('Trupp erfassen');
    expect(mocks.openDialog).toHaveBeenCalledWith({ art: 'trupp' });
  });

  it('opens the whole widget to see the other teams', () => {
    mocks.teams = [team({}), team({ id: 't2', truppKey: 'k2', truppName: 'Trupp 2' })];
    const expand = vi.fn();
    renderWidget('S', true, expand);
    click('+ 1 weitere');
    expect(expand).toHaveBeenCalled();
  });

  it('shows the full cards when expanded', () => {
    renderWidget('L');
    expect(screen.getByText('card')).toBeInTheDocument();
  });

  it('only displays without write access', () => {
    renderWidget('M', false);
    expect(screen.getByText(/Trupp 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lets running teams be finished when the module is off, but adds none', () => {
    mocks.feature = false;
    renderWidget('S');
    expect(screen.getByRole('button', { name: 'Einsatz beenden' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trupp erfassen' })).not.toBeInTheDocument();
  });

  it('warns only about teams this user monitors', () => {
    renderWidget('S');
    expect(mocks.hints).toHaveBeenLastCalledWith(
      expect.objectContaining({ trupps: [], settled: false }),
    );
    mocks.teams = [team({ ueberwachungUids: ['u1'] })];
    renderWidget('S');
    expect(mocks.hints).toHaveBeenLastCalledWith(
      expect.objectContaining({ trupps: [expect.objectContaining({ id: 't1' })], settled: true }),
    );
  });
});
