import { describe, expect, it } from 'vitest';
import { bugReportAdminUrl } from './bugReportLink';

describe('bugReportAdminUrl', () => {
  it('baut den Direkt-Link der Admin-Ansicht', () => {
    expect(bugReportAdminUrl('https://einsatz.ffnd.at', 'abc-123')).toBe(
      'https://einsatz.ffnd.at/admin/bug-reports/abc-123',
    );
  });

  it('verträgt einen Schrägstrich am Ende der Basis-URL', () => {
    expect(bugReportAdminUrl('https://einsatz.ffnd.at/', 'abc')).toBe(
      'https://einsatz.ffnd.at/admin/bug-reports/abc',
    );
  });

  it('kodiert Sonderzeichen in der ID', () => {
    expect(bugReportAdminUrl('https://x', 'a/b c')).toBe(
      'https://x/admin/bug-reports/a%2Fb%20c',
    );
  });
});
