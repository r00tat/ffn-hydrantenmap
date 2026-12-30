/**
 * Layout of the firecall dashboard (`/einsatz/<id>/details`): which widgets, in
 * which order and size. Pure logic, see docs/einsatz-dashboard.md.
 */
import { applyVisibleOrder, moveFavorite } from './menuFavorites';

/** S: one cell, M: two by two cells, L: full width with the whole section. */
export type WidgetSize = 'S' | 'M' | 'L';

/**
 * All widgets with their sizes; the first one is used when a widget is added.
 * The IDs are persisted in `userSettings/{uid}.firecallDashboard` and are the
 * anchors of the page — never rename them.
 */
export const WIDGET_SIZES = {
  times: ['S', 'M'],
  overview: ['S', 'M'],
  alarm: ['S', 'M', 'L'],
  strength: ['S', 'M', 'L'],
  crew: ['S', 'M', 'L'],
  dispatch: ['S', 'M', 'L'],
  scba: ['S', 'M', 'L'],
  scbaStaging: ['S', 'M', 'L'],
  weather: ['S', 'M'],
  diary: ['S', 'M', 'L'],
  businessLog: ['S', 'M', 'L'],
  locations: ['S', 'M', 'L'],
  files: ['S', 'M', 'L'],
  equipment: ['S', 'M', 'L'],
  tripLog: ['S', 'M', 'L'],
  'kostenersatz-section': ['S', 'M', 'L'],
  map: ['M', 'L'],
  quickLinks: ['M'],
  offline: ['L'],
  driveFiles: ['S', 'M', 'L'],
  gasMeasurement: ['S', 'M', 'L'],
  radiationMeasurement: ['S', 'M', 'L'],
  riskObjects: ['S', 'M'],
  aiAssistant: ['S', 'M'],
  waterLevels: ['S', 'M'],
  waterSupply: ['S', 'M'],
  traffic: ['S', 'M', 'L'],
  hazmatSearch: ['S', 'M'],
  vehicleLookup: ['M', 'L'],
  liveLocations: ['S', 'M'],
  report: ['S', 'M'],
} as const satisfies Record<string, readonly WidgetSize[]>;

export type WidgetId = keyof typeof WIDGET_SIZES;
export const WIDGET_IDS = Object.keys(WIDGET_SIZES) as WidgetId[];

export interface PlacedWidget {
  /** A plain string: a newer app version may have stored a widget unknown here. */
  id: string;
  size: WidgetSize;
}

const place = (size: WidgetSize, ...ids: WidgetId[]): PlacedWidget[] =>
  ids.map((id) => ({ id, size }));

export const DASHBOARD_TEMPLATES = {
  /** A running firecall, seen by anyone. */
  standard: [
    ...place('S', 'times', 'strength', 'scba', 'weather'),
    ...place('M', 'overview', 'alarm', 'diary', 'crew'),
    ...place('S', 'locations', 'files', 'equipment', 'tripLog'),
  ],
  /** Incident command. */
  command: [
    ...place('L', 'map'),
    ...place('S', 'times', 'strength', 'scba', 'weather'),
    ...place('M', 'diary', 'locations'),
    ...place('S', 'alarm', 'crew', 'dispatch'),
    ...place('M', 'businessLog'),
  ],
  /** Breathing apparatus. */
  scba: [
    ...place('M', 'scba', 'scbaStaging'),
    ...place('S', 'times', 'strength', 'weather', 'crew'),
    ...place('M', 'diary', 'equipment'),
  ],
  /** Paperwork after the firecall. */
  followUp: [
    ...place('S', 'times', 'alarm', 'diary', 'locations'),
    ...place('M', 'overview', 'tripLog', 'kostenersatz-section', 'equipment', 'files', 'driveFiles', 'report', 'quickLinks'),
  ],
} as const satisfies Record<string, readonly PlacedWidget[]>;

export type DashboardTemplateId = keyof typeof DASHBOARD_TEMPLATES;
export const DASHBOARD_TEMPLATE_IDS = Object.keys(DASHBOARD_TEMPLATES) as DashboardTemplateId[];

/** As stored in `userSettings/{uid}.firecallDashboard`. */
export interface StoredDashboard {
  template: DashboardTemplateId;
  /** Missing while the template is unchanged, so later changes to it arrive. */
  widgets?: PlacedWidget[];
}

export interface DashboardLayout {
  template: DashboardTemplateId;
  widgets: readonly PlacedWidget[];
  customized: boolean;
}

const has = (object: object, key: unknown): boolean =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);

export function isWidgetId(id: unknown): id is WidgetId {
  return has(WIDGET_SIZES, id);
}

export function widgetSizes(id: string): readonly WidgetSize[] {
  return isWidgetId(id) ? WIDGET_SIZES[id] : [];
}

/** The size a widget expands to. */
export function largestSize(id: WidgetId): WidgetSize {
  return widgetSizes(id).at(-1)!;
}

const SIZES: readonly unknown[] = ['S', 'M', 'L'];

/** Reads the stored value tolerantly; anything unusable means the default. */
export function normalizeDashboard(value: unknown): DashboardLayout {
  const stored = (value ?? {}) as { template?: unknown; widgets?: unknown };
  const template = has(DASHBOARD_TEMPLATES, stored.template)
    ? (stored.template as DashboardTemplateId)
    : 'standard';
  if (!Array.isArray(stored.widgets)) {
    return { template, widgets: DASHBOARD_TEMPLATES[template], customized: false };
  }
  const seen = new Set<string>();
  const widgets: PlacedWidget[] = [];
  for (const entry of stored.widgets as unknown[]) {
    const { id, size } = (entry ?? {}) as { id?: unknown; size?: unknown };
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    seen.add(id);
    const sizes: readonly unknown[] = isWidgetId(id) ? WIDGET_SIZES[id] : SIZES;
    widgets.push({ id, size: (sizes.includes(size) ? size : sizes[0]) as WidgetSize });
  }
  return { template, widgets, customized: true };
}

function sameWidgets(a: readonly PlacedWidget[], b: readonly PlacedWidget[]): boolean {
  return a.length === b.length && a.every((w, i) => w.id === b[i].id && w.size === b[i].size);
}

export function toStoredDashboard(
  template: DashboardTemplateId,
  widgets: readonly PlacedWidget[],
): StoredDashboard {
  return sameWidgets(widgets, DASHBOARD_TEMPLATES[template])
    ? { template }
    : { template, widgets: widgets.map(({ id, size }) => ({ id, size })) };
}

function withOrder(list: readonly PlacedWidget[], ids: string[]): readonly PlacedWidget[] {
  const byId = new Map(list.map((w) => [w.id, w]));
  return ids.every((id, i) => id === list[i]?.id) ? list : ids.map((id) => byId.get(id)!);
}

/** Swaps with the next displayed neighbour; hidden widgets are skipped. */
export function moveWidget(
  list: readonly PlacedWidget[],
  id: string,
  delta: number,
  shown: readonly string[],
): readonly PlacedWidget[] {
  return withOrder(list, moveFavorite(list.map((w) => w.id), id, delta, new Set(shown)));
}

/** Takes over a new order of the displayed widgets. */
export function reorderWidgets(
  list: readonly PlacedWidget[],
  visibleOrder: string[],
): readonly PlacedWidget[] {
  return withOrder(list, applyVisibleOrder(list.map((w) => w.id), visibleOrder));
}

export function resizeWidget(
  list: readonly PlacedWidget[],
  id: string,
  size: WidgetSize,
): readonly PlacedWidget[] {
  if (!widgetSizes(id).includes(size)) return list;
  return list.map((w) => (w.id === id ? { ...w, size } : w));
}

export function addWidget(list: readonly PlacedWidget[], id: WidgetId): readonly PlacedWidget[] {
  return list.some((w) => w.id === id) ? list : [...list, { id, size: WIDGET_SIZES[id][0] }];
}

export function removeWidget(list: readonly PlacedWidget[], id: string): readonly PlacedWidget[] {
  return list.filter((w) => w.id !== id);
}
