import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../components/firebase/firebase', () => ({ default: {}, firestore: {} }));

const { batches, updateDocLocal, commitBatchLocal } = vi.hoisted(() => ({
  batches: [] as { ref: { path: string }; data: Record<string, unknown> }[][],
  updateDocLocal: vi.fn(),
  commitBatchLocal: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  writeBatch: () => {
    const updates: { ref: { path: string }; data: Record<string, unknown> }[] = [];
    batches.push(updates);
    return {
      update: (ref: { path: string }, data: Record<string, unknown>) => updates.push({ ref, data }),
    };
  },
}));
vi.mock('../../lib/firestoreClient', () => ({ updateDocLocal, commitBatchLocal }));

import type { CrewAssignment } from '../../components/firebase/firestore';
import {
  applyAssignmentChanges,
  planAssign,
  planSetVehicle,
  UNASSIGNED,
  writeAssignment,
} from './crewWrites';

function person(id: string, over: Partial<CrewAssignment> = {}): CrewAssignment {
  return {
    id,
    recipientId: `r-${id}`,
    name: `Person ${id}`,
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    ...over,
  };
}

const rlf = { id: 'v1', name: 'RLF' };

beforeEach(() => {
  vi.clearAllMocks();
  commitBatchLocal.mockResolvedValue(true);
  batches.length = 0;
});

describe('planAssign', () => {
  it('teilt mit Funktion ein', () => {
    expect(planAssign('p1', rlf, 'Maschinist')).toEqual({
      id: 'p1',
      change: { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' },
    });
  });

  it('nimmt ohne Funktion die Vorgabe', () => {
    expect(planAssign('p1', rlf, undefined).change.funktion).toBe('Feuerwehrmann');
  });

  it('nimmt ohne Fahrzeug ab und setzt die Funktion zurück', () => {
    expect(planAssign('p1', undefined, 'Maschinist')).toEqual({ id: 'p1', change: UNASSIGNED });
  });
});

describe('planSetVehicle', () => {
  const crew = [
    person('p1', { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' }),
    person('p2', { vehicleId: 'v1', vehicleName: 'RLF' }),
    person('p3'),
    person('p4', { vehicleId: 'v2', vehicleName: 'TLF', funktion: 'Gruppenkommandant' }),
  ];

  const allShown = ['p1', 'p2', 'p3', 'p4'];

  it('hakt dazu, verschiebt von einem anderen Fahrzeug und nimmt Abgehakte ab', () => {
    expect(planSetVehicle(crew, rlf, ['p1', 'p3', 'p4', 'unbekannt'], allShown)).toEqual([
      { id: 'p2', change: UNASSIGNED },
      { id: 'p3', change: { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Feuerwehrmann' } },
      { id: 'p4', change: { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Gruppenkommandant' } },
    ]);
  });

  it('ändert nichts, wenn die Liste dem Stand entspricht', () => {
    expect(planSetVehicle(crew, rlf, ['p2', 'p1'], allShown)).toEqual([]);
  });

  it('nimmt nur ab, wer in der Liste zu sehen war', () => {
    // p2 sitzt auf dem RLF, fehlte aber in der (gekürzten) Liste des Widgets.
    expect(planSetVehicle(crew, rlf, ['p3'], ['p1', 'p3'])).toEqual([
      { id: 'p1', change: UNASSIGNED },
      { id: 'p3', change: { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Feuerwehrmann' } },
    ]);
  });

  it('nimmt ohne shownIds niemanden ab, setzt aber dazu', () => {
    expect(planSetVehicle(crew, rlf, ['p3'])).toEqual([
      { id: 'p3', change: { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Feuerwehrmann' } },
    ]);
  });
});

describe('applyAssignmentChanges', () => {
  it('schreibt die Änderungen in einem Batch unter dem genannten Einsatz', async () => {
    const { count, confirmed } = applyAssignmentChanges(
      'other-call',
      undefined,
      [planAssign('p1', rlf, 'Maschinist'), planAssign('p2', undefined, undefined)],
      'test@example.com',
    );
    expect(count).toBe(2);
    expect(commitBatchLocal).toHaveBeenCalledTimes(1);
    await expect(confirmed).resolves.toBe(true);
    expect(batches[0].map((u) => u.ref.path)).toEqual([
      'call/other-call/crew/p1',
      'call/other-call/crew/p2',
    ]);
    expect(batches[0][0].data).toMatchObject({
      vehicleId: 'v1',
      vehicleName: 'RLF',
      funktion: 'Maschinist',
      updatedBy: 'test@example.com',
    });
  });

  it('lässt mit Stand Änderungen ohne Wirkung weg', () => {
    const current = [person('p1', { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' })];
    expect(
      applyAssignmentChanges('call1', current, [planAssign('p1', rlf, 'Maschinist')], 'x').count,
    ).toBe(0);
    expect(commitBatchLocal).not.toHaveBeenCalled();
  });

  it('meldet die Bestätigung erst, wenn alle Batches bestätigt sind', async () => {
    commitBatchLocal.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const changes = Array.from({ length: 600 }, (_, i) => planAssign(`p${i}`, rlf, undefined));
    await expect(applyAssignmentChanges('call1', undefined, changes, 'x').confirmed).resolves.toBe(
      false,
    );
  });

  it('bestätigt ohne Änderung sofort', async () => {
    await expect(applyAssignmentChanges('call1', [], [], 'x').confirmed).resolves.toBe(true);
  });

  it('teilt mehr als 499 Änderungen auf mehrere Batches auf', () => {
    const changes = Array.from({ length: 600 }, (_, i) => planAssign(`p${i}`, rlf, undefined));
    applyAssignmentChanges('call1', undefined, changes, 'x');
    expect(batches.map((b) => b.length)).toEqual([499, 101]);
  });

  it('schreibt ohne Einsatz nichts', () => {
    expect(applyAssignmentChanges('unknown', undefined, [planAssign('p1', rlf, '')], 'x').count).toBe(0);
    expect(applyAssignmentChanges('', undefined, [planAssign('p1', rlf, '')], 'x').count).toBe(0);
    expect(commitBatchLocal).not.toHaveBeenCalled();
  });
});

describe('writeAssignment', () => {
  it('ändert nur die genannten Felder', () => {
    writeAssignment('call1', 'p1', { funktion: 'Maschinist' }, 'x');
    expect(updateDocLocal).toHaveBeenCalledWith(
      { path: 'call/call1/crew/p1' },
      expect.objectContaining({ funktion: 'Maschinist', updatedBy: 'x' }),
    );
    expect(updateDocLocal.mock.calls[0][1]).not.toHaveProperty('vehicleId');
  });
});
