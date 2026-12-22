export interface BlaulichtSmsAlarm {
  productType: string;
  customerId: string;
  customerName: string;
  alarmId: string;
  scenarioId: string | null;
  indexNumber: number;
  alarmGroups: {
    groupId: string;
    groupName: string;
  }[];
  alarmDate: string;
  endDate: string;
  authorName: string;
  alarmText: string;
  audioUrl: string | null;
  needsAcknowledgement: boolean;
  usersAlertedCount: number;
  geolocation: {
    coordinates: { lat: number; lon: number };
    positionSetByAuthor: boolean;
    radius: number | null;
    distance: number | null;
    duration: number | null;
    address: string | null;
  } | null;
  coordinates: { lat: number; lon: number } | null;
  recipients: {
    id: string;
    name: string;
    msisdn: string;
    comment: string;
    participation: 'yes' | 'no' | 'unknown' | 'pending';
    participationMessage: string | null;
    /**
     * Expected arrival (ISO), computed by BlaulichtSMS from "there in x
     * minutes". Not in the vendor's API documentation, hence optional.
     */
    estimatedArrival?: string | null;
    /** Vom Server gesetzt: steht auf der Liste der ausgeblendeten Empfänger. */
    hidden?: boolean;
    functions: {
      functionId: string;
      name: string;
      order: number;
      shortForm: string;
      backgroundHexColorCode: string;
      foregroundHexColorCode: string;
    }[];
  }[];
}

export interface AlarmConfirmations {
  total: number;
  /** Je Funktionskürzel, in der Reihenfolge, die BlaulichtSMS vorgibt. */
  functions: { shortForm: string; count: number }[];
}

/**
 * Wie viele zugesagt haben und in welcher Funktion. Eine Person mit mehreren
 * Funktionen zählt in jeder davon; ausgeblendete Empfänger (Tablets) zählen
 * nicht, wie bei der Übernahme in die Besatzung.
 */
export function countConfirmations(alarm: BlaulichtSmsAlarm): AlarmConfirmations {
  const confirmed = (alarm.recipients ?? []).filter((r) => r.participation === 'yes' && !r.hidden);
  const byFunction = new Map<string, { shortForm: string; count: number; order: number }>();
  for (const f of confirmed.flatMap((r) => r.functions ?? [])) {
    const entry = byFunction.get(f.shortForm);
    if (entry) entry.count++;
    else byFunction.set(f.shortForm, { shortForm: f.shortForm, count: 1, order: f.order });
  }
  return {
    total: confirmed.length,
    functions: [...byFunction.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ shortForm, count }) => ({ shortForm, count })),
  };
}
