import { parseBesatzung } from '../../common/vehicle-utils';
import {
  FirecallItem,
  Fzg,
  TacticalUnit,
  TacticalUnitType,
} from '../firebase/firestore';

export type QuickAddKind = 'vehicle' | 'tacticalUnit';

/** Der Inhalt der Schnelleingabe auf der Seite „Einsatzmittel", roh wie getippt. */
export interface QuickAddInput {
  kind: QuickAddKind;
  name: string;
  fw: string;
  /** Am Fahrzeug „Besatzung 1:?", an der Einheit die Gesamtstärke. */
  strength: string;
  ats: string;
  unitType: TacticalUnitType;
  /** Nur am Fahrzeug — die taktische Einheit kennt den Schalter nicht. */
  fremd: boolean;
  /** Die Kräfte sind schon da: Eintreffen ist jetzt. */
  arrived: boolean;
  /** Nur am Fahrzeug — die taktische Einheit, unter der es fährt. */
  tacticalUnitId?: string;
}

export interface QuickAddContext {
  now: Date;
  lat: number;
  lng: number;
}

function parsePositiveInt(raw: string): number | undefined {
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Die Gesamtstärke einer taktischen Einheit aus dem, was getippt wurde.
 *
 * An der Einheit speichert `mann` die **Gesamtstärke** (docs/einsatzmittel-staerke.md).
 * Gemeldet wird eine Einheit aber meist als „1:8" oder „1/8/9" — eine `1` aus
 * „1:8" wäre um acht Personen zu wenig. Deshalb: Ist die Summe angeschrieben
 * (drei Teile und mehr), gilt sie, sonst werden die Teile addiert.
 */
export function parseTotalStrength(raw: string): number | undefined {
  const parts = raw
    .split(/[:/]/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (parts.length === 0) return undefined;
  if (parts.length > 2) return parsePositiveInt(parts[parts.length - 1]);
  const values = parts.map((p) => Number.parseInt(p, 10));
  if (values.some((v) => !Number.isFinite(v))) return undefined;
  const total = values.reduce((sum, v) => sum + v, 0);
  return total > 0 ? total : undefined;
}

/**
 * The vehicle names typed into one field: "RLF, TLF, MTF" is three vehicles.
 *
 * Only the comma separates — a slash is part of names such as "TB 23/12". A
 * comma between two digits is a decimal comma ("Anhänger 1,5 t").
 */
export function splitVehicleNames(raw: string): string[] {
  return raw
    .replace(/(\d),(?=\d)/g, '$1\u0000')
    .split(',')
    .map((part) => part.replace(/\u0000/g, ',').trim())
    .filter(Boolean);
}

/** Name of the platoon a fire brigade forms: "FW Weiden am See". */
export function platoonName(fw: string): string {
  const name = fw.trim();
  return /^(FF|FW|BTF|BF|Feuerwehr)\b/i.test(name) ? name : `FW ${name}`;
}

/** The platoon of that name already in the firecall, if there is one. */
export function findPlatoon(
  units: TacticalUnit[],
  name: string,
): TacticalUnit | undefined {
  const key = name.toLowerCase();
  return units.find(
    (unit) => unit.unitType === 'zug' && unit.name.trim().toLowerCase() === key,
  );
}

/**
 * Feuerwehren für die Vorschlagsliste: die eigene zuerst, dann die schon im
 * Einsatz, dann die übrigen bekannten.
 */
export function collectFwOptions(
  items: FirecallItem[],
  ownFw: string,
  known: readonly string[] = [],
): string[] {
  const others = new Set<string>();
  for (const item of items) {
    const fw = (item as Fzg | TacticalUnit).fw?.trim();
    if (fw && fw !== ownFw) others.add(fw);
  }
  const inFirecall = [ownFw, ...[...others].sort((a, b) => a.localeCompare(b, 'de'))];
  const seen = new Set(inFirecall);
  return [...inFirecall, ...known.filter((name) => !seen.has(name))];
}

/**
 * Baut aus der Schnelleingabe das neue Element — oder nichts, wenn die
 * Bezeichnung fehlt. Leere Angaben bleiben weg statt als `0` gespeichert zu
 * werden: Ein fehlender Wert am Fahrzeug fällt auf die Besatzungszuordnung
 * zurück, eine `0` überschriebe sie.
 */
export function buildQuickAddItem(
  input: QuickAddInput,
  { now, lat, lng }: QuickAddContext,
): Fzg | TacticalUnit | undefined {
  const name = input.name.trim();
  if (!name) return undefined;

  const fw = input.fw.trim() || undefined;
  const ats = parsePositiveInt(input.ats);
  const datum = now.toISOString();
  // Eine der beiden Zeiten ist immer gesetzt: Aus ihr entsteht der Eintrag
  // „… alarmiert" bzw. „… eingetroffen" im Einsatztagebuch.
  const eintreffen = input.arrived ? datum : undefined;
  const alarmierung = input.arrived ? undefined : datum;

  if (input.kind === 'tacticalUnit') {
    return stripUndefined({
      type: 'tacticalUnit',
      name,
      unitType: input.unitType,
      // Keine Feuerwehr: Eine Einheit wird so gemeldet, wie sie heißt —
      // „FW Neusiedl" als Zug. Die Feuerwehr des Fahrzeugs im Feld daneben
      // hängte sonst ein zweites „Neusiedl am See" an die Bezeichnung.
      mann: parseTotalStrength(input.strength),
      ats,
      // Die Einheit darüber — der Zug unter seiner Bereitschaft.
      tacticalUnitId: input.tacticalUnitId || undefined,
      alarmierung,
      eintreffen,
      datum,
      lat,
      lng,
    }) as TacticalUnit;
  }

  // Kanonisch nur die Zahl hinter dem Doppelpunkt, wie in jedem anderen
  // schreibenden Weg — „1:8" landet als „8" im Dokument.
  const besatzung = parseBesatzung(input.strength);
  return stripUndefined({
    type: 'vehicle',
    name,
    fw,
    besatzung: besatzung ? String(besatzung) : undefined,
    ats,
    fremd: input.fremd ? 'true' : undefined,
    tacticalUnitId: input.tacticalUnitId || undefined,
    alarmierung,
    eintreffen,
    datum,
    lat,
    lng,
  }) as Fzg;
}

function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T;
}
