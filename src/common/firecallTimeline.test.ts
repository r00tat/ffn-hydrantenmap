import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '../components/firebase/firestore';
import {
  buildTimeline,
  documentsAt,
  TimelineCollection,
  TimelineDoc,
  TimelineSource,
} from './firecallTimeline';

const time = (clock: string) => `2026-12-30T${clock}:00.000Z`;
const at = (clock: string) => Date.parse(time(clock));

function log(
  clock: string,
  action: AuditLogEntry['action'],
  values: Pick<AuditLogEntry, 'previousValue' | 'newValue'>,
  over: Partial<AuditLogEntry> = {},
): AuditLogEntry {
  return {
    timestamp: time(clock),
    user: 'a@example.org',
    action,
    elementType: 'vehicle',
    elementId: 'tlf',
    elementName: 'TLF',
    ...values,
    ...over,
  };
}

const build = (source: Partial<TimelineSource>) =>
  buildTimeline({ item: [], layer: [], location: [], auditLog: [], ...source });

const shown = (
  timeline: ReturnType<typeof build>,
  clock: string,
  collection: TimelineCollection = 'item',
) => documentsAt(timeline, collection, at(clock)).filter((doc) => doc.deleted !== true);

const tlf: TimelineDoc = {
  id: 'tlf',
  type: 'vehicle',
  name: 'TLF',
  fw: 'Weiden',
  lat: 3,
  created: time('10:00'),
};
const without = ({ id: _, ...values }: TimelineDoc) => values;

describe('buildTimeline', () => {
  it('shows an element from its creation on and where it was at the time', () => {
    const timeline = build({
      item: [tlf],
      auditLog: [
        // The log is not sorted.
        log('10:20', 'update', { previousValue: { lat: 2 }, newValue: { lat: 3 } }),
        log('10:00', 'create', { newValue: { ...without(tlf), lat: 1 } }),
        log('10:10', 'update', { previousValue: { lat: 1 }, newValue: { lat: 2 } }),
      ],
    });
    expect(shown(timeline, '09:59')).toEqual([]);
    expect(shown(timeline, '10:05')[0].lat).toBe(1);
    expect(shown(timeline, '10:15')[0].lat).toBe(2);
    expect(shown(timeline, '10:30')[0]).toEqual(tlf);
    expect(timeline.steps.map((step) => step.action)).toEqual(['create', 'move', 'move']);
    expect(timeline.steps[0].names).toEqual(['TLF Weiden']);
  });

  it('keeps the same object while an element does not change', () => {
    const timeline = build({ item: [tlf] });
    expect(shown(timeline, '10:01')[0]).toBe(shown(timeline, '10:30')[0]);
  });

  it('shows a deleted element until it was deleted', () => {
    const deleted = { ...tlf, deleted: true, updatedAt: time('11:00') };
    const logged = build({
      item: [deleted],
      auditLog: [
        log('11:00', 'delete', { previousValue: without(tlf), newValue: { deleted: true } }),
      ],
    });
    // Older log entries can be missing.
    const unlogged = build({ item: [deleted] });
    for (const timeline of [logged, unlogged]) {
      expect(shown(timeline, '10:30')).toHaveLength(1);
      expect(shown(timeline, '11:01')).toHaveLength(0);
      expect(timeline.steps.map((step) => step.action)).toEqual(['create', 'delete']);
    }
  });

  it('removes a field that was only set later', () => {
    const timeline = build({
      item: [{ ...tlf, rotation: '90' }],
      auditLog: [log('10:10', 'update', { previousValue: {}, newValue: { rotation: '90' } })],
    });
    expect(shown(timeline, '10:05')[0]).not.toHaveProperty('rotation');
    expect(shown(timeline, '10:15')[0].rotation).toBe('90');
  });

  it('takes whole documents from the log as they are', () => {
    const open = without({ ...tlf, name: 'Alt', note: 'x' });
    const timeline = build({
      item: [tlf],
      auditLog: [log('10:10', 'update', { previousValue: open, newValue: without(tlf) })],
    });
    expect(shown(timeline, '10:05')[0]).toEqual({ ...open, id: 'tlf' });
    expect(shown(timeline, '10:15')[0]).not.toHaveProperty('note');
  });

  it('joins what was done in one go into one step', () => {
    const point = (id: string, created: string): TimelineDoc => ({
      id,
      type: 'gpsPoint',
      created,
    });
    const timeline = build({
      item: [
        point('a', '2026-12-30T10:00:00Z'),
        point('b', '2026-12-30T10:00:10Z'),
        point('c', '2026-12-30T10:05:00Z'),
      ],
    });
    expect(timeline.steps.map((step) => step.ids)).toEqual([['a', 'b'], ['c']]);
  });

  it('ignores updates that change nothing and elements it does not know', () => {
    const timeline = build({
      item: [tlf],
      auditLog: [
        log('10:10', 'update', {
          previousValue: without(tlf),
          newValue: { ...without(tlf), updatedAt: time('10:10') },
        }),
        log('10:12', 'update', { newValue: { lat: 1 } }, { elementId: 'firecall' }),
      ],
    });
    expect(timeline.steps.map((step) => step.action)).toEqual(['create']);
  });

  it('always shows elements without any time', () => {
    const timeline = build({ item: [{ id: 'x', type: 'marker' }] });
    expect(shown(timeline, '00:00')).toHaveLength(1);
    expect(timeline.steps).toEqual([]);
  });

  it('replays layers and locations as well', () => {
    const timeline = build({
      layer: [{ id: 'l', type: 'layer', name: 'Zug 1', created: time('10:00') }],
      location: [{ id: 'o', street: 'Hauptplatz', created: time('10:30') }],
    });
    expect(shown(timeline, '10:10', 'layer')).toHaveLength(1);
    expect(shown(timeline, '10:10', 'location')).toHaveLength(0);
    expect(timeline.steps[1]).toMatchObject({ elementType: 'location', names: ['Hauptplatz'] });
  });
});
