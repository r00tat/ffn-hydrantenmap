/**
 * Inhalt des Archiv-PDFs („Einsatzbericht"), gebaut aus genau der Sicherung,
 * die ins Drive geht. Bericht und Sicherung können so nicht auseinanderlaufen.
 *
 * Warum ein eigenes Modell statt der Druckseite: Die Druckseite rendert im
 * Browser über html2canvas *ein* Bild der ganzen Seite. Bei großen Einsätzen
 * überschreitet das die Canvas-Grenzen der Browser, und Seiten bleiben leer —
 * ohne Fehlermeldung. Für ein Archiv, nach dem der Einsatz gelöscht wird, ist
 * das nicht tragbar (docs/einsatz-archiv.md).
 *
 * Vollständigkeit ist hier eine Eigenschaft der Bauweise, nicht der Sorgfalt:
 *
 * - Jeder Datensatz jeder Untersammlung wird eine Zeile.
 * - Felder, die eine Tabelle nicht als eigene Spalte führt, landen in der
 *   Spalte „Weitere Angaben" — ein neues Feld fehlt also nie still.
 * - Jede Zeile nennt einen kennzeichnenden Text (`required`), und die
 *   Archivierung sucht jeden davon im Text des fertigen PDFs.
 *
 * Deutsch und ohne Übersetzung: Der Bericht ist ein Dokument der Feuerwehr
 * für ihre Ablage, unabhängig davon, in welcher Sprache der Auslösende die
 * App benutzt — wie der Sybos-Übertrag (docs/sybos-uebertrag.md).
 */
import type { ExportDrawingItem, FirecallExport } from '../../common/firecallBackup';
import type {
  Diary,
  FcMarker,
  FirecallItem,
  GeschaeftsbuchEintrag,
} from '../../components/firebase/firestore';

export interface ReportTable {
  title: string;
  /** Hinweis unter dem Titel, etwa warum etwas nur gezählt wird. */
  note?: string;
  columns: { label: string; weight: number }[];
  rows: string[][];
  /** Je Zelle ein Link, parallel zu `rows`; fehlt, wenn die Tabelle keine Links hat. */
  links?: (string | undefined)[][];
}

export interface ArchiveReport {
  title: string;
  facts: { label: string; value: string }[];
  texts: { title: string; text: string }[];
  tables: ReportTable[];
  /** Je Datensatz ein Text, der im PDF stehen muss. */
  required: { section: string; text: string }[];
}

export interface ArchiveReportContext {
  generatedAt: string;
  generatedBy: string;
  groupName?: string;
  /** Link in den Drive-Ordner mit den Fotos des Einsatzes. */
  photoFolderUrl?: string;
  timeZone?: string;
  /**
   * Archiv (Vorgabe) oder PDF-Export der Druckseite. Beide nutzen denselben
   * Bericht; nur die Angaben zum Entstehen und zu den Anhängen unterscheiden
   * sich, weil beim Export kein Archivordner daneben liegt.
   */
  purpose?: 'archive' | 'export';
  /**
   * Link auf die Datei eines eingebetteten Anhangs im Drive (Schlüssel ist
   * das Objekt in der Sicherung). Nur beim Archivieren: Die Anhänge sind dann
   * schon hochgeladen, bevor der Bericht entsteht.
   */
  attachmentUrl?: (attachment: object) => string | undefined;
}

const TIME_ZONE = 'Europe/Vienna';

/**
 * Nur Zeichen, die die Standardschrift Helvetica (WinAnsi) darstellen kann.
 * Alles andere — Emojis, Pfeile — zeichnete react-pdf als Kästchen, und die
 * Textprüfung fände es nicht wieder. Der Originaltext steht in der Sicherung.
 */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export function pdfSafeText(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '\n' || ch === '\t') out += ch;
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (code >= 0xa0 && code <= 0xff) out += ch;
    else if (WIN_ANSI_EXTRA.has(ch)) out += ch;
    else if (code === 0x2192) out += '->';
    else if (code === 0x2190) out += '<-';
    else if (code === 0x2264) out += '<=';
    else if (code === 0x2265) out += '>=';
    else if (code === 0x2212) out += '-';
    else out += '?';
  }
  return out;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export function formatDate(value: unknown, timeZone = TIME_ZONE): string {
  if (value === undefined || value === null || value === '') return '';
  let date: Date | undefined;
  if (typeof value === 'string' && ISO_DATE.test(value)) date = new Date(value);
  else if (
    typeof value === 'object' &&
    typeof (value as { seconds?: unknown }).seconds === 'number'
  ) {
    date = new Date((value as { seconds: number }).seconds * 1000);
  }
  if (!date || Number.isNaN(date.getTime())) return formatValue(value);
  return new Intl.DateTimeFormat('de-AT', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Ein beliebiger Wert als lesbarer Text, verschachtelt kompakt. */
export function formatValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return ISO_DATE.test(value) ? formatDate(value) : value;
  }
  if (Array.isArray(value)) {
    return value
      .map((v) => (v !== null && typeof v === 'object' ? `[${formatValue(v)}]` : formatValue(v)))
      .filter((v) => v !== '')
      .join(', ');
  }
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (typeof v.seconds === 'number' && Object.keys(v).length <= 2) return formatDate(v);
    return Object.entries(v)
      .filter(([, inner]) => inner !== undefined && inner !== null && inner !== '')
      .map(([key, inner]) => `${key}: ${formatValue(inner)}`)
      .join('; ');
  }
  return String(value);
}

/**
 * Felder, die nie in „Weitere Angaben" gehören: technische Kennungen und
 * Darstellungsdetails der Karte, die für den Bericht nichts aussagen. Sie
 * stehen unverändert in der Sicherung.
 */
const TECHNICAL_FIELDS = new Set([
  'id',
  'editable',
  'draggable',
  'zIndex',
  'original',
  'strokes',
  'data',
  'syncRev',
  'source',
  'mcpClientId',
]);

/** Alle übrigen Felder eines Datensatzes als „Feld: Wert; …". */
export function remainingFields(record: object, shown: readonly string[]): string {
  const skip = new Set([...shown, ...TECHNICAL_FIELDS]);
  return Object.entries(record as Record<string, unknown>)
    .filter(
      ([key, value]) => !skip.has(key) && value !== undefined && value !== null && value !== '',
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}: ${formatValue(value)}`)
    .filter((entry) => !entry.endsWith(': '))
    .join('; ');
}

const ITEM_TYPE_LABELS: Record<string, string> = {
  marker: 'Marker',
  vehicle: 'Fahrzeug',
  tacticalUnit: 'Taktische Einheit',
  rohr: 'Rohr',
  line: 'Linie',
  connection: 'Leitung',
  area: 'Fläche',
  circle: 'Kreis',
  hydrant: 'Hydrant',
  drawing: 'Zeichnung',
  assp: 'Atemschutzsammelplatz',
  el: 'Einsatzleitung',
  spectrum: 'Messung',
  wasserstand: 'Wasserstand',
  damm: 'Damm',
  location: 'Ort',
};

function itemTypeLabel(type: string): string {
  return ITEM_TYPE_LABELS[type] ?? type;
}

function position(item: { lat?: number; lng?: number }): string {
  return typeof item.lat === 'number' && typeof item.lng === 'number'
    ? `${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}`
    : '';
}

/** Kennzeichnender Text einer Zeile: der erste nicht leere Wert. */
function keyText(...candidates: unknown[]): string {
  for (const c of candidates) {
    const text = pdfSafeText(formatValue(c)).trim();
    // Zu kurze Texte (eine Nummer) fänden sich im PDF ohnehin irgendwo und
    // bewiesen nichts.
    if (text.replace(/\s+/g, '').length >= 3) return text.slice(0, 120);
  }
  return '';
}

function sortByDate<T>(records: T[], get: (r: T) => unknown): T[] {
  const key = (r: T) => {
    const v = get(r);
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object' && typeof (v as { seconds?: number }).seconds === 'number') {
      return new Date((v as { seconds: number }).seconds * 1000).toISOString();
    }
    return '';
  };
  return [...records].sort((a, b) => key(a).localeCompare(key(b)));
}

export function buildArchiveReport(
  backup: FirecallExport,
  ctx: ArchiveReportContext,
): ArchiveReport {
  const tables: ReportTable[] = [];
  const required: ArchiveReport['required'] = [];
  const isExport = ctx.purpose === 'export';

  /** Tabelle anlegen; `key` liefert je Datensatz den Prüftext. */
  function addTable<T>(
    title: string,
    records: T[],
    columns: {
      label: string;
      weight?: number;
      value: (r: T) => unknown;
      link?: (r: T) => string | undefined;
    }[],
    key: (r: T) => string,
    note?: string,
  ) {
    if (records.length === 0) return;
    const hasLinks = columns.some((c) => c.link);
    tables.push({
      title,
      note,
      columns: columns.map((c) => ({ label: c.label, weight: c.weight ?? 1 })),
      rows: records.map((r) =>
        columns.map((c) => {
          const v = c.value(r);
          return pdfSafeText(typeof v === 'string' ? v : formatValue(v));
        }),
      ),
      ...(hasLinks ? { links: records.map((r) => columns.map((c) => c.link?.(r))) } : {}),
    });
    for (const r of records) {
      const text = key(r);
      if (text) required.push({ section: title, text });
    }
  }

  const layerName = new Map((backup.layers ?? []).map((l) => [l.id, l.name]));
  const active = backup.items.filter((i) => i.deleted !== true);
  const deleted = backup.items.filter((i) => i.deleted === true);
  const byType = (types: string[]) => active.filter((i) => types.includes(i.type));

  // Einsatz selbst: bekannte Felder mit Namen, alle übrigen generisch.
  const shownFirecall = [
    'name',
    'date',
    'art',
    'group',
    'fw',
    'description',
    'eintreffen',
    'abruecken',
    'alarmierung',
    'sybosEinsatzablauf',
    'sybosTaetigkeit',
    'attachments',
    'items',
    'chat',
    'layers',
    'mapLayers',
    'history',
    'locations',
    'kostenersatz',
    'auditlog',
    'crew',
    'atemschutzTrupps',
    'atemschutzAusgaben',
    'geraetEinsatz',
    'firecallAttachments',
    'backupVersion',
    'omitted',
    'archive',
    'deleted',
  ];
  const facts: ArchiveReport['facts'] = [
    { label: 'Einsatz', value: backup.name },
    { label: 'Datum', value: formatDate(backup.date) },
    { label: 'Art', value: backup.art ?? 'einsatz' },
    { label: 'Gruppe', value: ctx.groupName ?? backup.group ?? '' },
    { label: 'Feuerwehr', value: backup.fw ?? '' },
    { label: 'Alarmierung', value: formatDate(backup.alarmierung) },
    { label: 'Eintreffen', value: formatDate(backup.eintreffen) },
    { label: 'Abrücken', value: formatDate(backup.abruecken) },
    { label: 'Beschreibung', value: backup.description ?? '' },
    { label: 'Weitere Angaben', value: remainingFields(backup, shownFirecall) },
    { label: 'Fotos im Drive', value: ctx.photoFolderUrl ?? '' },
    { label: 'Einsatz-ID', value: backup.id ?? '' },
    ...(isExport
      ? [{ label: 'Erstellt', value: `${formatDate(ctx.generatedAt)} von ${ctx.generatedBy}` }]
      : [
          {
            label: 'Archiviert',
            value: `${formatDate(ctx.generatedAt)} von ${ctx.generatedBy}`,
          },
          {
            label: 'Nicht im Archiv',
            value:
              'Live-Standorte (nur während des Einsatzes). Fahrtenbuch, Füllprotokoll und Mängel liegen bei der Gruppe. Einsatz-Fotos bleiben im Foto-Ordner im Drive.',
          },
        ]),
  ]
    .filter((f) => f.value)
    .map((f) => ({ label: f.label, value: pdfSafeText(f.value) }));
  required.push({ section: 'Einsatz', text: pdfSafeText(backup.name) });

  const texts = [
    { title: 'Einsatzablauf', text: backup.sybosEinsatzablauf ?? '' },
    { title: 'Tätigkeit', text: backup.sybosTaetigkeit ?? '' },
  ]
    .filter((t) => t.text.trim())
    .map((t) => ({ title: t.title, text: pdfSafeText(t.text) }));
  for (const t of texts) required.push({ section: t.title, text: t.text.slice(0, 120) });

  const unitFields = [
    'type',
    'name',
    'fw',
    'besatzung',
    'ats',
    'alarmierung',
    'eintreffen',
    'abruecken',
    'lat',
    'lng',
    'layer',
    'beschreibung',
  ];
  addTable(
    'Einsatzmittel',
    byType(['vehicle', 'tacticalUnit']),
    [
      { label: 'Art', value: (i) => itemTypeLabel(i.type) },
      { label: 'Name', weight: 1.5, value: (i) => i.name },
      { label: 'Feuerwehr', value: (i) => (i as { fw?: string }).fw },
      { label: 'Besatzung', value: (i) => (i as { besatzung?: unknown }).besatzung },
      { label: 'ATS', value: (i) => (i as { ats?: unknown }).ats },
      { label: 'Alarmiert', value: (i) => formatDate((i as { alarmierung?: string }).alarmierung) },
      {
        label: 'Eingetroffen',
        value: (i) => formatDate((i as { eintreffen?: string }).eintreffen),
      },
      { label: 'Abgerückt', value: (i) => formatDate((i as { abruecken?: string }).abruecken) },
      // The check text falls back to the description when the name is too
      // short (e.g. "VF"), so the description must be visible in the PDF.
      { label: 'Beschreibung', weight: 1.5, value: (i) => i.beschreibung },
      { label: 'Weitere Angaben', weight: 2, value: (i) => remainingFields(i, unitFields) },
    ],
    (i) => keyText(i.name, i.beschreibung),
  );

  addTable(
    'Besatzung',
    backup.crew ?? [],
    [
      { label: 'Name', weight: 1.5, value: (c) => c.name },
      { label: 'Fahrzeug', value: (c) => c.vehicleName },
      { label: 'Funktion', value: (c) => c.funktion },
      {
        label: 'Weitere Angaben',
        weight: 2.5,
        value: (c) =>
          remainingFields(c, ['name', 'vehicleName', 'funktion', 'vehicleId', 'recipientId']),
      },
    ],
    (c) => keyText(c.name),
  );

  // Alle übrigen Elemente auf der Karte, nach Ebene.
  const diaryTypes = ['diary', 'gb', 'vehicle', 'tacticalUnit', 'spectrum'];
  const mapItems = active
    .filter((i) => !diaryTypes.includes(i.type))
    .sort(
      (a, b) =>
        (layerName.get(a.layer) ?? '').localeCompare(layerName.get(b.layer) ?? '') ||
        a.type.localeCompare(b.type) ||
        (a.name ?? '').localeCompare(b.name ?? ''),
    );
  const itemFields = ['type', 'name', 'beschreibung', 'lat', 'lng', 'layer', 'attachments'];
  addTable(
    'Elemente der Lage',
    mapItems,
    [
      { label: 'Ebene', value: (i) => (i.layer ? (layerName.get(i.layer) ?? i.layer) : 'Einsatz') },
      { label: 'Art', value: (i) => itemTypeLabel(i.type) },
      { label: 'Name', weight: 1.5, value: (i) => i.name },
      { label: 'Beschreibung', weight: 2, value: (i) => i.beschreibung },
      { label: 'Position', value: (i) => position(i) },
      {
        label: 'Weitere Angaben',
        weight: 2.5,
        value: (i) => {
          const extra = remainingFields(i, itemFields);
          const drawing =
            i.type === 'drawing' ? `Striche: ${(i as ExportDrawingItem).strokes?.length ?? 0}` : '';
          const files =
            i.type === 'marker'
              ? ((i as FcMarker).attachments ?? [])
                  .map((a) => (typeof a === 'string' ? a.split('/').pop() : a.name))
                  .join(', ')
              : '';
          return [extra, drawing, files ? `Anhänge: ${files}` : ''].filter(Boolean).join('; ');
        },
      },
    ],
    (i) => keyText(i.name, i.beschreibung, i.type === 'drawing' ? undefined : position(i)),
  );

  addTable(
    'Einsatztagebuch',
    sortByDate(byType(['diary']) as Diary[], (d) => d.datum),
    [
      { label: 'Nr.', weight: 0.4, value: (d) => d.nummer },
      { label: 'Zeit', weight: 0.9, value: (d) => formatDate(d.datum) },
      { label: 'Art', weight: 0.4, value: (d) => d.art },
      { label: 'Von', weight: 0.8, value: (d) => d.von },
      { label: 'An', weight: 0.8, value: (d) => d.an },
      {
        label: 'Eintrag',
        weight: 2.5,
        value: (d) => [d.name, d.beschreibung].filter(Boolean).join('\n'),
      },
      { label: 'Erledigt', weight: 0.8, value: (d) => formatDate(d.erledigt) },
      {
        label: 'Weitere Angaben',
        weight: 1.2,
        value: (d) =>
          remainingFields(d, [
            'type',
            'nummer',
            'datum',
            'art',
            'von',
            'an',
            'name',
            'beschreibung',
            'erledigt',
            'textRepresenation',
            'layer',
          ]),
      },
    ],
    (d) => keyText(d.name, d.beschreibung),
  );

  addTable(
    'Geschäftsbuch',
    sortByDate(byType(['gb']) as GeschaeftsbuchEintrag[], (g) => g.datum),
    [
      { label: 'Nr.', weight: 0.4, value: (g) => g.nummer },
      { label: 'Zeit', weight: 0.9, value: (g) => formatDate(g.datum) },
      { label: 'Richtung', weight: 0.6, value: (g) => (g.ausgehend ? 'aus' : 'ein') },
      { label: 'Von', weight: 0.8, value: (g) => g.von },
      { label: 'An', weight: 0.8, value: (g) => g.an },
      {
        label: 'Betreff / Inhalt',
        weight: 2.5,
        value: (g) => [g.name, g.beschreibung].filter(Boolean).join('\n'),
      },
      {
        label: 'Weitere Angaben',
        weight: 1.2,
        value: (g) =>
          remainingFields(g, [
            'type',
            'nummer',
            'datum',
            'ausgehend',
            'von',
            'an',
            'name',
            'beschreibung',
            'layer',
          ]),
      },
    ],
    (g) => keyText(g.name, g.beschreibung),
  );

  addTable(
    'Einsatzorte',
    backup.locations ?? [],
    [
      { label: 'Name', weight: 1.2, value: (l) => l.name },
      {
        label: 'Adresse',
        weight: 1.2,
        value: (l) => [l.street, l.number, l.city].filter(Boolean).join(' '),
      },
      { label: 'Status', value: (l) => l.status },
      {
        label: 'Beschreibung',
        weight: 1.5,
        value: (l) => [l.description, l.info].filter(Boolean).join('\n'),
      },
      {
        label: 'Weitere Angaben',
        weight: 2.5,
        value: (l) =>
          remainingFields(l, ['name', 'street', 'number', 'city', 'status', 'description', 'info']),
      },
    ],
    (l) => keyText(l.name, [l.street, l.number, l.city].filter(Boolean).join(' '), l.description),
  );

  addTable(
    'Atemschutztrupps',
    sortByDate(backup.atemschutzTrupps ?? [], (t) => t.bereitSeit),
    [
      { label: 'Trupp', value: (t) => t.truppName || `Trupp ${t.laufendeNummer}` },
      { label: 'Feuerwehr', value: (t) => t.feuerwehr },
      { label: 'Mitglieder', weight: 1.5, value: (t) => t.mitglieder },
      { label: 'Status', value: (t) => t.status },
      { label: 'Bereit seit', value: (t) => formatDate(t.bereitSeit) },
      {
        label: 'Weitere Angaben',
        weight: 3,
        value: (t) =>
          remainingFields(t, [
            'truppName',
            'laufendeNummer',
            'feuerwehr',
            'mitglieder',
            'status',
            'bereitSeit',
          ]),
      },
    ],
    (t) => keyText((t.mitglieder ?? []).join(', '), t.truppName, t.feuerwehr),
  );

  addTable(
    'Atemschutz-Ausgabe',
    backup.atemschutzAusgaben ?? [],
    [
      { label: 'Gerät', weight: 1.2, value: (a) => a.geraetName },
      { label: 'Status', value: (a) => a.status },
      { label: 'Ausgegeben an', value: (a) => a.ausgegebenAn },
      { label: 'Ausgabe', value: (a) => formatDate(a.ausgabeZeit) },
      { label: 'Rücknahme', value: (a) => formatDate(a.ruecknahmeZeit) },
      {
        label: 'Weitere Angaben',
        weight: 2.5,
        value: (a) =>
          remainingFields(a, [
            'geraetName',
            'status',
            'ausgegebenAn',
            'ausgabeZeit',
            'ruecknahmeZeit',
            'geraetId',
          ]),
      },
    ],
    (a) => keyText(a.geraetName),
  );

  addTable(
    'Geräte und Material',
    sortByDate(backup.geraetEinsatz ?? [], (g) => g.zeitpunkt),
    [
      { label: 'Gerät / Material', weight: 1.5, value: (g) => g.geraetName },
      { label: 'Art', value: (g) => g.art },
      { label: 'Menge', weight: 0.5, value: (g) => g.menge },
      { label: 'Stunden', weight: 0.5, value: (g) => g.stunden },
      { label: 'Zeitpunkt', value: (g) => formatDate(g.zeitpunkt) },
      { label: 'Set', value: (g) => g.setName },
      {
        label: 'Weitere Angaben',
        weight: 2,
        value: (g) =>
          remainingFields(g, [
            'geraetName',
            'art',
            'menge',
            'stunden',
            'zeitpunkt',
            'setName',
            'groupId',
            'geraetId',
            'setId',
            'setZuordnungId',
            'bestandId',
          ]),
      },
    ],
    (g) => keyText(g.geraetName),
  );

  const spectra = byType(['spectrum']) as (FirecallItem & Record<string, unknown>)[];
  addTable(
    'Messungen',
    spectra,
    [
      { label: 'Probe', weight: 1.2, value: (s) => s.sampleName ?? s.name },
      { label: 'Gerät', value: (s) => s.deviceName },
      { label: 'Nuklid', value: (s) => s.matchedNuclide },
      {
        label: 'Konfidenz',
        weight: 0.6,
        value: (s) =>
          typeof s.matchedConfidence === 'number'
            ? `${(s.matchedConfidence * 100).toFixed(1)} %`
            : '',
      },
      { label: 'Beginn', value: (s) => formatDate(s.startTime) },
      { label: 'Ende', value: (s) => formatDate(s.endTime) },
      // Die Messkanäle sind Zahlenreihen mit tausenden Werten — für einen
      // Bericht unlesbar; sie stehen vollständig in der Sicherung.
      {
        label: 'Weitere Angaben',
        weight: 2,
        value: (s) =>
          remainingFields(s, [
            'type',
            'name',
            'sampleName',
            'deviceName',
            'matchedNuclide',
            'matchedConfidence',
            'startTime',
            'endTime',
            'counts',
            'energies',
            'spectrum',
            'channels',
            'layer',
          ]),
      },
    ],
    (s) => keyText(s.sampleName, s.name),
    'Kanaldaten der Spektren sind nur in backup.json enthalten.',
  );

  addTable(
    'Chat',
    sortByDate(backup.chat ?? [], (c) => c.timestamp),
    [
      { label: 'Zeit', weight: 0.8, value: (c) => formatDate(c.timestamp) },
      { label: 'Von', value: (c) => c.name || c.email },
      { label: 'Nachricht', weight: 4, value: (c) => c.message },
    ],
    (c) => keyText(c.message),
  );

  addTable(
    'Kostenersatz',
    backup.kostenersatz ?? [],
    [{ label: 'Berechnung', weight: 5, value: (k) => remainingFields(k, []) }],
    (k) => keyText(k.recipient?.name, remainingFields(k, [])),
    isExport
      ? 'Den Beleg je Berechnung gibt es in der Einsatzkarte unter Kostenersatz.'
      : 'Der Beleg je Berechnung liegt als PDF im Ordner „Kostenersatz" neben diesem Bericht.',
  );

  addTable(
    'Ebenen',
    backup.layers ?? [],
    [
      { label: 'Name', weight: 1.2, value: (l) => l.name },
      { label: 'Beschreibung', weight: 1.5, value: (l) => l.beschreibung },
      {
        label: 'Datenfelder',
        weight: 1.5,
        value: (l) => (l.dataSchema ?? []).map((f) => `${f.label}${f.unit ? ` (${f.unit})` : ''}`),
      },
      {
        label: 'Weitere Angaben',
        weight: 2,
        value: (l) => remainingFields(l, ['name', 'beschreibung', 'dataSchema', 'type']),
      },
    ],
    (l) => keyText(l.name),
  );

  addTable(
    'Kartenebenen',
    backup.mapLayers ?? [],
    [
      { label: 'Name', value: (l) => (l as { name?: string }).name },
      { label: 'Angaben', weight: 4, value: (l) => remainingFields(l, ['name']) },
    ],
    (l) => keyText((l as { name?: string }).name),
  );

  const attachmentRows = [
    ...(backup.firecallAttachments ?? []).map((a) => ({
      name: a.name,
      source: 'Einsatz',
      type: a.mimeType ?? '',
      url: ctx.attachmentUrl?.(a),
    })),
    ...backup.items.flatMap((i) =>
      i.type === 'marker'
        ? ((i as FcMarker).attachments ?? []).map((a) =>
            typeof a === 'string'
              ? {
                  name: a.split('/').pop() ?? a,
                  source: i.name,
                  type: 'fehlt im Storage',
                  url: undefined,
                }
              : {
                  name: a.name,
                  source: i.name,
                  type: a.mimeType ?? '',
                  url: ctx.attachmentUrl?.(a),
                },
          )
        : [],
    ),
  ];
  addTable(
    'Anhänge',
    attachmentRows,
    [
      { label: 'Datei', weight: 2, value: (a) => a.name, link: (a) => a.url },
      { label: 'Gehört zu', weight: 1.5, value: (a) => a.source },
      { label: 'Typ', value: (a) => a.type },
    ],
    (a) => keyText(a.name),
    isExport
      ? 'Die Dateien hängen in der Einsatzkarte am Einsatz bzw. am Element.'
      : 'Die Dateien liegen im Ordner „Anhänge" neben diesem Bericht; ein Klick auf den Dateinamen öffnet sie im Drive.',
  );

  addTable(
    'Gelöschte Elemente',
    deleted,
    [
      { label: 'Art', value: (i) => itemTypeLabel(i.type) },
      { label: 'Name', weight: 1.5, value: (i) => i.name },
      { label: 'Beschreibung', weight: 2, value: (i) => i.beschreibung },
      { label: 'Geändert', value: (i) => formatDate(i.updatedAt) },
      { label: 'Von', value: (i) => i.updatedBy },
    ],
    (i) => keyText(i.name, i.beschreibung),
    'Im Einsatz gelöscht, aber über backup.json wiederherstellbar.',
  );

  addTable(
    'Verlauf',
    sortByDate(backup.history ?? [], (h) => h.createdAt),
    [
      { label: 'Zeit', value: (h) => formatDate(h.createdAt) },
      { label: 'Beschreibung', weight: 3, value: (h) => h.description },
      { label: 'Elemente', weight: 0.6, value: (h) => h.snapshotItems?.length ?? 0 },
    ],
    (h) => keyText(h.description),
    'Die gespeicherten Stände der Lage sind vollständig in backup.json enthalten.',
  );

  // Das Audit-Log ist oft um ein Vielfaches größer als der Einsatz selbst. Im
  // Bericht steht je Benutzer und Aktion die Anzahl; jede einzelne Änderung
  // samt Stand davor und danach steht in der Sicherung.
  const auditSummary = new Map<
    string,
    { user: string; action: string; count: number; last: string }
  >();
  for (const entry of backup.auditlog ?? []) {
    const key = `${entry.user}|${entry.action}`;
    const current = auditSummary.get(key) ?? {
      user: entry.user,
      action: entry.action,
      count: 0,
      last: '',
    };
    current.count += 1;
    if ((entry.timestamp ?? '') > current.last) current.last = entry.timestamp;
    auditSummary.set(key, current);
  }
  addTable(
    'Audit-Log',
    [...auditSummary.values()].sort(
      (a, b) => a.user.localeCompare(b.user) || a.action.localeCompare(b.action),
    ),
    [
      { label: 'Benutzer', weight: 2, value: (a) => a.user },
      { label: 'Aktion', value: (a) => a.action },
      { label: 'Anzahl', weight: 0.6, value: (a) => a.count },
      { label: 'Zuletzt', value: (a) => formatDate(a.last) },
    ],
    () => '',
    `${backup.auditlog?.length ?? 0} Einträge, zusammengefasst je Benutzer und Aktion; jede Änderung einzeln in backup.json.`,
  );

  return {
    title: pdfSafeText(`Einsatzbericht: ${backup.name}`),
    facts,
    texts,
    tables,
    required,
  };
}

/** Teilt große Tabellen für das Rendern in Stücke (siehe renderArchivePdf). */
export function chunkReportTables(tables: ReportTable[], rowsPerChunk: number): ReportTable[][] {
  const chunks: ReportTable[][] = [];
  let current: ReportTable[] = [];
  let rows = 0;
  for (const table of tables) {
    for (let start = 0; start < Math.max(table.rows.length, 1); start += rowsPerChunk) {
      const part: ReportTable = {
        ...table,
        title: start === 0 ? table.title : `${table.title} (Fortsetzung)`,
        note: start === 0 ? table.note : undefined,
        rows: table.rows.slice(start, start + rowsPerChunk),
        ...(table.links ? { links: table.links.slice(start, start + rowsPerChunk) } : {}),
      };
      if (rows + part.rows.length > rowsPerChunk && current.length > 0) {
        chunks.push(current);
        current = [];
        rows = 0;
      }
      current.push(part);
      rows += part.rows.length;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
