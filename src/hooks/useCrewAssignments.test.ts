// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock firebase modules before importing
vi.mock('../components/firebase/firebase', () => ({
  default: {},
  firestore: { type: 'mock-firestore' },
}));

const mockGetDocsResult = {
  docs: [] as { id?: string; data: () => Record<string, unknown> }[],
};

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((...args: unknown[]) => ({
    path: args.filter((a) => typeof a === 'string').join('/'),
    id: args[args.length - 1] || 'mock-id',
  })),
  getDocs: vi.fn(() => Promise.resolve(mockGetDocsResult)),
  collection: vi.fn((...args: unknown[]) => ({
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  query: vi.fn((col: unknown) => col),
  writeBatch: vi.fn(() => {
    const updates: { ref: { path: string }; data: Record<string, unknown> }[] = [];
    const batch = {
      updates,
      update: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
        updates.push({ ref, data });
        return batch;
      }),
    };
    return batch;
  }),
}));

// Lokale Helfer kehren sofort zurück, ohne Server-Bestätigung.
vi.mock('../lib/firestoreClient', () => ({
  addDocLocal: vi.fn(() => ({ id: 'new-doc-id' })),
  updateDocLocal: vi.fn(() => undefined),
  deleteDocLocal: vi.fn(() => undefined),
  commitBatchLocal: vi.fn(() => undefined),
}));

// Mock the hooks that useCrewAssignments depends on
const mockCrewAssignments: { recipientId: string; name: string }[] = [];
vi.mock('./useFirebaseCollection', () => ({
  default: vi.fn(() => mockCrewAssignments),
}));

vi.mock('./useFirecall', () => ({
  useFirecallId: vi.fn(() => 'test-firecall-id'),
}));

vi.mock('./useFirebaseLogin', () => ({
  default: vi.fn(() => ({ email: 'test@example.com' })),
}));

import useCrewAssignments, {
  type BlaulichtSmsRecipient,
} from './useCrewAssignments';
import {
  addDocLocal,
  updateDocLocal,
  deleteDocLocal,
  commitBatchLocal,
} from '../lib/firestoreClient';

const mockAddDoc = addDocLocal as unknown as ReturnType<typeof vi.fn>;
const mockUpdateDoc = updateDocLocal as unknown as ReturnType<typeof vi.fn>;
const mockDeleteDoc = deleteDocLocal as unknown as ReturnType<typeof vi.fn>;
const mockCommitBatch = commitBatchLocal as unknown as ReturnType<typeof vi.fn>;

describe('useCrewAssignments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCrewAssignments.length = 0;
    mockGetDocsResult.docs = [];
  });

  describe('syncFromAlarms', () => {
    const makeAlarm = (
      alarmId: string,
      recipients: BlaulichtSmsRecipient[],
    ) =>
      ({
        alarmId,
        recipients,
      }) as unknown as import('../app/blaulicht-sms/actions').BlaulichtSmsAlarm;

    it('creates docs for new yes recipients with source alarm', async () => {
      const alarm = makeAlarm('alarm1', [
        { id: 'r1', name: 'Alice', participation: 'yes' },
        { id: 'r2', name: 'Bob', participation: 'yes' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm]);
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(2);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.objectContaining({ path: expect.stringContaining('crew') }),
        expect.objectContaining({
          recipientId: 'r1',
          name: 'Alice',
          funktion: 'Feuerwehrmann',
          source: 'alarm',
          updatedBy: 'test@example.com',
        }),
      );
    });

    it('stores message and estimated arrival on a new entry', async () => {
      const response = {
        participationMessage: 'Test Nachricht',
        estimatedArrival: '2026-12-18T14:47:14.101Z',
      };
      const alarm = makeAlarm('alarm1', [
        { id: 'r1', name: 'Alice', participation: 'yes', ...response },
      ]);
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm]);
      });
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining(response),
      );
    });

    it('skips recipients with participation other than yes', async () => {
      const alarm = makeAlarm('alarm1', [
        { id: 'r1', name: 'Alice', participation: 'yes' },
        { id: 'r2', name: 'Bob', participation: 'no' },
        { id: 'r3', name: 'Carol', participation: 'pending' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm]);
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ recipientId: 'r1', name: 'Alice' }),
      );
    });

    it('unions yes recipients across multiple alarms and dedupes by id', async () => {
      const alarm1 = makeAlarm('alarm1', [
        { id: 'r1', name: 'Alice', participation: 'yes' },
      ]);
      const alarm2 = makeAlarm('alarm2', [
        { id: 'r1', name: 'Alice', participation: 'yes' },
        { id: 'r2', name: 'Bob', participation: 'yes' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm1, alarm2]);
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(2);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ recipientId: 'r1', name: 'Alice' }),
      );
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ recipientId: 'r2', name: 'Bob' }),
      );
    });

    it('skips recipients that already exist in crew assignments', async () => {
      mockGetDocsResult.docs = [
        { data: () => ({ recipientId: 'r1', name: 'Alice' }) },
      ];
      const alarm = makeAlarm('alarm1', [
        { id: 'r1', name: 'Alice', participation: 'yes' },
        { id: 'r2', name: 'Bob', participation: 'yes' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm]);
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ recipientId: 'r2', name: 'Bob' }),
      );
    });
    it('legt eine Person aus zwei Alarmen unter verschiedenen IDs nur einmal an', async () => {
      const alarm1 = makeAlarm('alarm1', [
        { id: 'a1-max', name: 'Mustermann Max', participation: 'yes' },
      ]);
      const alarm2 = makeAlarm('alarm2', [
        { id: 'a2-max', name: 'Mustermann Max', participation: 'yes' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm1, alarm2]);
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ recipientId: 'a1-max' }),
      );
    });

    it('löst bestehende Duplikate auf und behält den bearbeiteten Eintrag', async () => {
      mockGetDocsResult.docs = [
        {
          id: 'doc-plain',
          data: () => ({
            recipientId: 'a1-max',
            name: 'Mustermann Max',
            vehicleId: null,
            vehicleName: '',
            funktion: 'Feuerwehrmann',
            source: 'alarm',
          }),
        },
        {
          id: 'doc-edited',
          data: () => ({
            recipientId: 'a2-max',
            name: 'Mustermann Max',
            vehicleId: 'v1',
            vehicleName: 'TLFA',
            funktion: 'Maschinist',
            source: 'alarm',
          }),
        },
      ];
      const alarm1 = makeAlarm('alarm1', [
        { id: 'a1-max', name: 'Mustermann Max', participation: 'yes' },
      ]);
      const alarm2 = makeAlarm('alarm2', [
        { id: 'a2-max', name: 'Mustermann Max', participation: 'yes' },
      ]);

      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.syncFromAlarms([alarm1, alarm2]);
      });

      expect(mockAddDoc).not.toHaveBeenCalled();
      expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
      expect(mockDeleteDoc).toHaveBeenCalledWith(
        expect.objectContaining({ path: expect.stringContaining('doc-plain') }),
      );
    });
  });

  describe('addPersonFromRecipient', () => {
    it('creates a manual-source doc with the real recipient id', async () => {
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.addPersonFromRecipient({
          id: 'r9',
          name: 'Declined Dan',
          participation: 'no',
        });
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.objectContaining({ path: expect.stringContaining('crew') }),
        expect.objectContaining({
          recipientId: 'r9',
          name: 'Declined Dan',
          source: 'manual',
          funktion: 'Feuerwehrmann',
        }),
      );
    });

    it('does not create a duplicate when the recipient already exists', async () => {
      mockGetDocsResult.docs = [
        { data: () => ({ recipientId: 'r9', name: 'Declined Dan' }) },
      ];
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.addPersonFromRecipient({
          id: 'r9',
          name: 'Declined Dan',
          participation: 'no',
        });
      });

      expect(mockAddDoc).not.toHaveBeenCalled();
    });
  });

  describe('addManualPerson', () => {
    it('creates a manual-source doc with a manual- recipient id', async () => {
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        await result.current.addManualPerson('Walk-In Willy');
      });

      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      expect(mockAddDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: 'Walk-In Willy',
          source: 'manual',
          recipientId: expect.stringContaining('manual-'),
        }),
      );
    });
  });

  describe('assignVehicle', () => {
    it('calls updateDoc with correct vehicle data', async () => {
      const { result } = renderHook(() => useCrewAssignments());

      await act(async () => {
        await result.current.assignVehicle('crew-1', 'vehicle-1', 'TLF 4000');
      });

      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      expect(mockUpdateDoc).toHaveBeenCalledWith(
        expect.objectContaining({
          path: expect.stringContaining('crew-1'),
        }),
        expect.objectContaining({
          vehicleId: 'vehicle-1',
          vehicleName: 'TLF 4000',
          updatedBy: 'test@example.com',
        })
      );
    });

    it('supports null vehicleId for unassigning', async () => {
      const { result } = renderHook(() => useCrewAssignments());

      await act(async () => {
        await result.current.assignVehicle('crew-1', null, '');
      });

      expect(mockUpdateDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          vehicleId: null,
          vehicleName: '',
        })
      );
    });
  });

  describe('updateFunktion', () => {
    it('calls updateDoc with funktion', async () => {
      const { result } = renderHook(() => useCrewAssignments());

      await act(async () => {
        await result.current.updateFunktion('crew-1', 'Maschinist');
      });

      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      expect(mockUpdateDoc).toHaveBeenCalledWith(
        expect.objectContaining({
          path: expect.stringContaining('crew-1'),
        }),
        expect.objectContaining({
          funktion: 'Maschinist',
          updatedBy: 'test@example.com',
        })
      );
    });
  });

  describe('updateAssignments', () => {
    it('schreibt alle Änderungen in einem Batch', async () => {
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        result.current.updateAssignments([
          { id: 'a1', change: { vehicleId: 'v1', vehicleName: 'TLFA', funktion: 'Maschinist' } },
          { id: 'a2', change: { vehicleId: null, vehicleName: '', funktion: 'Feuerwehrmann' } },
        ]);
      });
      expect(mockUpdateDoc).not.toHaveBeenCalled();
      expect(mockCommitBatch).toHaveBeenCalledTimes(1);
      const batch = mockCommitBatch.mock.calls[0][0] as {
        updates: { ref: { path: string }; data: Record<string, unknown> }[];
      };
      expect(batch.updates.map((u) => u.ref.path)).toEqual([
        'call/test-firecall-id/crew/a1',
        'call/test-firecall-id/crew/a2',
      ]);
      expect(batch.updates[0].data).toEqual(
        expect.objectContaining({
          vehicleId: 'v1',
          vehicleName: 'TLFA',
          funktion: 'Maschinist',
          updatedBy: 'test@example.com',
        }),
      );
    });

    it('schreibt ohne Änderungen nichts', async () => {
      const { result } = renderHook(() => useCrewAssignments());
      await act(async () => {
        result.current.updateAssignments([]);
      });
      expect(mockCommitBatch).not.toHaveBeenCalled();
    });
  });

  describe('removeAssignment', () => {
    it('calls deleteDoc for the assignment', async () => {
      const { result } = renderHook(() => useCrewAssignments());

      await act(async () => {
        await result.current.removeAssignment('crew-1');
      });

      expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
      expect(mockDeleteDoc).toHaveBeenCalledWith(
        expect.objectContaining({
          path: expect.stringContaining('crew-1'),
        })
      );
    });
  });
});
