import { describe, expect, it } from 'vitest';
import { locationStatusPatch } from './locationStatus';

const now = new Date(2026, 0, 1, 9, 5);

describe('locationStatusPatch', () => {
  it('records start and end with the status', () => {
    expect(locationStatusPatch({}, 'in arbeit', now)).toEqual({
      status: 'in arbeit',
      startTime: '09:05',
    });
    expect(locationStatusPatch({}, 'erledigt', now)).toEqual({
      status: 'erledigt',
      doneTime: '09:05',
    });
  });
  it('keeps a recorded time', () => {
    expect(locationStatusPatch({ startTime: '08:00' }, 'in arbeit', now)).toEqual({
      status: 'in arbeit',
    });
    expect(locationStatusPatch({}, 'offen', now)).toEqual({ status: 'offen' });
  });
});
