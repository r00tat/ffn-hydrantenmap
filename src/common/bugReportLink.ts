/**
 * Direkt-Link auf einen Bug-Report in der Admin-Ansicht
 * (`/admin/bug-reports/[id]`). Wird in der Benachrichtigungsmail verschickt
 * und im Detaildialog zum Kopieren angeboten — etwa um ihn einem Agenten zu
 * übergeben.
 */
export function bugReportAdminUrl(baseUrl: string, reportId: string): string {
  return `${baseUrl.replace(/\/$/, '')}/admin/bug-reports/${encodeURIComponent(reportId)}`;
}
