import { describe, expect, it, vi } from 'vitest';

vi.mock('../../hooks/usePermissions', () => ({ useCan: () => true }));

import { sectionFromPath } from './GroupTabs';

describe('sectionFromPath', () => {
  it('erkennt die Unterseiten einer Gruppe', () => {
    expect(sectionFromPath('/groups/ffnd', 'ffnd')).toBe('');
    expect(sectionFromPath('/groups/ffnd/monitor', 'ffnd')).toBe('monitor');
    expect(sectionFromPath('/groups/ffnd/archiv/', 'ffnd')).toBe('archiv');
  });

  it('fällt bei unbekannten Pfaden auf die Übersicht zurück', () => {
    expect(sectionFromPath('/groups/ffnd/rollen', 'ffnd')).toBe('');
    expect(sectionFromPath('/einsaetze', 'ffnd')).toBe('');
    expect(sectionFromPath(null, 'ffnd')).toBe('');
  });
});
