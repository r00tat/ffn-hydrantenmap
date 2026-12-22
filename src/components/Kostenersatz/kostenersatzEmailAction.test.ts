import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

// --- Firestore admin mock -------------------------------------------------
const calcGet = vi.fn();
const calcUpdate = vi.fn().mockResolvedValue(undefined);
const configGet = vi.fn();
const ratesGet = vi.fn();

const calcDocRef = { get: calcGet, update: calcUpdate };
const subColl = { doc: vi.fn(() => calcDocRef) };
const firecallDocRef = { collection: vi.fn(() => subColl) };
const firecallColl = { doc: vi.fn(() => firecallDocRef) };
const configColl = { doc: vi.fn(() => ({ get: configGet })) };
const ratesColl = { where: vi.fn(() => ({ get: ratesGet })) };
const groupDocRef = { collection: vi.fn(() => configColl) };
const groupColl = { doc: vi.fn(() => groupDocRef) };

const mockCollection = vi.fn((name: string) => {
  switch (name) {
    case 'kostenersatzConfig':
      return configColl;
    case 'groups':
      return groupColl;
    case 'call':
      return firecallColl;
    case 'kostenersatzRates':
      return ratesColl;
    default:
      return { doc: vi.fn(() => ({ get: vi.fn(), update: vi.fn() })) };
  }
});

vi.mock('../../server/firebase/admin', () => ({
  firestore: { collection: (...args: unknown[]) => mockCollection(...(args as [string])) },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (...values: unknown[]) => ({ __arrayUnion: values }),
  },
}));

vi.mock('../firebase/firestore', () => ({
  FIRECALL_COLLECTION_ID: 'call',
  GROUP_COLLECTION_ID: 'groups',
}));
// Absender und Bankverbindung stehen seit den Gruppen-Stammdaten unter der
// Gruppe; der Guard davor ist in `requireStammdaten.test.ts` eigen getestet.
vi.mock('../../server/groups/requireStammdaten', async () => {
  const actual = await vi.importActual<
    typeof import('../../server/groups/requireStammdaten')
  >('../../server/groups/requireStammdaten');
  return {
    ...actual,
    requireStammdatenForFirecall: async () => ({
      groupId: 'ffnd',
      feuerwehrName: 'Musterdorf',
      stammdaten: {
        absenderName: 'Freiwillige Feuerwehr Musterdorf',
        absenderAdresse: 'Hauptstraße 1',
        absenderKontakt: '',
        kontoinhaber: '',
        iban: 'AT40 3300 0000 0202 0402',
        bic: '',
      },
    }),
  };
});

vi.mock('../../server/groups/stammdatenStore', () => ({
  loadStammdatenLogo: async () => undefined,
}));


const actionAuthMock = vi.fn();
vi.mock('../../app/auth', () => ({
  actionFirecallPermissionRequired: (...args: unknown[]) => actionAuthMock(...args),
}));

const sendMock = vi.fn().mockResolvedValue(undefined);
vi.mock('@googleapis/gmail', () => ({
  gmail: () => ({ users: { messages: { send: sendMock } } }),
}));

vi.mock('../../server/auth/workspace', () => ({
  createWorkspaceAuth: () => ({}),
}));

vi.mock('@react-pdf/renderer', () => ({
  renderToBuffer: vi.fn().mockResolvedValue(Buffer.from('pdf')),
}));

vi.mock('./KostenersatzPdf', () => ({
  default: () => ({}),
}));

import { sendKostenersatzEmailAction } from './kostenersatzEmailAction';

const baseRequest = {
  firecallId: 'fc1',
  calculationId: 'calc1',
  to: 'kunde@example.com',
  cc: [],
  subject: 'Kostenersatz',
  body: 'Rechnung anbei',
};

function draftCalculation() {
  return {
    id: 'calc1',
    status: 'draft',
    rateVersion: 'LGBl_77_2023',
    recipient: { name: 'Max Mustermann', email: 'kunde@example.com' },
    items: [],
    customItems: [],
    totalSum: 100,
    comment: '',
  };
}

describe('sendKostenersatzEmailAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_SERVICE_ACCOUNT = 'sa';
    process.env.EINSATZMAPPE_IMPERSONATION_ACCOUNT = 'me@example.com';
    actionAuthMock.mockResolvedValue({
      session: { user: { id: 'u1', email: 'bearbeiter@example.com' } },
      firecall: { id: 'fc1', name: 'Einsatz 1', date: '2024-01-01', group: 'ffnd' },
    });
    configGet.mockResolvedValue({ exists: false });
    ratesGet.mockResolvedValue({ empty: true, docs: [] });
  });

  it('sends the invoice for a draft calculation (no longer rejected)', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    const result = await sendKostenersatzEmailAction(baseRequest);

    expect(result.success).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('verlangt das Kostenersatz-Recht in der Gruppe des Einsatzes', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    await sendKostenersatzEmailAction(baseRequest);

    expect(actionAuthMock).toHaveBeenCalledWith(
      'fc1',
      'kostenersatz.use',
      'kostenersatz',
    );
  });

  it('sendet nichts, wenn der Guard ablehnt', async () => {
    actionAuthMock.mockRejectedValueOnce(new Error('forbidden'));

    await expect(sendKostenersatzEmailAction(baseRequest)).rejects.toThrow('forbidden');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('marks the calculation as completed (not sent) after sending', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    await sendKostenersatzEmailAction(baseRequest);

    expect(calcUpdate).toHaveBeenCalledTimes(1);
    const update = calcUpdate.mock.calls[0][0];
    expect(update.status).toBe('completed');
    expect(update.emailSentAt).toBeTruthy();
  });

  it('protokolliert Zeitpunkt, Empfänger, CC und Bearbeiter des Versands', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    const result = await sendKostenersatzEmailAction({
      ...baseRequest,
      cc: ['kopie@example.com'],
    });

    const update = calcUpdate.mock.calls[0][0];
    const entry = {
      sentAt: update.emailSentAt,
      to: 'kunde@example.com',
      cc: ['kopie@example.com'],
      sentBy: 'bearbeiter@example.com',
    };
    expect(update.emailVersand).toEqual({ __arrayUnion: [entry] });
    expect(result.versand).toEqual(entry);
  });

  it('lässt CC im Protokoll weg, wenn keine Kopie ging', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    await sendKostenersatzEmailAction(baseRequest);

    const update = calcUpdate.mock.calls[0][0];
    expect(update.emailVersand.__arrayUnion[0]).not.toHaveProperty('cc');
  });

  it('speichert eine geänderte Empfängeradresse am Empfänger', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    const result = await sendKostenersatzEmailAction({
      ...baseRequest,
      to: 'neu@example.com',
    });

    const update = calcUpdate.mock.calls[0][0];
    expect(update['recipient.email']).toBe('neu@example.com');
    expect(result.recipientEmail).toBe('neu@example.com');
  });

  it('lässt den Empfänger unverändert, wenn die Adresse gleich bleibt', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    await sendKostenersatzEmailAction({ ...baseRequest, to: ' Kunde@Example.com ' });

    const update = calcUpdate.mock.calls[0][0];
    expect(update).not.toHaveProperty('recipient.email');
  });

  it('setzt Reply-To nur, wenn eine Absenderadresse hinterlegt ist', async () => {
    calcGet.mockResolvedValue({ exists: true, id: 'calc1', data: () => draftCalculation() });

    await sendKostenersatzEmailAction(baseRequest);

    const raw = Buffer.from(
      sendMock.mock.calls[0][0].requestBody.raw.replace(/-/g, '+').replace(/_/g, '/'),
      'base64',
    ).toString();
    expect(raw).not.toMatch(/Reply-To:/);
  });
});
