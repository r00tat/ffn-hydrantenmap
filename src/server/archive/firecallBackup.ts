/**
 * Die Sicherung eines Einsatzes am Server, für die Archivierung ins Drive.
 *
 * Dasselbe Format wie der Export im Browser (`hooks/useExport.ts`), damit die
 * archivierte Datei über „Einsatz importieren" zurückgespielt werden kann.
 * Anders als dort gilt hier:
 *
 * - **Nichts wird weggelassen.** Verlauf, Audit-Log und Anhänge sind immer
 *   drin, denn nach dem Löschen ist die Datei das Einzige, was bleibt.
 * - **Das Admin SDK liest alles**, auch den Kostenersatz und fremde
 *   Audit-Log-Einträge, die ein Benutzer im Browser nicht lesen dürfte.
 * - **Ein Anhang, der sich nicht laden lässt, bricht ab.** Im Browser ist das
 *   eine Warnung; vor einem Löschen wäre es ein stiller Datenverlust. Nur ein
 *   Anhang, den es im Storage gar nicht mehr gibt, ist ein Vermerk — er ist
 *   schon verloren, das Löschen nimmt nichts mehr weg.
 *
 * Die Datenquelle wird hereingereicht (`BackupSource`), damit Sammeln und
 * Zählen ohne Firestore testbar sind; `adminBackupSource` ist die echte.
 */
import 'server-only';

import {
  BACKUP_VERSION,
  type ExportDrawingItem,
  type ExportFirecallAttachment,
  type ExportHistoryEntry,
  type FirecallExport,
} from '../../common/firecallBackup';
import { displayFileName } from '../../common/attachmentName';
import { ARCHIVE_MAX_ATTACHMENT_BYTES, type ArchiveCounts } from '../../common/firecallArchive';
import { mapWithConcurrency } from '../../common/promise';
import type {
  FcAttachment,
  FcItemAttachment,
  FcMarker,
  Firecall,
  FirecallItem,
} from '../../components/firebase/firestore';

/** Die Untersammlungen unter `call/{id}`, die zur Sicherung gehören. */
export const BACKUP_SUBCOLLECTIONS = {
  items: 'item',
  chat: 'chat',
  layers: 'layer',
  mapLayers: 'mapLayer',
  history: 'history',
  locations: 'location',
  kostenersatz: 'kostenersatz',
  auditlog: 'auditlog',
  crew: 'crew',
  atemschutzTrupps: 'atemschutzTrupp',
  atemschutzAusgaben: 'atemschutzAusgabe',
  geraetEinsatz: 'geraetEinsatz',
} as const;

/**
 * Untersammlungen, die bewusst nicht gesichert werden — mit Grund. Der
 * Vollständigkeitstest hält diese Liste zusammen mit `BACKUP_SUBCOLLECTIONS`
 * gegen alle Untersammlungen, die ein Einsatz tatsächlich hat.
 */
export const EXCLUDED_SUBCOLLECTIONS: Record<string, string> = {
  livelocation:
    'Live-Standorte gelten nur während des laufenden Einsatzes (docs/einsatz-backup.md).',
};

export interface StoredDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface StoredFile {
  data: Buffer;
  contentType?: string;
}

/** Zugriff auf die Daten eines Einsatzes; `path` ist relativ zu `call/{id}`. */
export interface BackupSource {
  readFirecall(): Promise<Record<string, unknown> | undefined>;
  readCollection(path: string[], orderBy?: string): Promise<StoredDoc[]>;
  /** Anzahl der Dokumente einer Sammlung, unabhängig vom Lesen gezählt. */
  countCollection(path: string[]): Promise<number>;
  /** Alle Untersammlungen direkt unter dem Einsatz. */
  listSubcollections(): Promise<string[]>;
  /** `undefined`, wenn die Datei im Storage nicht (mehr) existiert. */
  downloadFile(url: string): Promise<StoredFile | undefined>;
}

/** Ein eingebetteter Anhang, zusätzlich als eigene Datei fürs Drive. */
export interface BackupAttachmentFile {
  /** Dateiname im Ordner „Anhänge", eindeutig je Einsatz. */
  name: string;
  data: Buffer;
  contentType?: string;
  /** Element bzw. „Einsatz", zu dem der Anhang gehört. */
  source: string;
}

export interface CollectedBackup {
  backup: FirecallExport;
  counts: ArchiveCounts;
  attachmentFiles: BackupAttachmentFile[];
  /**
   * Dateiname im Ordner „Anhänge" je eingebettetem Anhang der Sicherung
   * (Schlüssel ist das Objekt in `backup`). Darüber verlinkt der Bericht die
   * Datei im Drive; Namen allein sind nicht eindeutig.
   */
  attachmentFileNames: Map<object, string>;
  /** Verweise auf Dateien, die es im Storage nicht mehr gibt. */
  missingAttachments: string[];
}

export class ArchiveError extends Error {
  constructor(
    readonly code:
      | 'firecallNotFound'
      | 'attachmentFailed'
      | 'attachmentsTooLarge'
      | 'unknownSubcollection'
      | 'verificationFailed'
      | 'notArchived'
      | 'notReadOnly'
      | 'driveNotConfigured',
    message: string,
  ) {
    super(message);
    this.name = 'ArchiveError';
  }
}

const CONCURRENCY = 5;

/**
 * Firestore-Werte JSON-fest machen, wie der Browser-Export sie schreibt:
 * Zeitstempel als `{ seconds, nanoseconds }`, Geopunkte als
 * `{ latitude, longitude }`. Das Admin SDK serialisierte Zeitstempel sonst
 * mit Unterstrich (`_seconds`), und der Import schriebe eine andere Form
 * zurück als der Browser.
 */
export function toPlain(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(toPlain);
  if (Buffer.isBuffer(value)) return value.toString('base64');
  const v = value as Record<string, unknown> & {
    toDate?: () => Date;
    seconds?: number;
    nanoseconds?: number;
    latitude?: number;
    longitude?: number;
    path?: string;
    firestore?: unknown;
  };
  if (typeof v.toDate === 'function' && typeof v.seconds === 'number') {
    return { seconds: v.seconds, nanoseconds: v.nanoseconds ?? 0 };
  }
  if (
    v.constructor?.name === 'GeoPoint' &&
    typeof v.latitude === 'number' &&
    typeof v.longitude === 'number'
  ) {
    return { latitude: v.latitude, longitude: v.longitude };
  }
  if (v.constructor?.name === 'DocumentReference' && typeof v.path === 'string') {
    return v.path;
  }
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(v)) {
    out[key] = toPlain(inner);
  }
  return out;
}

function withId<T>(d: StoredDoc): T {
  return { ...(toPlain(d.data) as object), id: d.id } as T;
}

/** Striche liegen flach als `[lat, lng, lat, lng, …]`, exportiert als Paare. */
function strokeFromDoc(d: StoredDoc) {
  const raw = toPlain(d.data) as { points?: number[] } & Record<string, unknown>;
  const flat = raw.points ?? [];
  const points: number[][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    points.push([flat[i], flat[i + 1]]);
  }
  return { ...raw, points, id: d.id };
}

async function readItemsWithStrokes(
  source: BackupSource,
  basePath: string[],
): Promise<{ items: (FirecallItem | ExportDrawingItem)[]; strokes: number }> {
  const docs = await source.readCollection([...basePath, BACKUP_SUBCOLLECTIONS.items]);
  let strokes = 0;
  const items = await mapWithConcurrency(docs, CONCURRENCY, async (d) => {
    const item = withId<FirecallItem>(d);
    if (item.type !== 'drawing') return item;
    const strokeDocs = await source.readCollection(
      [...basePath, BACKUP_SUBCOLLECTIONS.items, d.id, 'stroke'],
      'order',
    );
    strokes += strokeDocs.length;
    return { ...item, strokes: strokeDocs.map(strokeFromDoc) } as unknown as ExportDrawingItem;
  });
  return { items, strokes };
}

/**
 * Eindeutiger Dateiname im Ordner „Anhänge". Zwei Marker dürfen gleich
 * benannte Fotos tragen; im Drive stünden sonst zwei Dateien mit demselben
 * Namen, und niemand wüsste, welche zu welchem Marker gehört.
 */
function uniqueName(used: Set<string>, name: string): string {
  let candidate = name || 'Anhang';
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const dot = name.lastIndexOf('.');
    candidate = dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
    n += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/** Name eines Anhangs aus seiner Storage-Adresse. */
export function attachmentFileName(url: string): string {
  const withoutQuery = url.split('?')[0];
  const last = decodeURIComponent(withoutQuery.split('/').pop() ?? withoutQuery);
  // Download-URLs kodieren den ganzen Pfad in einem Segment: …/o/firecall%2F…
  return displayFileName(last.split('/').pop() ?? last);
}

export interface CollectOptions {
  /**
   * Anhänge herunterladen und einbetten (Vorgabe). Der PDF-Export der
   * Druckseite braucht nur ihre Namen; ohne Download bleibt jeder Anhang als
   * Eintrag mit Namen, aber ohne Daten stehen.
   */
  attachmentData?: boolean;
}

export async function collectFirecallBackup(
  firecallId: string,
  source: BackupSource,
  options: CollectOptions = {},
): Promise<CollectedBackup> {
  const withData = options.attachmentData !== false;
  const firecallData = await source.readFirecall();
  if (!firecallData) {
    throw new ArchiveError('firecallNotFound', `firecall ${firecallId} not found`);
  }
  const firecall = toPlain(firecallData) as Firecall;

  // Eine Untersammlung, die hier niemand kennt, wäre still nicht gesichert —
  // genau der Fehler, der mit `geraetEinsatz` passiert ist. Lieber abbrechen.
  const known = new Set<string>([
    ...Object.values(BACKUP_SUBCOLLECTIONS),
    ...Object.keys(EXCLUDED_SUBCOLLECTIONS),
  ]);
  const unknown = (await source.listSubcollections()).filter((c) => !known.has(c));
  if (unknown.length > 0) {
    throw new ArchiveError(
      'unknownSubcollection',
      `firecall ${firecallId} has subcollections the archive does not know: ${unknown.join(', ')}`,
    );
  }

  const read = <T>(name: string) =>
    source.readCollection([name]).then((docs) => docs.map((d) => withId<T>(d)));

  const S = BACKUP_SUBCOLLECTIONS;
  const [
    current,
    chat,
    layers,
    mapLayers,
    historyDocs,
    locations,
    kostenersatz,
    auditlog,
    crew,
    atemschutzTrupps,
    atemschutzAusgaben,
    geraetEinsatz,
  ] = await Promise.all([
    readItemsWithStrokes(source, []),
    read<FirecallExport['chat'][number]>(S.chat),
    read<FirecallExport['layers'][number]>(S.layers),
    read<NonNullable<FirecallExport['mapLayers']>[number]>(S.mapLayers),
    source.readCollection([S.history]),
    read<FirecallExport['locations'][number]>(S.locations),
    read<FirecallExport['kostenersatz'][number]>(S.kostenersatz),
    read<FirecallExport['auditlog'][number]>(S.auditlog),
    read<NonNullable<FirecallExport['crew']>[number]>(S.crew),
    read<NonNullable<FirecallExport['atemschutzTrupps']>[number]>(S.atemschutzTrupps),
    read<NonNullable<FirecallExport['atemschutzAusgaben']>[number]>(S.atemschutzAusgaben),
    read<NonNullable<FirecallExport['geraetEinsatz']>[number]>(S.geraetEinsatz),
  ]);

  let historyItems = 0;
  const history: ExportHistoryEntry[] = await mapWithConcurrency(
    historyDocs,
    CONCURRENCY,
    async (h) => {
      const base = [S.history, h.id];
      const [snapshot, snapshotLayers] = await Promise.all([
        readItemsWithStrokes(source, base),
        source.readCollection([...base, S.layers]),
      ]);
      historyItems += snapshot.items.length;
      return {
        ...withId<ExportHistoryEntry>(h),
        snapshotItems: snapshot.items,
        snapshotLayers: snapshotLayers.map((d) => withId(d)),
      };
    },
  );

  // Anhänge: eingebettet in die Sicherung und als eigene Dateien fürs Drive.
  const attachmentFiles: BackupAttachmentFile[] = [];
  const missingAttachments: string[] = [];
  const usedNames = new Set<string>();
  const attachmentFileNames = new Map<object, string>();
  let totalBytes = 0;

  const download = async (url: string, sourceLabel: string) => {
    if (!withData) {
      const name = uniqueName(usedNames, attachmentFileName(url));
      return { name, file: { data: Buffer.alloc(0) } as StoredFile };
    }
    let file: StoredFile | undefined;
    try {
      file = await source.downloadFile(url);
    } catch (err) {
      throw new ArchiveError(
        'attachmentFailed',
        `attachment ${url} of ${sourceLabel} could not be downloaded: ${err}`,
      );
    }
    if (!file) {
      missingAttachments.push(url);
      return undefined;
    }
    totalBytes += file.data.length;
    if (totalBytes > ARCHIVE_MAX_ATTACHMENT_BYTES) {
      throw new ArchiveError(
        'attachmentsTooLarge',
        `attachments of firecall ${firecallId} exceed ${ARCHIVE_MAX_ATTACHMENT_BYTES} bytes`,
      );
    }
    const name = attachmentFileName(url);
    const fileName = uniqueName(usedNames, name);
    attachmentFiles.push({
      name: fileName,
      data: file.data,
      contentType: file.contentType,
      source: sourceLabel,
    });
    return { name, fileName, file };
  };

  const items = await mapWithConcurrency(current.items, CONCURRENCY, async (item) => {
    if (item.type !== 'marker') return item;
    const marker = item as FcMarker;
    if (!marker.attachments?.length) return item;
    const embedded: FcItemAttachment[] = [];
    for (const attachment of marker.attachments) {
      if (typeof attachment !== 'string') {
        // Schon eingebettet (Altbestand aus einem Import ohne Storage).
        embedded.push(attachment);
        continue;
      }
      const result = await download(attachment, marker.name || marker.id || 'Marker');
      if (!result) {
        // Weg ist weg — der Verweis bleibt stehen, die Archivierung vermerkt ihn.
        embedded.push(attachment);
        continue;
      }
      const entry: FcAttachment = {
        name: result.name,
        mimeType: result.file.contentType,
        data: result.file.data.toString('base64'),
      };
      if (result.fileName) attachmentFileNames.set(entry, result.fileName);
      embedded.push(entry);
    }
    return { ...marker, attachments: embedded };
  });

  const firecallAttachments: ExportFirecallAttachment[] = [];
  for (const url of firecall.attachments ?? []) {
    const result = await download(url, 'Einsatz');
    if (!result) continue;
    const entry: ExportFirecallAttachment = {
      name: result.name,
      mimeType: result.file.contentType,
      data: result.file.data.toString('base64'),
      originalUrl: url,
    };
    if (result.fileName) attachmentFileNames.set(entry, result.fileName);
    firecallAttachments.push(entry);
  }

  const backup: FirecallExport = {
    ...firecall,
    id: firecallId,
    backupVersion: BACKUP_VERSION,
    items,
    chat,
    layers,
    mapLayers,
    history,
    locations,
    kostenersatz,
    auditlog,
    crew,
    atemschutzTrupps,
    atemschutzAusgaben,
    geraetEinsatz,
    firecallAttachments,
  };

  const counts = countBackup(backup);
  // Striche und Verlaufselemente einmal beim Lesen gezählt, einmal aus der
  // fertigen Datei — ein Unterschied hieße, dass beim Zusammenbauen etwas
  // verloren ging.
  if (counts.strokes !== current.strokes || counts.historyItems !== historyItems) {
    throw new ArchiveError(
      'verificationFailed',
      `backup of ${firecallId} lost strokes or history items while assembling`,
    );
  }

  return { backup, counts, attachmentFiles, attachmentFileNames, missingAttachments };
}

function strokesOf(items: (FirecallItem | ExportDrawingItem)[] = []): number {
  return items.reduce(
    (sum, item) =>
      sum + (item.type === 'drawing' ? ((item as ExportDrawingItem).strokes?.length ?? 0) : 0),
    0,
  );
}

/** Eingebettete Anhänge (mit Daten) an Markern und am Einsatz. */
function embeddedAttachments(backup: FirecallExport): number {
  const atMarkers = backup.items.reduce((sum, item) => {
    if (item.type !== 'marker') return sum;
    return (
      sum +
      ((item as FcMarker).attachments ?? []).filter((a) => typeof a !== 'string' && !!a.data).length
    );
  }, 0);
  return atMarkers + (backup.firecallAttachments ?? []).filter((a) => !!a.data).length;
}

/** Was eine Sicherung enthält — für den Archivvermerk und für die Prüfung. */
export function countBackup(backup: FirecallExport): ArchiveCounts {
  const history = backup.history ?? [];
  return {
    items: backup.items?.length ?? 0,
    strokes: strokesOf(backup.items),
    layers: backup.layers?.length ?? 0,
    mapLayers: backup.mapLayers?.length ?? 0,
    locations: backup.locations?.length ?? 0,
    chat: backup.chat?.length ?? 0,
    crew: backup.crew?.length ?? 0,
    atemschutzTrupps: backup.atemschutzTrupps?.length ?? 0,
    atemschutzAusgaben: backup.atemschutzAusgaben?.length ?? 0,
    geraetEinsatz: backup.geraetEinsatz?.length ?? 0,
    kostenersatz: backup.kostenersatz?.length ?? 0,
    auditlog: backup.auditlog?.length ?? 0,
    history: history.length,
    historyItems: history.reduce((sum, h) => sum + (h.snapshotItems?.length ?? 0), 0),
    attachments: embeddedAttachments(backup),
  };
}

/**
 * Zählt den Einsatz in Firestore, unabhängig vom Lesen der Sicherung: über
 * Aggregationsabfragen. Die Prüfung hält beide Zählungen gegeneinander.
 *
 * `attachments` lässt sich so nicht zählen — die Verweise stehen in den
 * Dokumenten. Es wird aus den gelesenen Verweisen abzüglich der im Storage
 * fehlenden Dateien übernommen und separat gegen die Datei geprüft.
 */
export async function countFirecallInFirestore(
  source: BackupSource,
  drawingIds: string[],
  historyIds: string[],
): Promise<Omit<ArchiveCounts, 'attachments'>> {
  const S = BACKUP_SUBCOLLECTIONS;
  const count = (path: string[]) => source.countCollection(path);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const [
    items,
    layers,
    mapLayers,
    locations,
    chat,
    crew,
    atemschutzTrupps,
    atemschutzAusgaben,
    geraetEinsatz,
    kostenersatz,
    auditlog,
    history,
    strokes,
    historyItems,
  ] = await Promise.all([
    count([S.items]),
    count([S.layers]),
    count([S.mapLayers]),
    count([S.locations]),
    count([S.chat]),
    count([S.crew]),
    count([S.atemschutzTrupps]),
    count([S.atemschutzAusgaben]),
    count([S.geraetEinsatz]),
    count([S.kostenersatz]),
    count([S.auditlog]),
    count([S.history]),
    mapWithConcurrency(drawingIds, CONCURRENCY, (id) => count([S.items, id, 'stroke'])).then(sum),
    mapWithConcurrency(historyIds, CONCURRENCY, (id) => count([S.history, id, S.items])).then(sum),
  ]);
  return {
    items,
    strokes,
    layers,
    mapLayers,
    locations,
    chat,
    crew,
    atemschutzTrupps,
    atemschutzAusgaben,
    geraetEinsatz,
    kostenersatz,
    auditlog,
    history,
    historyItems,
  };
}
