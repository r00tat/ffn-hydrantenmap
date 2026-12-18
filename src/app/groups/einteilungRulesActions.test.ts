import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  permissionRequiredMock,
  setMock,
  updateMock,
  commitMock,
  fetchAlarmsMock,
  loadSamplesMock,
} = vi.hoisted(() => ({
  permissionRequiredMock: vi.fn(),
  setMock: vi.fn(async (_groupId: string, _data: unknown, _options?: unknown) => {}),
  updateMock: vi.fn((_path: string, _data: unknown) => {}),
  commitMock: vi.fn(async () => {}),
  fetchAlarmsMock: vi.fn(),
  loadSamplesMock: vi.fn(),
}));

vi.mock('./permissionGuard', () => ({
  actionPermissionRequired: (groupId: string, perm: string) =>
    permissionRequiredMock(groupId, perm),
}));
vi.mock('../../server/groups/einteilungRulesStore', () => ({
  einteilungRulesRef: (groupId: string) => ({
    set: (data: unknown, options?: unknown) => setMock(groupId, data, options),
  }),
  deleteField: () => 'DELETE',
  personDocRef: (groupId: string, personId: string) => `${groupId}/${personId}`,
  loadFirecallCrewSamples: (groupId: string, limit: number) => loadSamplesMock(groupId, limit),
  newBatch: () => ({
    update: (ref: string, data: unknown) => updateMock(ref, data),
    commit: commitMock,
  }),
}));
vi.mock('../../server/blaulichtsms/alarmCache', () => ({
  fetchBlaulichtSmsAlarmsCached: (groupId: string) => fetchAlarmsMock(groupId),
}));

const {
  saveEinteilungRules,
  savePersonQualificationRanks,
  loadBlaulichtSmsQualifications,
  loadFirecallSamples,
  saveDispatchOrders,
  saveHiddenRecipients,
} = await import('./einteilungRulesActions');

beforeEach(() => {
  vi.clearAllMocks();
  permissionRequiredMock.mockResolvedValue({ user: { email: 'admin@example.org' } });
});

describe('saveEinteilungRules', () => {
  it('verlangt personal.manage in der Gruppe', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    const result = await saveEinteilungRules({
      groupId: 'g1',
      rules: { stages: [], vehicles: [] },
    });
    expect(result.success).toBe(false);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    expect(setMock).not.toHaveBeenCalled();
  });

  it('speichert bereinigt', async () => {
    const result = await saveEinteilungRules({
      groupId: 'g1',
      rules: {
        stages: [{ funktion: ' Maschinist ', qualifications: [{ shortForm: 'RLF', rank: 0 }] }],
        vehicles: [{ vehicleName: 'RLFA', positions: [{ funktion: 'Unbekannt' }] }],
      },
    });
    expect(result.success).toBe(true);
    const [groupId, data] = setMock.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(groupId).toBe('g1');
    expect(data).toMatchObject({
      stages: [{ funktion: 'Maschinist', qualifications: [{ shortForm: 'RLF' }] }],
      vehicles: [{ vehicleName: 'RLFA', positions: [] }],
      updatedBy: 'admin@example.org',
    });
  });

  it('lässt die Ausrückeordnungen unberührt', async () => {
    await saveEinteilungRules({
      groupId: 'g1',
      rules: {
        stages: [],
        vehicles: [],
        dispatchOrders: [{ id: 'a', name: 'Alt', levels: [], vehicles: ['RLFA'] }],
      },
    });
    const [, data, options] = setMock.mock.calls[0] as unknown as [string, object, object];
    expect(data).not.toHaveProperty('dispatchOrders');
    expect(options).toEqual({ merge: true });
  });
});

describe('savePersonQualificationRanks', () => {
  it('schreibt die Ränge bereinigt je Person', async () => {
    const result = await savePersonQualificationRanks({
      groupId: 'g1',
      ranks: [{ personId: 'p1', qualifikationRang: { RLF: 1, X: 0 } }],
    });
    expect(result.success).toBe(true);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    expect(updateMock).toHaveBeenCalledWith(
      'g1/p1',
      expect.objectContaining({ qualifikationRang: { RLF: 1 } }),
    );
    expect(commitMock).toHaveBeenCalled();
  });

  it('schreibt Kürzel der Einsatzkarte nur, wenn sie mitkommen, und bereinigt', async () => {
    await savePersonQualificationRanks({
      groupId: 'g1',
      ranks: [
        { personId: 'p1', qualifikationRang: {}, zusatzQualifikationen: [' TEC ', 'TEC', ''] },
        { personId: 'p2', qualifikationRang: {} },
      ],
    });
    expect(updateMock).toHaveBeenCalledWith(
      'g1/p1',
      expect.objectContaining({ zusatzQualifikationen: ['TEC'] }),
    );
    expect(updateMock).toHaveBeenCalledWith(
      'g1/p2',
      expect.not.objectContaining({ zusatzQualifikationen: expect.anything() }),
    );
  });
});

describe('loadBlaulichtSmsQualifications', () => {
  it('liefert bei einem Fehler leer mit Hinweis', async () => {
    fetchAlarmsMock.mockRejectedValue(new Error('not configured'));
    await expect(loadBlaulichtSmsQualifications('g1')).resolves.toEqual({
      catalog: [],
      recipients: [],
      error: 'unavailable',
    });
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
  });
});

describe('loadFirecallSamples', () => {
  it('verlangt personal.manage und liefert die Einsätze', async () => {
    loadSamplesMock.mockResolvedValue([{ firecallId: 'f1' }]);
    await expect(loadFirecallSamples('g1')).resolves.toEqual({ firecalls: [{ firecallId: 'f1' }] });
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    expect(loadSamplesMock).toHaveBeenCalledWith('g1', 20);
  });

  it('liefert bei einem Fehler leer mit Hinweis', async () => {
    loadSamplesMock.mockRejectedValue(new Error('index missing'));
    await expect(loadFirecallSamples('g1')).resolves.toEqual({
      firecalls: [],
      error: 'unavailable',
    });
  });

  it('liest nichts ohne Recht', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    await expect(loadFirecallSamples('g1')).rejects.toThrow('forbidden');
    expect(loadSamplesMock).not.toHaveBeenCalled();
  });
});

describe('saveDispatchOrders', () => {
  it('schreibt nur die bereinigten Ausrückeordnungen, zusammengeführt', async () => {
    const result = await saveDispatchOrders({
      groupId: 'g1',
      dispatchOrders: [{ id: 'a', name: ' B3 ', levels: ['b3'], vehicles: [' RLFA ', 'RLFA'] }],
    });
    expect(result.success).toBe(true);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    const [groupId, data, options] = setMock.mock.calls[0];
    expect(groupId).toBe('g1');
    expect(data).toMatchObject({
      dispatchOrders: [{ id: 'a', name: 'B3', levels: ['B3'], vehicles: ['RLFA'] }],
      vehicleOrder: 'DELETE',
      updatedBy: 'admin@example.org',
    });
    expect(data).not.toHaveProperty('stages');
    expect(options).toEqual({ merge: true });
  });

  it('entfernt die Ausrückeordnungen, wenn keine mehr da ist', async () => {
    await saveDispatchOrders({ groupId: 'g1', dispatchOrders: [] });
    expect(setMock.mock.calls[0][1]).toMatchObject({ dispatchOrders: 'DELETE' });
  });

  it('schreibt nichts ohne Recht', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    const result = await saveDispatchOrders({ groupId: 'g1', dispatchOrders: [] });
    expect(result.success).toBe(false);
    expect(setMock).not.toHaveBeenCalled();
  });
});

describe('saveHiddenRecipients', () => {
  it('verlangt personal.manage in der Gruppe', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    const result = await saveHiddenRecipients({ groupId: 'g1', names: ['Tablet'] });
    expect(result.success).toBe(false);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    expect(setMock).not.toHaveBeenCalled();
  });

  it('speichert die Namen bereinigt und nur dieses Feld', async () => {
    await saveHiddenRecipients({ groupId: 'g1', names: [' Tablet TLFA ', 'tablet tlfa', 'Tablet KDTFA'] });
    const [, data, options] = setMock.mock.calls[0] as unknown as [string, Record<string, unknown>, unknown];
    expect(data.hiddenRecipients).toEqual(['Tablet KDTFA', 'Tablet TLFA']);
    expect(data).not.toHaveProperty('stages');
    expect(options).toEqual({ merge: true });
  });

  it('entfernt das Feld bei einer leeren Liste', async () => {
    await saveHiddenRecipients({ groupId: 'g1', names: [] });
    const [, data] = setMock.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(data.hiddenRecipients).toBe('DELETE');
  });
});
