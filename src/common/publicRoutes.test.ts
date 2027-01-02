import { describe, expect, it } from 'vitest';
import { isPublicRoute, isReadableSignedOut } from './publicRoutes';

describe('isPublicRoute', () => {
  it('erkennt die Gast-Erfassung als öffentlich', () => {
    expect(isPublicRoute('/fahrtenbuch/teilen/abc123')).toBe(true);
  });

  it('erkennt die Monitor-Seite mit Token als öffentlich', () => {
    expect(isPublicRoute('/monitor/abc123')).toBe(true);
    expect(isPublicRoute('/monitor')).toBe(false);
  });

  it('lässt das angemeldete Fahrtenbuch geschützt', () => {
    expect(isPublicRoute('/fahrtenbuch')).toBe(false);
    expect(isPublicRoute('/fahrtenbuch/ffnd/v1')).toBe(false);
  });

  it('lässt die Übersichtsebene ohne Token und abschließenden Schrägstrich geschützt', () => {
    expect(isPublicRoute('/fahrtenbuch/teilen')).toBe(false);
  });

  it('behandelt fehlende Pfade als geschützt', () => {
    expect(isPublicRoute(null)).toBe(false);
    expect(isPublicRoute(undefined)).toBe(false);
    expect(isPublicRoute('')).toBe(false);
  });
});

describe('isReadableSignedOut', () => {
  it('covers the privacy policy and invitations only', () => {
    expect(isReadableSignedOut('/datenschutz')).toBe(true);
    expect(isReadableSignedOut('/einladung/abc123')).toBe(true);
    expect(isReadableSignedOut('/einladung')).toBe(false);
    expect(isReadableSignedOut('/map')).toBe(false);
    expect(isReadableSignedOut(null)).toBe(false);
  });

  it('keeps the policy inside the app for signed-in users', () => {
    expect(isPublicRoute('/datenschutz')).toBe(false);
    expect(isPublicRoute('/einladung/abc123')).toBe(false);
  });
});
