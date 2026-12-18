/**
 * Kostenersatz (Cost Recovery) Types and Calculation Logic
 *
 * Based on Burgenland fire brigade cost recovery regulations
 * Landesgesetzblatt Nr. 77/2023
 */

import type { EinsatzmittelKategorie } from './vehicle-utils';

// ============================================================================
// Rate & Version Types
// ============================================================================

export type TarifCategory = 'A' | 'B' | 'C' | 'D';

export interface KostenersatzVersion {
  id: string; // e.g., "LGBl_77_2023"
  name: string; // e.g., "LGBl. Nr. 77/2023"
  validFrom: string; // ISO date
  isActive: boolean; // Currently active version for new calculations
  createdAt: string;
  createdBy: string;
}

export interface KostenersatzRate {
  id: string; // e.g., "1.01"
  version: string; // e.g., "LGBl_77_2023"
  validFrom: string; // ISO date when this version became active
  category: TarifCategory;
  categoryNumber: number; // 1-12
  categoryName: string;
  description: string;
  unit: string;
  price: number; // Hourly/per-unit rate
  pricePauschal?: number; // Flat rate (optional)
  pauschalHours?: number; // Duration covered by pauschal: 12h for cat 2,4 or 24h for cat 3,8,9
  isExtendable: boolean; // Only Tarif D items can have custom entries
  sortOrder: number;
}

// ============================================================================
// Template Types
// ============================================================================

export interface KostenersatzTemplateItem {
  rateId: string;
  einheiten: number;
}

export interface KostenersatzTemplate {
  id?: string;
  name: string;
  description?: string;
  isShared: boolean; // true = visible to all users
  createdBy: string; // User email
  createdAt?: string;
  updatedAt?: string;
  items: KostenersatzTemplateItem[];
  defaultStunden?: number;
  vehicles?: string[]; // Array of vehicle IDs included in template
}

// ============================================================================
// Calculation Types
// ============================================================================

/**
 * `sumup_online` und `sumup_app` sind nicht mehr wählbar, seit die
 * SumUp-Anbindung entfernt ist. Sie bleiben im Typ, weil ältere Berechnungen
 * sie gespeichert haben und weiter lesbar sein sollen.
 */
export type PaymentMethod =
  | 'bar'
  | 'kreditkarte'
  | 'rechnung'
  | 'sumup_online'
  | 'sumup_app';

/** Verrechnungsarten, die beim Empfänger zur Auswahl stehen. */
export const SELECTABLE_PAYMENT_METHODS: PaymentMethod[] = ['bar', 'kreditkarte', 'rechnung'];

/**
 * Gespeicherter Status. Das Versenden setzt `completed` und schreibt das
 * Versandprotokoll; `sent` kommt nur in Altdaten vor. Angezeigt wird
 * {@link getDisplayStatus}.
 */
export type CalculationStatus = 'draft' | 'completed' | 'sent';

/** Status, wie ihn Liste und Berechnung anzeigen. `sent` = versandt und abgeschlossen. */
export type CalculationDisplayStatus = 'draft' | 'completed' | 'sent';

/**
 * Ein Versand der Rechnung per E-Mail. Jeder Versand hängt einen Eintrag an,
 * damit sichtbar bleibt, ob, wann, wie oft und an wen verschickt wurde.
 */
export interface KostenersatzEmailVersand {
  sentAt: string; // ISO timestamp
  to: string; // leer bei Versänden aus der Zeit vor dem Protokoll
  cc?: string[];
  sentBy?: string; // E-Mail des Bearbeiters
}

export interface KostenersatzRecipient {
  name: string;
  address: string;
  phone: string;
  email: string;
  paymentMethod: PaymentMethod;
}

export interface KostenersatzLineItem {
  rateId: string;
  einheiten: number; // Quantity/units
  anzahlStunden: number; // Hours
  stundenOverridden: boolean; // true if different from defaultStunden
  sum: number; // Calculated sum
}

export interface KostenersatzCustomItem {
  description: string;
  unit: string;
  pricePerUnit: number;
  quantity: number;
  sum: number;
}

export interface KostenersatzCalculation {
  id?: string;
  createdBy: string;
  createdAt: string; // ISO timestamp
  updatedAt: string;
  status: CalculationStatus;
  rateVersion: string; // Version of rates used, e.g., "LGBl_77_2023"

  // Override firecall defaults if needed
  callDateOverride?: string;
  nameOverride?: string;
  startDateOverride?: string; // Override firecall.date for duration calculation
  endDateOverride?: string; // Override firecall.abruecken for duration calculation
  comment: string;
  defaultStunden: number;

  // Recipient (embedded)
  recipient: KostenersatzRecipient;

  // Line items (reference rate IDs)
  items: KostenersatzLineItem[];

  // Custom Tarif D items only
  customItems: KostenersatzCustomItem[];

  // Subtotals by category number
  subtotals: Record<string, number>;

  totalSum: number;

  // Selected vehicles
  vehicles?: string[];

  // PDF/Email tracking
  pdfUrl?: string;
  /** Zeitpunkt des letzten Versands. */
  emailSentAt?: string;
  /** Alle Versände, geschrieben nur von der Server Action. */
  emailVersand?: KostenersatzEmailVersand[];
}

// ============================================================================
// Firestore Collection Constants
// ============================================================================

export const KOSTENERSATZ_RATES_COLLECTION = 'kostenersatzRates';
export const KOSTENERSATZ_VERSIONS_COLLECTION = 'kostenersatzVersions';
export const KOSTENERSATZ_TEMPLATES_COLLECTION = 'kostenersatzTemplates';
export const KOSTENERSATZ_SUBCOLLECTION = 'kostenersatz';
export const KOSTENERSATZ_VEHICLES_COLLECTION = 'kostenersatzVehicles';

/**
 * Build the link to a single Kostenersatz calculation. The target route is
 * already protected by the existing auth (authorized user with the
 * `kostenersatz.use` permission in the firecall's group), so the link is only usable by authenticated and authorized users.
 *
 * @param origin Absolute origin (e.g. `window.location.origin`). When empty a
 *   relative path is returned.
 */
export function kostenersatzShareLink(
  origin: string,
  firecallId: string,
  calculationId: string
): string {
  const path = `/einsatz/${firecallId}/kostenersatz/${calculationId}`;
  return origin ? `${origin}${path}` : path;
}

// ============================================================================
// Vehicle Types
// ============================================================================

export interface KostenersatzVehicle {
  id: string; // e.g., "kdtfa", "rlfa-3000"
  name: string; // e.g., "KDTFA", "RLFA 3000/100"
  rateId: string; // e.g., "2.01", "2.05"
  description?: string; // e.g., "Kommando Neusiedl am See"
  sortOrder: number; // For consistent display order
  /**
   * Art des Einsatzmittels. Fehlt sie, gilt die Ableitung aus dem Namen
   * (`einsatzmittelKategorie`). Wird beim Anlegen im Einsatz mitgegeben, damit
   * Anhänger und Aufbauten keine Besatzung aufnehmen.
   */
  kategorie?: EinsatzmittelKategorie;
}

// ============================================================================
// Calculation Logic
// ============================================================================

/**
 * Round hours according to tariff billing rules:
 * - First hour is always charged in full
 * - Each additional started hour: up to 30 min (0.5h) = half rate, over 30 min = full rate
 *
 * Examples:
 * - 1.0 → 1.0 (1 full hour)
 * - 1.3 → 1.5 (1 hour + 0.3 rounds to 0.5)
 * - 1.5 → 1.5 (1 hour + exactly 0.5)
 * - 1.7 → 2.0 (1 hour + 0.7 rounds to 1.0)
 * - 3.3 → 3.5 (3 hours + 0.3 rounds to 0.5)
 * - 3.7 → 4.0 (3 hours + 0.7 rounds to 1.0)
 *
 * @param hours Raw hours input
 * @returns Billable hours according to tariff rules
 */
export function roundHoursForBilling(hours: number): number {
  if (hours <= 0) return 0;

  const fullHours = Math.floor(hours);
  const fraction = hours - fullHours;

  // Use small epsilon for floating point comparison
  if (fraction < 0.001) {
    return fullHours;
  } else if (fraction <= 0.5 + 0.001) {
    return fullHours + 0.5;
  } else {
    return fullHours + 1;
  }
}

/**
 * Check if a rate uses hourly pricing (the sum scales with the number of
 * hours) vs. per-unit pricing such as Verbrauchsmaterial ("pro Sack",
 * "pro Stück"). Per-unit rates are independent of the operation duration
 * (defaultStunden) and must NOT be multiplied by the hours.
 *
 * Hourly rates either have both a per-hour price and a pauschal price, or
 * their unit contains an hourly indicator ("je Std", "pro Person & h", "/h").
 */
export function isHourlyRate(rate: KostenersatzRate): boolean {
  // If it has pricePauschal and an hourly rate, it's an hourly rate
  if (rate.pricePauschal && rate.price > 0) {
    return true;
  }
  // Check unit for hourly indicators
  const hourlyUnits = ['je Std', 'pro Person & h', '/h'];
  return hourlyUnits.some((u) => rate.unit.includes(u));
}

/**
 * Effective billable hours for a rate. Per-unit rates (Verbrauchsmaterial)
 * are always billed with 1 hour regardless of the operation duration, so that
 * e.g. a single bag of oil binder stays at its unit price even when the
 * default hours of the calculation are increased.
 */
export function effectiveStundenForRate(
  rate: KostenersatzRate,
  anzahlStunden: number,
): number {
  return isHourlyRate(rate) ? anzahlStunden : 1;
}

/**
 * Calculate the sum for a single line item based on hours and units
 *
 * Logic:
 * - Hours are rounded according to tariff rules (see roundHoursForBilling)
 * - For hours 1-4: Use hourly rate (einheiten × stunden × price)
 * - For hours 5+: Use pauschal rate per block (12h or 24h depending on category)
 *   - Category 2,4: 12h blocks (hours 5-12 = 1 block, 13-24 = 2 blocks, etc.)
 *   - Category 3,8,9: 24h blocks (hours 5-24 = 1 block, 25-48 = 2 blocks, etc.)
 *
 * @param anzahlStunden Number of hours
 * @param einheiten Number of units (vehicles, personnel, etc.)
 * @param price Hourly rate
 * @param pricePauschal Flat rate for pauschal block (optional)
 * @param pauschalHours Duration of one pauschal block: 12 (default) or 24 hours
 * @returns Calculated sum
 */
export function calculateItemSum(
  anzahlStunden: number,
  einheiten: number,
  price: number,
  pricePauschal?: number,
  pauschalHours: number = 12,
): number {
  if (einheiten <= 0 || anzahlStunden <= 0) {
    return 0;
  }

  // For flat-rate items (price is 0 but pricePauschal exists), use pauschal directly
  // This applies to Tariff B/10 items like "Aufsperren einer Wohnung" etc.
  if (price === 0 && pricePauschal) {
    return roundCurrency(einheiten * pricePauschal);
  }

  // Round hours according to tariff billing rules
  const billableHours = roundHoursForBilling(anzahlStunden);

  if (billableHours < 5 || !pricePauschal) {
    // Hourly rate for first 4 hours (or if no pauschal defined)
    return roundCurrency(einheiten * billableHours * price);
  } else {
    // Pauschal rate kicks in at hour 5+
    // Each started block (12h or 24h) uses one pauschal
    const pauschalBlocks = Math.ceil(billableHours / pauschalHours);
    return roundCurrency(einheiten * pauschalBlocks * pricePauschal);
  }
}

/**
 * Calculate sum for a custom item (Tarif D)
 */
export function calculateCustomItemSum(
  quantity: number,
  pricePerUnit: number,
): number {
  return roundCurrency(quantity * pricePerUnit);
}

/**
 * Round to 2 decimal places for currency
 */
export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Calculate subtotals grouped by category number
 */
export function calculateSubtotals(
  items: KostenersatzLineItem[],
  rates: KostenersatzRate[],
): Record<string, number> {
  const subtotals: Record<string, number> = {};

  for (const item of items) {
    const rate = rates.find((r) => r.id === item.rateId);
    if (rate) {
      const categoryKey = String(rate.categoryNumber);
      subtotals[categoryKey] = (subtotals[categoryKey] || 0) + item.sum;
    }
  }

  // Round all subtotals
  for (const key of Object.keys(subtotals)) {
    subtotals[key] = roundCurrency(subtotals[key]);
  }

  return subtotals;
}

/**
 * Calculate total sum from items and custom items
 */
export function calculateTotalSum(
  items: KostenersatzLineItem[],
  customItems: KostenersatzCustomItem[],
): number {
  const itemsSum = items.reduce((sum, item) => sum + item.sum, 0);
  const customSum = customItems.reduce((sum, item) => sum + item.sum, 0);
  return roundCurrency(itemsSum + customSum);
}

/**
 * Recalculate a line item's sum based on current rate data
 */
export function recalculateLineItem(
  item: KostenersatzLineItem,
  rate: KostenersatzRate,
  defaultStunden: number,
): KostenersatzLineItem {
  const stunden = item.stundenOverridden ? item.anzahlStunden : defaultStunden;
  // Verbrauchsmaterial (per-unit rates) is independent of the hours.
  const effectiveStunden = effectiveStundenForRate(rate, stunden);
  return {
    ...item,
    anzahlStunden: effectiveStunden,
    sum: calculateItemSum(
      effectiveStunden,
      item.einheiten,
      rate.price,
      rate.pricePauschal,
      rate.pauschalHours,
    ),
  };
}

/**
 * Create an empty calculation with default values
 */
export function createEmptyCalculation(
  createdBy: string,
  rateVersion: string,
  defaultStunden: number = 1,
): Omit<KostenersatzCalculation, 'id'> {
  const now = new Date().toISOString();
  return {
    createdBy,
    createdAt: now,
    updatedAt: now,
    status: 'draft',
    rateVersion,
    comment: '',
    defaultStunden,
    recipient: {
      name: '',
      address: '',
      phone: '',
      email: '',
      paymentMethod: 'rechnung',
    },
    items: [],
    customItems: [],
    subtotals: {},
    totalSum: 0,
  };
}

/**
 * Create a line item from a rate
 */
export function createLineItem(
  rateId: string,
  einheiten: number,
  anzahlStunden: number,
  rate: KostenersatzRate,
  defaultStunden: number,
): KostenersatzLineItem {
  const stundenOverridden = anzahlStunden !== defaultStunden;
  return {
    rateId,
    einheiten,
    anzahlStunden,
    stundenOverridden,
    sum: calculateItemSum(
      anzahlStunden,
      einheiten,
      rate.price,
      rate.pricePauschal,
      rate.pauschalHours,
    ),
  };
}

/**
 * Create an empty custom item
 */
export function createEmptyCustomItem(): KostenersatzCustomItem {
  return {
    description: '',
    unit: '',
    pricePerUnit: 0,
    quantity: 0,
    sum: 0,
  };
}

// ============================================================================
// Formatting Helpers
// ============================================================================

/**
 * Format currency value for display (German locale)
 */
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('de-AT', {
    style: 'currency',
    currency: 'EUR',
  }).format(value);
}

/**
 * Format payment method for display.
 */
export function formatPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case 'bar':
      return 'Bar: Betrag eingehoben';
    case 'kreditkarte':
      return 'Kreditkarte: Betrag eingehoben';
    case 'rechnung':
      return 'Rechnung: Betrag ausständig';
    // Altdaten aus der Zeit mit SumUp-Anbindung
    case 'sumup_online':
      return 'Onlinezahlung (SumUp)';
    case 'sumup_app':
      return 'Kartenzahlung (SumUp)';
  }
}

/**
 * Status für die Anzeige: Eine abgeschlossene Berechnung, die per E-Mail
 * hinausging, heißt „versandt und abgeschlossen". Versände aus der Zeit vor
 * dem Protokoll erkennt sie an `emailSentAt`.
 */
export function getDisplayStatus(
  calculation: Pick<KostenersatzCalculation, 'status' | 'emailSentAt' | 'emailVersand'>,
): CalculationDisplayStatus {
  if (calculation.status === 'draft') return 'draft';
  if (calculation.status === 'sent') return 'sent';
  if (calculation.emailVersand?.length || calculation.emailSentAt) return 'sent';
  return 'completed';
}

/**
 * Versandprotokoll in zeitlicher Reihenfolge. Eine Berechnung, die vor dem
 * Protokoll versandt wurde, kennt nur `emailSentAt` — daraus wird ein Eintrag
 * ohne Empfänger.
 */
export function getEmailHistory(
  calculation: Pick<KostenersatzCalculation, 'emailSentAt' | 'emailVersand'>,
): KostenersatzEmailVersand[] {
  const entries = calculation.emailVersand ?? [];
  if (entries.length === 0) {
    return calculation.emailSentAt ? [{ sentAt: calculation.emailSentAt, to: '' }] : [];
  }
  return [...entries].sort((a, b) => a.sentAt.localeCompare(b.sentAt));
}

/** Gleiche E-Mail-Adresse, ohne Rücksicht auf Groß-/Kleinschreibung und Leerzeichen. */
export function isSameEmail(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

/**
 * Get status color for MUI chips
 */
export function getStatusColor(
  status: CalculationDisplayStatus,
): 'default' | 'primary' | 'success' {
  switch (status) {
    case 'draft':
      return 'default';
    case 'completed':
      return 'primary';
    case 'sent':
      return 'success';
  }
}

// ============================================================================
// Duration Calculation Helper
// ============================================================================

/**
 * Calculate the billable duration in hours between two ISO timestamps.
 * Die erste Stunde zählt immer voll, danach jede angefangene halbe Stunde
 * (wie `roundHoursForBilling`): 13:30–14:31 → 1,5 h, 13:30–15:15 → 2 h.
 */
export function calculateDurationHours(
  startTime: string | undefined,
  endTime: string | undefined,
): number | undefined {
  if (!startTime || !endTime) {
    return undefined;
  }

  try {
    const start = new Date(startTime);
    const end = new Date(endTime);
    const diffMs = end.getTime() - start.getTime();

    if (diffMs <= 0) {
      return undefined;
    }

    return Math.max(1, roundHoursForBilling(diffMs / (1000 * 60 * 60)));
  } catch {
    return undefined;
  }
}
