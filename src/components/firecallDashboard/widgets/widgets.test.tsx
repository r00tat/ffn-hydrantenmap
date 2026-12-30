// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlaulichtSmsAlarm } from '../../../app/blaulicht-sms/actions';
import type { Firecall } from '../../firebase/firestore';
import { renderWithIntl } from '../../../test-utils/intlRender';
import { DashboardProvider } from '../dashboardContext';

const mocks = vi.hoisted(() => ({
  patchFirecall: vi.fn(async () => undefined),
  showSnackbar: vi.fn(),
  updateLocation: vi.fn(async () => undefined),
  addDiaryEntry: vi.fn(async () => undefined),
  locations: [] as unknown[],
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => mocks.showSnackbar }));
vi.mock('../../../hooks/useFirecallLocations', () => ({
  default: () => ({ locations: mocks.locations, updateLocation: mocks.updateLocation }),
}));
vi.mock('../../Einsatzorte/useLocationDiary', () => ({ default: () => mocks.addDiaryEntry }));
vi.mock('../../pages/EinsatzorteWrapper', () => ({ default: () => null }));
vi.mock('../../../app/blaulicht-sms/AlarmCard', () => ({ default: () => null }));

import { countResponses } from './AlarmWidget';
import LocationsWidget from './LocationsWidget';
import TimesWidget, { firecallDuration } from './TimesWidget';

const renderWidget = (
  widget: React.ReactElement,
  firecall: Partial<Firecall> = {},
  canWrite = true,
) =>
  renderWithIntl(
    <DashboardProvider
      value={{
        firecall: { id: 'fc1', name: 'Übung', date: '2026-12-30T10:00:00Z', ...firecall },
        alarms: undefined,
        canWrite,
        patchFirecall: mocks.patchFirecall,
      }}
    >
      {widget}
    </DashboardProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.locations = [];
});

describe('TimesWidget', () => {
  it('records the next missing time with one tap and offers undo', async () => {
    renderWidget(<TimesWidget size="S" />, { eintreffen: '2026-12-30T10:08:00Z' });
    fireEvent.click(screen.getByRole('button', { name: 'Abrücken jetzt' }));
    expect(mocks.patchFirecall).toHaveBeenCalledWith({ abruecken: expect.any(String) });
    await waitFor(() => expect(mocks.showSnackbar).toHaveBeenCalled());
    mocks.showSnackbar.mock.calls[0][2].onClick();
    expect(mocks.patchFirecall).toHaveBeenLastCalledWith({ abruecken: undefined });
  });

  it('only displays without write access', () => {
    renderWidget(<TimesWidget size="M" />, {}, false);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('firecallDuration', () => {
  const firecall = { name: 'x', date: '2026-12-30T10:00:00Z' };
  it('runs until the departure', () => {
    expect(firecallDuration(firecall, Date.parse('2026-12-30T11:05:00Z'))).toBe('1:05');
    const ended = { ...firecall, abruecken: '2026-12-30T12:00:00Z' };
    expect(firecallDuration(ended, Date.parse('2027-01-30T11:05:00Z'))).toBe('2:00');
  });
  it('is unknown for an old firecall that was never closed', () => {
    expect(firecallDuration(firecall, Date.parse('2027-01-02T10:00:00Z'))).toBeUndefined();
  });
});

describe('LocationsWidget', () => {
  it('changes the status in place and notes it in the diary', async () => {
    mocks.locations = [
      { id: 'l1', name: 'Keller', status: 'offen', vehicles: {}, street: '', number: '' },
    ];
    renderWidget(<LocationsWidget size="M" />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Erledigt' }));
    await waitFor(() => expect(mocks.addDiaryEntry).toHaveBeenCalled());
    expect(mocks.updateLocation).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ status: 'erledigt' }),
    );
    expect(mocks.addDiaryEntry).toHaveBeenCalledWith(expect.stringMatching(/^Einsatzort .*: erledigt$/));
  });
});

describe('countResponses', () => {
  it('counts a person of two alarms once, a confirmation wins', () => {
    const recipient = (name: string, participation: string, shortForm = 'ATS') => ({
      name,
      participation,
      functions: [{ shortForm }],
    });
    const alarms = [
      { recipients: [recipient('Person A', 'yes'), recipient('Person B', 'no')] },
      {
        recipients: [
          recipient('Person A', 'yes'),
          recipient('Person B', 'yes', 'GK'),
          recipient('Person C', 'no'),
        ],
      },
    ] as unknown as BlaulichtSmsAlarm[];
    expect(countResponses(alarms)).toEqual({
      yes: 2,
      no: 1,
      functions: [
        ['ATS', 1],
        ['GK', 1],
      ],
    });
  });
});
