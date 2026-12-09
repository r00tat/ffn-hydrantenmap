// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// --- Mocks for module-level dependencies -------------------------------------

// Lokale Schreibhelfer kehren sofort zurück. Die wartenden Varianten erfüllen
// sich nie — so verhält sich Firestore offline. Der Dialog darf sie nicht
// benutzen, sonst hinge er.
const addDocMock = vi.fn((..._args: unknown[]) => ({ id: 'new-firecall-id' }));
const setDocMock = vi.fn((..._args: unknown[]) => undefined);
const updateDocMock = vi.fn((..._args: unknown[]) => undefined);
vi.mock('../../lib/firestoreClient', () => ({
  addDocLocal: (...args: unknown[]) => addDocMock(...args),
  setDocLocal: (...args: unknown[]) => setDocMock(...args),
  updateDocLocal: (...args: unknown[]) => updateDocMock(...args),
  addDoc: () => new Promise<never>(() => {}),
  setDoc: () => new Promise<never>(() => {}),
}));

const selectFirecallMock = vi.fn();

vi.mock('firebase/firestore', () => ({
  arrayRemove: vi.fn(),
  arrayUnion: vi.fn((...values: unknown[]) => ({ __arrayUnion: values })),
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({})),
}));

vi.mock('../firebase/firebase', () => ({ firestore: {} }));

const getBlaulichtSmsAlarmsMock = vi.fn(
  async (..._args: unknown[]): Promise<unknown[]> => [],
);
const getFirecallsByAlarmIdsMock = vi.fn(
  async (
    ..._args: unknown[]
  ): Promise<
    Record<
      string,
      { id: string; name: string; group?: string; alarmIds?: string[] }
    >
  > => ({}),
);
vi.mock('../../app/blaulicht-sms/actions', () => ({
  getBlaulichtSmsAlarms: (...args: unknown[]) =>
    getBlaulichtSmsAlarmsMock(...args),
  getFirecallsByAlarmIds: (...args: unknown[]) =>
    getFirecallsByAlarmIdsMock(...args),
}));

const getGroupsWithConfigMock = vi.fn(
  async (..._args: unknown[]): Promise<string[]> => [],
);
vi.mock('../../app/blaulicht-sms/credentialsActions', () => ({
  getGroupsWithBlaulichtsmsConfig: (...args: unknown[]) =>
    getGroupsWithConfigMock(...args),
}));

const onlineState = vi.hoisted(() => ({ value: true }));
vi.mock('../../hooks/useOnline', () => ({ default: () => onlineState.value }));

const showSnackbarMock = vi.fn();
vi.mock('../providers/SnackbarProvider', () => ({
  useSnackbar: () => showSnackbarMock,
}));

vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({
    email: 'test@example.com',
    myGroups: [{ id: 'ffnd', name: 'FF Neusiedl' }],
  }),
}));

vi.mock('../../hooks/useFirecall', () => ({
  useFirecallSelect: () => selectFirecallMock,
}));

vi.mock('../inputs/FileUploader', () => ({ default: () => null }));
vi.mock('../inputs/AttachmentGallery', () => ({ default: () => null }));
vi.mock('../inputs/AutoSnapshotIntervalSelect', () => ({ default: () => null }));

import EinsatzDialog, { DUPLICATE_CHECK_TIMEOUT_MS } from './EinsatzDialog';

const ALARM_ID = 'alarm-1';

const einsatzFromAlarm = {
  name: 'G1 Ölspur Neusiedl am See',
  group: 'ffnd',
  fw: 'Neusiedl am See',
  date: '2026-07-27T12:49:32.000Z',
  description: 'Neusiedl am See/SA2/G1/Ölspur/Neusiedl am See/Am Tabor/7',
  blaulichtSmsAlarmId: ALARM_ID,
  blaulichtSmsAlarmIds: [ALARM_ID],
  deleted: false,
};

describe('EinsatzDialog duplicate check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addDocMock.mockReturnValue({ id: 'new-firecall-id' });
    getBlaulichtSmsAlarmsMock.mockResolvedValue([]);
    getFirecallsByAlarmIdsMock.mockResolvedValue({});
  });

  const clickSave = async () => {
    const user = userEvent.setup();
    const saveButton = await screen.findByRole('button', {
      name: /hinzufügen|speichern|aktualisieren/i,
    });
    await user.click(saveButton);
    return user;
  };

  it('saves directly when no other firecall is linked to the alarm', async () => {
    const onClose = vi.fn();
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={onClose} />);

    await clickSave();

    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    expect(getFirecallsByAlarmIdsMock).toHaveBeenCalledWith([ALARM_ID]);
    expect(
      screen.queryByText(/existiert bereits/i),
    ).not.toBeInTheDocument();
  });

  it('warns instead of saving when a firecall already exists for the alarm', async () => {
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      [ALARM_ID]: { id: 'existing-id', name: 'G1 Ölspur Neusiedl am See' },
    });
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

    await clickSave();

    expect(
      await screen.findByText(/Einsatz existiert bereits/i),
    ).toBeInTheDocument();
    // The existing Einsatz is named so the user can recognise it.
    expect(
      screen.getAllByText(/G1 Ölspur Neusiedl am See/).length,
    ).toBeGreaterThan(0);
    expect(addDocMock).not.toHaveBeenCalled();
  });

  it('creates the firecall anyway once the warning is confirmed', async () => {
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      [ALARM_ID]: { id: 'existing-id', name: 'Bestehender Einsatz' },
    });
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

    const user = await clickSave();
    await screen.findByText(/Einsatz existiert bereits/i);

    await user.click(screen.getByRole('button', { name: /trotzdem anlegen/i }));

    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
  });

  it('does not create the firecall when the warning is cancelled', async () => {
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      [ALARM_ID]: { id: 'existing-id', name: 'Bestehender Einsatz' },
    });
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

    const user = await clickSave();
    await screen.findByText(/Einsatz existiert bereits/i);

    await user.click(screen.getByRole('button', { name: /abbrechen/i }));

    await waitFor(() =>
      expect(screen.queryByText(/Einsatz existiert bereits/i)).not.toBeInTheDocument(),
    );
    expect(addDocMock).not.toHaveBeenCalled();
  });

  it('writes deleted: false so the new firecall is visible in the overview', async () => {
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

    await clickSave();

    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    const payload = addDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.deleted).toBe(false);
  });

  it('saves anyway when the duplicate check fails', async () => {
    getFirecallsByAlarmIdsMock.mockRejectedValue(new Error('offline'));
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

    await clickSave();

    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    expect(showSnackbarMock).toHaveBeenCalledWith(
      expect.stringContaining('Prüfung'),
      'warning',
    );
  });

  it('saves anyway when the duplicate check hangs', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      getFirecallsByAlarmIdsMock.mockReturnValue(new Promise(() => {}));
      render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={vi.fn()} />);

      await clickSave();
      expect(addDocMock).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(DUPLICATE_CHECK_TIMEOUT_MS);
      });

      await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
      expect(showSnackbarMock).toHaveBeenCalledWith(
        expect.stringContaining('Prüfung'),
        'warning',
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EinsatzDialog offline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addDocMock.mockReturnValue({ id: 'local-firecall-id' });
    getBlaulichtSmsAlarmsMock.mockResolvedValue([]);
  });

  it('closes and selects the new firecall although the server never confirms', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <EinsatzDialog
        einsatz={{ name: 'Offline-Einsatz', group: 'ffnd', deleted: false }}
        onClose={onClose}
      />,
    );

    await user.click(
      await screen.findByRole('button', { name: /hinzufügen|speichern/i }),
    );

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(selectFirecallMock).toHaveBeenCalledWith('local-firecall-id');
  });

  it('closes after editing an existing firecall without waiting for the server', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <EinsatzDialog
        einsatz={{ id: 'fc-1', name: 'Bestand', group: 'ffnd', deleted: false }}
        onClose={onClose}
      />,
    );

    await user.click(
      await screen.findByRole('button', { name: /aktualisieren|speichern/i }),
    );

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(setDocMock).toHaveBeenCalledTimes(1);
  });
});

describe('EinsatzDialog without connection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onlineState.value = false;
    addDocMock.mockReturnValue({ id: 'local-firecall-id' });
    getBlaulichtSmsAlarmsMock.mockResolvedValue([]);
    getFirecallsByAlarmIdsMock.mockResolvedValue({});
  });

  afterEach(() => {
    onlineState.value = true;
  });

  it('skips the BlaulichtSMS import and says so', async () => {
    render(<EinsatzDialog onClose={vi.fn()} />);

    expect(
      await screen.findByText(/Blaulicht-SMS-Alarme können nicht geladen werden/),
    ).toBeInTheDocument();
    expect(getGroupsWithConfigMock).not.toHaveBeenCalled();
    expect(getBlaulichtSmsAlarmsMock).not.toHaveBeenCalled();
  });

  it('skips the duplicate check and saves with a hint', async () => {
    const onClose = vi.fn();
    render(<EinsatzDialog einsatz={einsatzFromAlarm} onClose={onClose} />);

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: /hinzufügen|speichern/i }),
    );

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(getFirecallsByAlarmIdsMock).not.toHaveBeenCalled();
    expect(addDocMock).toHaveBeenCalledTimes(1);
    expect(showSnackbarMock).toHaveBeenCalledWith(
      expect.stringContaining('übersprungen'),
      'info',
    );
  });
});

describe('EinsatzDialog Art', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addDocMock.mockReturnValue({ id: 'new-firecall-id' });
    getBlaulichtSmsAlarmsMock.mockResolvedValue([]);
    getFirecallsByAlarmIdsMock.mockResolvedValue({});
  });

  const clickSave = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', {
        name: /hinzufügen|speichern|aktualisieren/i,
      }),
    );
  };

  it('defaults to Einsatz and saves art einsatz for a new firecall', async () => {
    const user = userEvent.setup();
    render(<EinsatzDialog onClose={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Art' })).toHaveTextContent(
      'Einsatz',
    );
    await clickSave(user);
    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    const payload = addDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.art).toBe('einsatz');
  });

  it('saves art uebung when selected', async () => {
    const user = userEvent.setup();
    render(<EinsatzDialog onClose={vi.fn()} />);
    await user.click(screen.getByRole('combobox', { name: 'Art' }));
    await user.click(await screen.findByRole('option', { name: 'Übung' }));
    await clickSave(user);
    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    const payload = addDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.art).toBe('uebung');
  });

  it('prefills the stored art when editing', async () => {
    render(
      <EinsatzDialog
        einsatz={{ ...einsatzFromAlarm, id: 'fc-1', art: 'sonstiges' }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Art' })).toHaveTextContent(
      'Sonstiges',
    );
  });
});

function makeAlarm(
  alarmId: string,
  alarmText: string,
  alarmDate: string,
) {
  return {
    alarmId,
    alarmText,
    alarmDate,
    geolocation: null,
    coordinates: null,
    recipients: [],
  };
}

const SIRENE = makeAlarm(
  'sirene',
  'Neusiedl am See/Sirene/B3/Gebäudebrand/Weiden am See/Neustift/1',
  '2026-12-07T02:40:20.000Z',
);
const SA6 = makeAlarm(
  'sa6',
  'Neusiedl am See/SA6/B3/Gebäudebrand/Weiden am See/Neustift/1',
  '2026-12-07T02:41:30.000Z',
);
const OLDER = makeAlarm(
  'older',
  'Neusiedl am See/SA1/T1/Fahrzeugbergung/Neusiedl am See/Wiener Straße/1',
  '2026-12-06T10:00:00.000Z',
);

describe('EinsatzDialog related alarms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onlineState.value = true;
    addDocMock.mockReturnValue({ id: 'new-firecall-id' });
    getGroupsWithConfigMock.mockResolvedValue(['ffnd']);
    getBlaulichtSmsAlarmsMock.mockResolvedValue([OLDER, SIRENE, SA6]);
    getFirecallsByAlarmIdsMock.mockResolvedValue({});
  });

  afterEach(() => {
    getGroupsWithConfigMock.mockResolvedValue([]);
  });

  it('preselects the newest alarm together with its related alarms', async () => {
    const user = userEvent.setup();
    render(<EinsatzDialog onClose={vi.fn()} />);

    await waitFor(() =>
      expect(getFirecallsByAlarmIdsMock).toHaveBeenCalledWith(['sirene', 'sa6']),
    );
    await waitFor(() =>
      expect(document.getElementById('name')).toHaveValue(
        'B3 Gebäudebrand Weiden am See',
      ),
    );

    await user.click(
      screen.getByRole('button', { name: /hinzufügen|speichern/i }),
    );
    await waitFor(() => expect(addDocMock).toHaveBeenCalledTimes(1));
    const payload = addDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.blaulichtSmsAlarmIds).toEqual(['sirene', 'sa6']);
    expect(payload.date).toBe('2026-12-07T02:40:20.000Z');
  });

  it('extends a preselected alarm (BlaulichtSMS page) with its related alarms', async () => {
    render(
      <EinsatzDialog
        einsatz={{
          name: 'B3 Gebäudebrand Weiden am See',
          group: 'ffnd',
          deleted: false,
          blaulichtSmsAlarmId: 'sa6',
          blaulichtSmsAlarmIds: ['sa6'],
        }}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(getFirecallsByAlarmIdsMock).toHaveBeenCalledWith(['sirene', 'sa6']),
    );
  });

  it('offers to add the alarm to an existing firecall instead of creating one', async () => {
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      sirene: {
        id: 'fc-existing',
        name: 'B3 Bestehend',
        group: 'ffnd',
        alarmIds: ['sirene'],
      },
    });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<EinsatzDialog onClose={onClose} />);

    expect(
      await screen.findByText(/gehört vermutlich zum Einsatz „B3 Bestehend“/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Zu „B3 Bestehend“ hinzufügen/ }),
    );

    expect(updateDocMock).toHaveBeenCalledTimes(1);
    const update = updateDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(update.blaulichtSmsAlarmIds).toEqual({
      __arrayUnion: ['sirene', 'sa6'],
    });
    expect(update.updatedBy).toBe('test@example.com');
    expect(selectFirecallMock).toHaveBeenCalledWith('fc-existing');
    expect(addDocMock).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(onClose).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'fc-existing' }),
      ),
    );
  });

  it('keeps the alarms already linked when adding to a legacy firecall', async () => {
    // Alter Einsatz: nur `blaulichtSmsAlarmId`, kein Array. Ohne die bereits
    // verknüpften IDs entstünde ein Array ohne den ursprünglichen Alarm.
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      sirene: {
        id: 'fc-legacy',
        name: 'B3 Alt',
        group: 'ffnd',
        alarmIds: ['sirene'],
      },
    });
    const user = userEvent.setup();
    render(<EinsatzDialog onClose={vi.fn()} />);
    await user.click(
      await screen.findByRole('button', { name: /Zu „B3 Alt“ hinzufügen/ }),
    );
    const update = updateDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(update.blaulichtSmsAlarmIds).toEqual({
      __arrayUnion: ['sirene', 'sa6'],
    });
  });

  it('does not offer a related firecall of another group', async () => {
    getFirecallsByAlarmIdsMock.mockResolvedValue({
      sirene: {
        id: 'fc-foreign',
        name: 'B3 Fremd',
        group: 'ffxy',
        alarmIds: ['sirene'],
      },
    });
    render(<EinsatzDialog onClose={vi.fn()} />);
    await waitFor(() =>
      expect(getFirecallsByAlarmIdsMock).toHaveBeenCalledWith(['sirene', 'sa6']),
    );
    await waitFor(() =>
      expect(document.getElementById('name')).toHaveValue(
        'B3 Gebäudebrand Weiden am See',
      ),
    );
    expect(screen.queryByText(/B3 Fremd/)).toBeNull();
  });

  it('keeps edited fields when the alarms are loaded again', async () => {
    const user = userEvent.setup();
    const draft = {
      name: 'B3 Gebäudebrand Weiden am See',
      group: 'ffnd',
      deleted: false,
      blaulichtSmsAlarmId: 'sa6',
      blaulichtSmsAlarmIds: ['sa6'],
    };
    const view = render(<EinsatzDialog einsatz={draft} onClose={vi.fn()} />);
    await waitFor(() =>
      expect(getFirecallsByAlarmIdsMock).toHaveBeenCalledWith(['sirene', 'sa6']),
    );
    const name = document.getElementById('name') as HTMLInputElement;
    await user.clear(name);
    await user.type(name, 'Mein Name');

    // Kurzer Netzaussetzer: Die Gruppen mit Zugangsdaten werden neu geladen,
    // die Alarme ebenfalls.
    getGroupsWithConfigMock.mockResolvedValue(['ffnd']);
    onlineState.value = false;
    view.rerender(<EinsatzDialog einsatz={{ ...draft }} onClose={vi.fn()} />);
    onlineState.value = true;
    view.rerender(<EinsatzDialog einsatz={{ ...draft }} onClose={vi.fn()} />);
    await waitFor(() =>
      expect(getBlaulichtSmsAlarmsMock).toHaveBeenCalledTimes(2),
    );
    expect(document.getElementById('name')).toHaveValue('Mein Name');
  });

  it('does not check for related firecalls when editing an existing firecall', async () => {
    render(
      <EinsatzDialog
        einsatz={{
          id: 'fc-1',
          name: 'Bestand',
          group: 'ffnd',
          deleted: false,
          blaulichtSmsAlarmIds: ['sirene'],
        }}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => expect(getBlaulichtSmsAlarmsMock).toHaveBeenCalled());
    expect(getFirecallsByAlarmIdsMock).not.toHaveBeenCalled();
  });
});
