import { describe, expect, it } from 'vitest';
import { monitorAuthMode } from './monitorAuthMode';

const base = { isAuthLoading: false, isAdmin: false, groups: [] as string[] };

describe('monitorAuthMode', () => {
  it('wartet, solange die Anmeldung lädt', () => {
    expect(
      monitorAuthMode({ ...base, isAuthLoading: true }, 'ffnd', 'm'),
    ).toBe('loading');
  });

  it('meldet den Monitor an, wenn niemand angemeldet ist', () => {
    expect(monitorAuthMode(base, 'ffnd', 'm')).toBe('signIn');
  });

  it('erkennt den angemeldeten Monitor-Benutzer', () => {
    expect(monitorAuthMode({ ...base, uid: 'm' }, 'ffnd', 'm')).toBe('monitor');
  });

  it('zeigt Mitgliedern und Admins eine Vorschau mit dem eigenen Konto', () => {
    expect(
      monitorAuthMode({ ...base, uid: 'u', groups: ['allUsers', 'ffnd'] }, 'ffnd', 'm'),
    ).toBe('preview');
    expect(
      monitorAuthMode({ ...base, uid: 'u', isAdmin: true }, 'ffnd', 'm'),
    ).toBe('preview');
  });

  it('überschreibt kein fremdes Mitgliedskonto', () => {
    expect(
      monitorAuthMode({ ...base, uid: 'u', groups: ['allUsers', 'andere'] }, 'ffnd', 'm'),
    ).toBe('foreign');
  });

  it('ersetzt einen Einsatz-Gast oder anderen Monitor', () => {
    expect(
      monitorAuthMode({ ...base, uid: 'gast', groups: ['allUsers'] }, 'ffnd', 'm'),
    ).toBe('signIn');
  });
});
