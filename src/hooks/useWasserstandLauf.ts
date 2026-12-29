'use client';

import { deleteField, doc } from 'firebase/firestore';
import { useCallback, useRef, useState } from 'react';
import { auditActionForUpdate } from '../common/auditAction';
import type { LatLngPosition } from '../common/geo';
import { terrainClient } from '../common/terrain/terrainClient';
import type { TerrainLevelId } from '../common/terrain/terrainIndexTypes';
import type {
  FloodProgress,
  FloodSummary,
} from '../common/terrain/terrainTypes';
import {
  AUTO_DETAIL_MAX_M2,
  serialiseWasserBaender,
  wasserstandSignature,
} from '../common/terrain/wasserstand';
import { sameValue, type DocData } from '../common/undoChange';
import { firestore } from '../components/firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  type Wasserstand,
} from '../components/firebase/firestore';
import { updateDocLocal } from '../lib/firestoreClient';
import { cachedDocData } from './cachedDocData';
import { noteDerivedWrite } from './undo/undoStore';
import { useAuditLog } from './useAuditLog';
import useFirebaseLogin from './useFirebaseLogin';
import { useFirecallId } from './useFirecall';

/**
 * Einen Flutlauf anstoßen, verfolgen und das Ergebnis ans Element schreiben.
 *
 * Zwei Stufen, ein Algorithmus: Lauf 1 über die Übersichtsstufe wächst frei und
 * ist nach „Höhenmodell vorladen" offline verfügbar. Bleibt die Fläche unter
 * `AUTO_DETAIL_MAX_M2`, läuft Lauf 2 mit 1 m von selbst hinterher; darüber
 * bleibt er ein Knopf, dessen Aufschrift die Kacheln nennt. Der Regler rechnet
 * **nicht** live — jeder Lauf lädt Kacheln, und das darf im Hochwasserfall am
 * Netz keine Nebenwirkung des Ziehens sein.
 *
 * Geschrieben wird das Ergebnis samt Signatur: es ist das Ergebnis des
 * Elements, und alle in der Lageführung sollen es sehen.
 */

export type LaufPhase = 'idle' | 'running' | 'done' | 'failed' | 'aborted';

export interface LaufState {
  phase: LaufPhase;
  progress?: FloodProgress;
  level?: TerrainLevelId;
  /** Ergebnis des letzten Laufs — auch das leere mit `reason`. */
  summary?: FloodSummary;
  /** `aborted` with `changed`: the element no longer matched the run. */
  error?: string;
}

/**
 * What a run is based on. Surcharge and radius come from the panel and are
 * written along, but a value stored meanwhile by somebody else must not be
 * overwritten either.
 */
const INPUT_FIELDS = [
  'lat',
  'lng',
  'wasserBasisHoehe',
  'wasserZuschlag',
  'wasserRadius',
] as const;

/** Whether the element is still the one the run started from. */
function stillMatches(item: Wasserstand, current: DocData): boolean {
  return (
    current.deleted !== true &&
    INPUT_FIELDS.every((key) => sameValue(item[key], current[key]))
  );
}

export interface WasserstandLauf {
  state: LaufState;
  /** Grober Lauf, danach automatisch fein, wenn die Fläche klein genug ist. */
  start(item: Wasserstand, zuschlag: number, radiusM: number): Promise<void>;
  /** Feinlauf von Hand, wenn die Fläche über der Schwelle lag. */
  refine(item: Wasserstand, zuschlag: number, radiusM: number): Promise<void>;
  abort(): void;
  reset(): void;
}

export default function useWasserstandLauf(): WasserstandLauf {
  const firecallId = useFirecallId();
  const { email } = useFirebaseLogin();
  const logChange = useAuditLog();
  const [state, setState] = useState<LaufState>({ phase: 'idle' });
  const abortRef = useRef<(() => void) | undefined>(undefined);

  /**
   * Writes only what the run has computed. It takes seconds to minutes, and the
   * element from its start would overwrite everything that has happened since:
   * an undo, a deletion, the change of somebody else.
   *
   * @returns false if the result no longer belongs to the element
   */
  const saveResult = useCallback(
    async (item: Wasserstand, result: Partial<Wasserstand>) => {
      const ref = doc(
        firestore,
        FIRECALL_COLLECTION_ID,
        firecallId,
        FIRECALL_ITEMS_COLLECTION_ID,
        '' + item.id
      );
      const previous = await cachedDocData(ref);
      if (!previous || !stillMatches(item, previous)) return false;

      const updatedAt = new Date().toISOString();
      const fields = Object.entries(result);
      // An update: it cannot bring a missing element back. Values the last run
      // had and this one does not have to go.
      updateDocLocal(ref, {
        ...Object.fromEntries(
          fields.map(([key, value]) => [key, value ?? deleteField()])
        ),
        updatedAt,
        updatedBy: email,
      });

      const withResult = (data: DocData): DocData => {
        const next: DocData = { ...data, ...result };
        for (const [key, value] of fields) {
          if (value === undefined || value === null) delete next[key];
        }
        return next;
      };
      // The flooded area follows from the element the user placed or moved: no
      // undo step, but no foreign change to earlier ones either.
      noteDerivedWrite(
        firecallId,
        FIRECALL_ITEMS_COLLECTION_ID,
        '' + item.id,
        withResult
      );
      const newValue: DocData = {
        ...withResult(previous),
        updatedAt,
        updatedBy: email,
      };
      logChange({
        action: auditActionForUpdate(previous, newValue),
        elementType: item.type,
        elementId: '' + item.id,
        elementName: item.name || '',
        previousValue: previous,
        newValue,
      });
      return true;
    },
    [email, firecallId, logChange]
  );

  const run = useCallback(
    async (
      item: Wasserstand,
      zuschlag: number,
      radiusM: number,
      levelId: TerrainLevelId
    ): Promise<FloodSummary | undefined> => {
      const basis = item.wasserBasisHoehe;
      if (typeof basis !== 'number' || !Number.isFinite(basis)) {
        setState({ phase: 'failed', error: 'noBase' });
        return undefined;
      }
      // `lat`/`lng` sind an `FirecallItem` optional; ohne Saatpunkt gibt es
      // nichts zu fluten.
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) {
        setState({ phase: 'failed', error: 'noSeed' });
        return undefined;
      }
      const seed: LatLngPosition = [item.lat as number, item.lng as number];
      const heightM = basis + zuschlag;
      setState({ phase: 'running', level: levelId });

      const handle = terrainClient().flood(seed, heightM, levelId, {
        maxRadiusM: radiusM,
        onProgress: (progress) =>
          setState((previous) => ({ ...previous, progress, level: levelId })),
      });
      abortRef.current = handle.abort;

      try {
        const summary = await handle.result;
        const draft: Wasserstand = {
          ...item,
          wasserZuschlag: zuschlag,
          wasserRadius: radiusM,
        };
        const saved = await saveResult(item, {
          wasserZuschlag: zuschlag,
          wasserRadius: radiusM,
          wasserBaender: serialiseWasserBaender(summary.baender),
          wasserStufe: summary.levelId,
          wasserFlaecheM2: summary.areaM2,
          wasserMaxTiefe: summary.maxDepthM,
          wasserLaengsteAchse: summary.longestAxisM,
          wasserGerechnetAm: new Date().toISOString(),
          wasserGerechnetFuer: wasserstandSignature(draft, summary.levelId),
          wasserAbbruch: summary.truncated,
          wasserKachelnFehlend: summary.missingBlocks,
          wasserRandModell: summary.edgeBlocks,
          wasserVereinfachungM: summary.toleranzM,
          wasserInselnVerworfen: summary.inselnVerworfen,
        });
        if (!saved) {
          setState({ phase: 'aborted', error: 'changed' });
          return undefined;
        }
        setState({ phase: 'done', summary, level: summary.levelId });
        return summary;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Ein Abbruch verwirft; er schreibt kein halbes Ergebnis.
        setState(
          message === 'aborted'
            ? { phase: 'aborted' }
            : { phase: 'failed', error: message }
        );
        return undefined;
      } finally {
        abortRef.current = undefined;
      }
    },
    [saveResult]
  );

  const start = useCallback(
    async (item: Wasserstand, zuschlag: number, radiusM: number) => {
      const coarse = await run(item, zuschlag, radiusM, 'overview');
      if (!coarse || coarse.cells === 0) return;
      if (coarse.areaM2 <= AUTO_DETAIL_MAX_M2) {
        await run(
          { ...item, wasserZuschlag: zuschlag, wasserRadius: radiusM },
          zuschlag,
          radiusM,
          'detail'
        );
      }
    },
    [run]
  );

  const refine = useCallback(
    async (item: Wasserstand, zuschlag: number, radiusM: number) => {
      await run(item, zuschlag, radiusM, 'detail');
    },
    [run]
  );

  return {
    state,
    start,
    refine,
    abort: () => abortRef.current?.(),
    reset: () => setState({ phase: 'idle' }),
  };
}
