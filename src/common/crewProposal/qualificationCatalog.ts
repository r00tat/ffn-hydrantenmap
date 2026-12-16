import type { BlaulichtSmsAlarm } from '../blaulichtsms';

/**
 * Qualifikationen aus BlaulichtSMS für die Einteilungsregeln.
 *
 * Die App liest BlaulichtSMS nur über die Dashboard-Schnittstelle; eine
 * Mitgliederliste gibt es dort nicht. Jeder Alarm trägt aber alle Empfänger
 * mit ihren Qualifikationen — daraus entstehen der Katalog der Kürzel und je
 * Empfänger seine Qualifikationen. Was erst nach dem letzten Alarm vergeben
 * wurde, fehlt; dafür lassen sich Kürzel in der Verwaltung von Hand eintragen
 * (docs/einteilung-vorschlag.md).
 */

export interface CatalogQualification {
  shortForm: string;
  name: string;
  order: number;
  backgroundColor: string;
  color: string;
}

export interface RecipientQualifications {
  recipientId: string;
  name: string;
  shortForms: string[];
}

/** Ein Alarm für den Testlauf der Regeln: wer zugesagt hat, mit Kürzeln. */
export interface AlarmSample {
  alarmId: string;
  alarmDate: string;
  /** Erste Zeile des Alarmtexts, gekürzt. */
  title: string;
  /** Ganzer Alarmtext, für Alarmstufe und „überörtlich" der Ausrückeordnung. */
  alarmText?: string;
  /** Koordinaten des Alarms bzw. des Einsatzes, für das Einsatzgebiet. */
  position?: { lat: number; lng: number };
  /** Bei einem Einsatz: die BlaulichtSMS-Alarme, aus denen er entstand. */
  alarmIds?: string[];
  participants: RecipientQualifications[];
  /** Bei einem Einsatz: die Fahrzeuge, die damals im Einsatz waren. */
  vehicleNames?: string[];
  /** Herkunft; ohne Angabe ein BlaulichtSMS-Alarm. */
  source?: 'alarm' | 'firecall';
}

export interface QualificationCatalog {
  catalog: CatalogQualification[];
  recipients: RecipientQualifications[];
  /** Jüngste Alarme mit mindestens einer Zusage, neueste zuerst. */
  alarms?: AlarmSample[];
}

function alarmPosition(alarm: BlaulichtSmsAlarm): { position?: { lat: number; lng: number } } {
  const coords = alarm.geolocation?.coordinates ?? alarm.coordinates;
  return coords ? { position: { lat: coords.lat, lng: coords.lon } } : {};
}

/** So viele Alarme stehen im Testlauf zur Wahl. */
export const MAX_ALARM_SAMPLES = 10;
const TITLE_LENGTH = 80;

export function buildQualificationCatalog(alarms: readonly BlaulichtSmsAlarm[]): QualificationCatalog {
  // Jüngster Alarm zuerst: Er gewinnt je Empfänger und je Kürzel.
  const newestFirst = [...alarms].sort((a, b) => b.alarmDate.localeCompare(a.alarmDate));
  const catalog = new Map<string, CatalogQualification>();
  const recipients = new Map<string, RecipientQualifications>();

  for (const alarm of newestFirst) {
    for (const recipient of alarm.recipients ?? []) {
      const functions = recipient.functions ?? [];
      for (const f of functions) {
        if (!f.shortForm || catalog.has(f.shortForm)) continue;
        catalog.set(f.shortForm, {
          shortForm: f.shortForm,
          name: f.name,
          order: f.order,
          backgroundColor: f.backgroundHexColorCode,
          color: f.foregroundHexColorCode,
        });
      }
      if (!recipients.has(recipient.id)) {
        recipients.set(recipient.id, {
          recipientId: recipient.id,
          name: recipient.name,
          shortForms: functions.map((f) => f.shortForm).filter(Boolean),
        });
      }
    }
  }

  const samples: AlarmSample[] = [];
  for (const alarm of newestFirst) {
    if (samples.length >= MAX_ALARM_SAMPLES) break;
    const participants = (alarm.recipients ?? [])
      // Ausgeblendete Empfänger (Tablets) sind keine Mannschaft.
      .filter((r) => r.participation === 'yes' && !(r as { hidden?: boolean }).hidden)
      .map((r) => ({
        recipientId: r.id,
        name: r.name,
        shortForms: (r.functions ?? []).map((f) => f.shortForm).filter(Boolean),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    if (!participants.length) continue;
    samples.push({
      alarmId: alarm.alarmId,
      alarmDate: alarm.alarmDate,
      title: (alarm.alarmText ?? '').split('\n')[0].trim().slice(0, TITLE_LENGTH),
      alarmText: alarm.alarmText ?? '',
      ...alarmPosition(alarm),
      participants,
    });
  }

  return {
    alarms: samples,
    catalog: [...catalog.values()].sort(
      (a, b) => a.order - b.order || a.shortForm.localeCompare(b.shortForm),
    ),
    recipients: [...recipients.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
  };
}
