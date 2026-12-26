import {
  gruppiereTrupps,
  isWithUnit,
  truppLabel,
  type AtemschutzTrupp,
  type Geraetesatz,
  type TruppStatus,
} from './atemschutz';
import {
  berechneStand,
  dringlichkeit,
  fortschrittProzent,
  hatDruck,
  KRITISCH_AB_MIN,
  sortierteAbfragen,
  type Dringlichkeit,
} from './atemschutzUeberwachung';
import { MAX_WIDGET_TRUPPS, WIDGET_PUSH_MAX_BYTES, widgetPushBytes } from './widgetPush';

/** Längstes Ziel im Widget — die Zeile zeigt ohnehin nur den Anfang. */
export const ZIEL_MAX = 40;
/** Längster Trupp-Name im Widget. */
export const NAME_MAX = 40;
/** Längster Einsatzname im Kopf des Widgets. */
export const FIRECALL_NAME_MAX = 60;

/**
 * Ein Trupp, wie ihn das Atemschutz-Widget der Android-App zeigt
 * (`AtemschutzWidgetModel.kt`). Zeiten als Millisekunden seit 1970, damit der
 * native Teil keine Datumstexte lesen muss. Fehlende Werte fehlen im JSON.
 */
export interface AtemschutzWidgetTrupp {
  id: string;
  name: string;
  status: Exclude<TruppStatus, 'abgemeldet'>;
  /** Ready at the staging area, so there is nothing to hand over to it. */
  atAssp?: true;
  abmarschAt?: number;
  /** Gerechneter Rückzug, Ziel des Countdowns. */
  rueckzugAt?: number;
  /** Angetretener Rückzug — ab hier zählt der Countdown vorwärts. */
  rueckzugSeit?: number;
  /**
   * Laufende Pause (Lungenautomat ab). Dann fehlen `rueckzugAt`, `achtungAt`
   * und `kritischAt`: Die Zeiten stehen still, ein Countdown liefe falsch.
   * Ältere Apps kennen das Feld nicht und blenden den Countdown ohne
   * `rueckzugAt` ohnehin aus.
   */
  pausiertSeit?: number;
  /** First report of the arrival; the watch then no longer offers it. */
  amZielSeit?: number;
  /** Ab hier gelb. Fehlt nach angetretenem Rückzug. */
  achtungAt?: number;
  /** Ab hier rot. Fehlt nach angetretenem Rückzug. */
  kritischAt?: number;
  /** Zum Zeitpunkt `generatedAt`; nur im Einsatz mit Abmarsch. */
  dringlichkeit?: Dringlichkeit;
  /**
   * Letzter Messpunkt. Im Einsatz derselbe, von dem die Karte den vermuteten
   * Druck fortschreibt (`berechneStand().letzterPunkt`, ohne Abmarschdruck
   * also der angenommene Fülldruck), sonst die jüngste Abfrage mit Druck.
   */
  druck?: number;
  druckAt?: number;
  /**
   * Vermuteter Druck der Karte (`vermuteterDruck`) zu `generatedAt`, gerundet;
   * nur im Einsatz. Ausgangswert des Widgets — nicht `druck`, weil die Karte
   * Pausen seit der Messung nicht als Atemzeit zählt und das Widget die
   * Pausen nicht kennt.
   */
  vermutet?: number;
  /**
   * Maßgeblicher Verbrauch in bar/min, nur im Einsatz und nicht in einer
   * Pause. Das Widget schreibt damit `vermutet` ab `generatedAt` selbst fort —
   * ohne Netz. Fehlt er, bleibt `vermutet` stehen; das Ende der Pause ist eine
   * Meldung und schickt einen neuen Stand.
   */
  barProMin?: number;
  /** Einsatzziel, sonst Auftrag; gekürzt auf `ZIEL_MAX`. */
  ziel?: string;
  /** `fortschrittProzent` zum Zeitpunkt `generatedAt`, gerundet. */
  fortschritt?: number;
}

export interface AtemschutzWidgetState {
  firecallId: string;
  firecallName: string;
  generatedAt: number;
  /** Ob das Widget die Knöpfe zeigt. */
  canWrite: boolean;
  /** Trupps, die über der Grenze liegen und fehlen. */
  more: number;
  trupps: AtemschutzWidgetTrupp[];
}

const ORDER: Record<AtemschutzWidgetTrupp['status'], number> = {
  imEinsatz: 0,
  bereit: 1,
  zugeteilt: 1,
  zurueck: 2,
};

function ms(iso?: string): number | undefined {
  const value = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(value) ? value : undefined;
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}

function letzterDruck(trupp: AtemschutzTrupp): Pick<AtemschutzWidgetTrupp, 'druck' | 'druckAt'> {
  const letzte = sortierteAbfragen(trupp).filter(hatDruck).at(-1);
  if (letzte) {
    const druckAt = ms(letzte.zeitpunkt);
    return { druck: letzte.druck, ...(druckAt !== undefined ? { druckAt } : {}) };
  }
  if (typeof trupp.druckAbmarsch === 'number') {
    const druckAt = ms(trupp.abmarschZeit);
    return { druck: trupp.druckAbmarsch, ...(druckAt !== undefined ? { druckAt } : {}) };
  }
  return {};
}

function toWidgetTrupp(
  trupp: AtemschutzTrupp & { status: AtemschutzWidgetTrupp['status'] },
  jetzt: Date,
  vorgabe?: Geraetesatz,
): AtemschutzWidgetTrupp {
  const ziel = truncate(trupp.einsatzziel?.trim() || trupp.auftrag?.trim() || '', ZIEL_MAX);
  const base: AtemschutzWidgetTrupp = {
    id: trupp.id ?? '',
    name: truncate(truppLabel(trupp), NAME_MAX),
    status: trupp.status,
    ...(trupp.status === 'bereit' && !isWithUnit(trupp) ? { atAssp: true as const } : {}),
    ...letzterDruck(trupp),
    ...(ziel ? { ziel } : {}),
  };
  if (trupp.status !== 'imEinsatz') return base;
  const stand = berechneStand(trupp, jetzt, { vorgabe });
  if (!stand) return base;
  const abmarschAt = ms(trupp.abmarschZeit);
  const druckAt = ms(stand.letzterPunkt.zeitpunkt);
  const rueckzugAt = ms(stand.rueckzugZeit);
  const rueckzugSeit = ms(stand.rueckzugSeit);
  const pausiertSeit = ms(stand.pausiertSeit);
  const amZielSeit = ms(sortierteAbfragen(trupp).find((a) => a.amZiel)?.zeitpunkt);
  const gemessen =
    druckAt !== undefined ? { druck: stand.letzterPunkt.druck, druckAt } : {};
  const vermutet = Math.round(stand.vermuteterDruck);
  if (pausiertSeit !== undefined && rueckzugSeit === undefined) {
    return {
      ...base,
      ...(abmarschAt !== undefined ? { abmarschAt } : {}),
      ...(amZielSeit !== undefined ? { amZielSeit } : {}),
      ...gemessen,
      vermutet,
      pausiertSeit,
      dringlichkeit: dringlichkeit(stand),
      fortschritt: Math.round(fortschrittProzent(stand)),
    };
  }
  return {
    ...base,
    ...(abmarschAt !== undefined ? { abmarschAt } : {}),
    ...(amZielSeit !== undefined ? { amZielSeit } : {}),
    ...gemessen,
    vermutet,
    barProMin: Math.round(stand.verbrauch.barProMin * 100) / 100,
    ...(rueckzugAt !== undefined ? { rueckzugAt } : {}),
    dringlichkeit: dringlichkeit(stand),
    fortschritt: Math.round(fortschrittProzent(stand)),
    // Nach dem angetretenen Rückzug gibt es keine Fristen mehr: Die Farbe folgt
    // dem Reservedruck zum Zeitpunkt des Stands (`dringlichkeit`).
    ...(rueckzugSeit !== undefined
      ? { rueckzugSeit }
      : rueckzugAt !== undefined
        ? {
            achtungAt: Math.round(rueckzugAt - (stand.erwarteteDauerMin / 3) * 60_000),
            kritischAt: rueckzugAt - KRITISCH_AB_MIN * 60_000,
          }
        : {}),
  };
}

/** Rang innerhalb „im Einsatz": Rückzug angetreten ganz oben, sonst nach Restzeit. */
function urgency(t: AtemschutzWidgetTrupp): number {
  if (t.rueckzugSeit !== undefined) return Number.NEGATIVE_INFINITY;
  return t.rueckzugAt ?? Number.POSITIVE_INFINITY;
}

/**
 * Was das Atemschutz-Widget der Android-App zeigt — am Server (Versand per
 * FCM, `sendAtemschutzWidgetUpdate`) und in der offenen App (direkt ans
 * Plugin, `AtemschutzWidgetSync`) mit derselben Rechnung.
 *
 * Die Nachricht muss unter die FCM-Grenze von 4 KB passen: höchstens
 * `MAX_WIDGET_TRUPPS` Trupps, Ziel und Name gekürzt, und reicht das nicht
 * (lange IDs), fallen die am wenigsten dringlichen weg. Was fehlt, zählt `more`.
 */
export function buildAtemschutzWidgetState({
  firecallId,
  firecallName,
  trupps,
  canWrite,
  jetzt,
  vorgabe,
}: {
  firecallId: string;
  firecallName: string;
  trupps: AtemschutzTrupp[];
  canWrite: boolean;
  jetzt: Date;
  /** Gerätesatz ohne Angabe am Trupp; Server und App lassen ihn gleich weg. */
  vorgabe?: Geraetesatz;
}): AtemschutzWidgetState {
  const { bereit, zugeteilt, imEinsatz, zurueck } = gruppiereTrupps(trupps);
  // Ein an den Sammelplatz übergebener Trupp (`ueberwachungBis`) hat in der
  // Überwachung nichts mehr zu tun; „wieder bereit" würde abgelehnt.
  const offenZurueck = zurueck.filter((t) => !t.ueberwachungBis);
  const sichtbar = [...imEinsatz, ...bereit, ...zugeteilt, ...offenZurueck] as (AtemschutzTrupp & {
    status: AtemschutzWidgetTrupp['status'];
  })[];
  const bereitSeit = new Map(sichtbar.map((t) => [t.id, ms(t.bereitSeit) ?? 0]));
  const all = sichtbar.filter((t) => t.id).map((t) => toWidgetTrupp(t, jetzt, vorgabe));
  all.sort((a, b) => {
    const byStatus = ORDER[a.status] - ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    if (a.status === 'imEinsatz') return urgency(a) - urgency(b);
    // Wer am längsten wartet, steht oben.
    return (bereitSeit.get(a.id) ?? 0) - (bereitSeit.get(b.id) ?? 0);
  });

  const state: AtemschutzWidgetState = {
    firecallId,
    firecallName: truncate(firecallName, FIRECALL_NAME_MAX),
    generatedAt: jetzt.getTime(),
    canWrite,
    more: Math.max(0, all.length - MAX_WIDGET_TRUPPS),
    trupps: all.slice(0, MAX_WIDGET_TRUPPS),
  };
  while (
    state.trupps.length > 0 &&
    widgetPushBytes('atemschutz', firecallId, state) > WIDGET_PUSH_MAX_BYTES
  ) {
    state.trupps.pop();
    state.more += 1;
  }
  return state;
}

/** Höchstens so viele Namensvorschläge im Popup „Neuer Trupp". */
export const HINT_NAMES_MAX = 300;

/**
 * Vorschläge für das Popup „Neuer Trupp" am Atemschutz-Widget. Anders als der
 * Stand gehen sie nicht über FCM (zu groß für 4 KB, und sie ändern sich kaum),
 * sondern nur aus der offenen App ans Gerät (docs/startbildschirm.md).
 */
export interface AtemschutzHints {
  /** Namen wie im Dialog der Seite (`useAtemschutzPersonSuggestions`). */
  names: string[];
  /** Die eigene Feuerwehr zuerst (Vorbelegung), dann die an den Trupps. */
  feuerwehren: string[];
  /** Fahrzeuge des Einsatzes und die an den Trupps vergebenen Einheiten. */
  einheiten: string[];
  /** Vorbelegung der Einheit: die auf diesem Gerät gewählte eigene Einheit. */
  einheit?: string;
}

function unique(values: Iterable<string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw?.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

export function buildAtemschutzHints({
  names,
  feuerwehr,
  trupps,
  einheiten,
  einheit,
}: {
  names: readonly string[];
  feuerwehr: string | undefined;
  trupps: readonly AtemschutzTrupp[];
  einheiten: readonly string[];
  einheit?: string;
}): AtemschutzHints {
  const gewaehlt = einheit?.trim();
  return {
    names: unique(names).slice(0, HINT_NAMES_MAX),
    feuerwehren: unique([feuerwehr, ...trupps.map((t) => t.feuerwehr)]),
    einheiten: unique([...einheiten, ...trupps.map((t) => t.entsendetAn)]),
    ...(gewaehlt ? { einheit: gewaehlt } : {}),
  };
}
