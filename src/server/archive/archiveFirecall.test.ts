import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { ARCHIVE_BACKUP_FILE, ARCHIVE_PDF_FILE } from '../../common/firecallArchive';
import type { FirecallExport } from '../../common/firecallBackup';
import type { Firecall } from '../../components/firebase/firestore';
import {
  archiveFirecall,
  deleteArchivedFirecall,
  verifyArchiveBeforeDelete,
  type ArchiveDeps,
  type ArchiveDriveOps,
} from './archiveFirecall';
import type { ArchiveReport } from './archiveReportModel';
import { md5Hex } from './archiveVerification';
import type { BackupSource, StoredDoc } from './firecallBackup';

type Tree = Record<string, StoredDoc[]>;

function fakeSource(
  firecall: Record<string, unknown>,
  tree: Tree,
  options: {
    files?: Record<string, Buffer>;
    extraCount?: Record<string, number>;
    subcollections?: string[];
    failDownload?: boolean;
  } = {},
): BackupSource {
  return {
    readFirecall: async () => firecall,
    readCollection: async (path) => tree[path.join('/')] ?? [],
    countCollection: async (path) =>
      (tree[path.join('/')]?.length ?? 0) + (options.extraCount?.[path.join('/')] ?? 0),
    listSubcollections: async () =>
      options.subcollections ?? [...new Set(Object.keys(tree).map((k) => k.split('/')[0]))],
    downloadFile: async (url) => {
      if (options.failDownload) throw new Error('503');
      const data = options.files?.[url];
      return data ? { data, contentType: 'image/jpeg' } : undefined;
    },
  };
}

function fakeDrive(options: { corrupt?: boolean; wrongMd5?: boolean } = {}) {
  const files = new Map<string, { name: string; parent: string; data: Uint8Array }>();
  let next = 1;
  const drive: ArchiveDriveOps = {
    ensureFolder: async (parent, name) => `${parent}/${name}`,
    ensureFirecallFolder: async (parent, name) => `${parent}/${name}`,
    upload: async (parent, name, data) => {
      const id = `f${next++}`;
      files.set(id, { name, parent, data });
      return {
        id,
        md5Checksum: options.wrongMd5 ? 'falsch' : md5Hex(data),
        size: String(data.length),
      };
    },
    info: async (id) => {
      const f = files.get(id);
      return {
        md5Checksum: f ? md5Hex(f.data) : undefined,
        size: f ? String(f.data.length) : undefined,
      };
    },
    download: async (id) => {
      const data = files.get(id)!.data;
      return options.corrupt ? data.slice(0, data.length - 5) : data;
    },
    shortcut: vi.fn(async () => {}),
    folderUrl: (id) => `https://drive/${id}`,
    fileUrl: (id) => `https://drive/file/${id}`,
  };
  return { drive, files };
}

const doc = (id: string, data: Record<string, unknown>): StoredDoc => ({ id, data });

function sampleTree(): Tree {
  return {
    item: [
      doc('m1', {
        type: 'marker',
        name: 'Gasabsperrung',
        attachments: ['gs://b/firecall/fc1/files/0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a4b-foto.jpg'],
      }),
      doc('d1', { type: 'drawing', name: 'Skizze' }),
      doc('t1', { type: 'diary', name: 'Lagemeldung an BAZ', datum: '2026-03-01T10:00:00Z' }),
    ],
    'item/d1/stroke': [
      doc('s1', { color: '#f00', width: 2, order: 1, points: [47.9, 16.8, 47.91, 16.81] }),
    ],
    chat: [doc('c1', { uid: 'u', message: 'Wasser marsch', timestamp: '2026-03-01T10:01:00Z' })],
    history: [doc('h1', { description: 'Stand 10:30', createdAt: '2026-03-01T10:30:00Z' })],
    'history/h1/item': [doc('m1', { type: 'marker', name: 'Gasabsperrung' })],
    geraetEinsatz: [
      doc('g1', {
        geraetName: 'Ölbindemittel',
        art: 'verbrauch',
        zeitpunkt: '2026-03-01T11:00:00Z',
      }),
    ],
    auditlog: [
      doc('a1', { user: 'x@example.com', action: 'create', timestamp: '2026-03-01T10:00:00Z' }),
    ],
  };
}

const firecallDoc = {
  name: 'Brand Musterstraße',
  date: '2026-03-01T10:00:00Z',
  group: 'g1',
  readOnly: true,
};
const photo = {
  'gs://b/firecall/fc1/files/0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a4b-foto.jpg':
    Buffer.from('jpegdaten'),
};

function deps(
  source: BackupSource,
  drive: ArchiveDriveOps,
  overrides: Partial<ArchiveDeps> = {},
): ArchiveDeps {
  return {
    source,
    drive,
    archiveFolderId: 'archiv',
    renderMap: async () => undefined,
    renderPdf: async () => new TextEncoder().encode('%PDF-test'),
    verifyPdf: async () => [],
    saveResult: vi.fn(async () => {}),
    user: 'admin@example.com',
    now: () => new Date('2026-12-19T10:00:00Z'),
    ...overrides,
  };
}

describe('archiveFirecall', () => {
  it('legt Bericht, Sicherung und Anhänge im Jahresordner ab und vermerkt das Ergebnis', async () => {
    const { drive, files } = fakeDrive();
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive);

    const info = await archiveFirecall('fc1', d);

    expect(info.folderId).toBe('archiv/2026/2026-03-01_Brand Musterstraße');
    expect(info.counts).toMatchObject({
      items: 3,
      strokes: 1,
      chat: 1,
      history: 1,
      historyItems: 1,
      geraetEinsatz: 1,
      auditlog: 1,
      attachments: 1,
    });
    const names = [...files.values()].map((f) => f.name);
    expect(names).toEqual(
      expect.arrayContaining([ARCHIVE_PDF_FILE, ARCHIVE_BACKUP_FILE, 'foto.jpg']),
    );
    // Nur eine JSON-Datei, und die ist direkt importierbar
    expect(names.filter((n) => n.endsWith('.json'))).toEqual([ARCHIVE_BACKUP_FILE]);
    const backupFile = [...files.values()].find((f) => f.name === ARCHIVE_BACKUP_FILE)!;
    const backup = JSON.parse(Buffer.from(backupFile.data).toString()) as FirecallExport;
    expect(backup.geraetEinsatz).toHaveLength(1);
    expect(backup.items.find((i) => i.id === 'm1')).toMatchObject({
      attachments: [{ name: 'foto.jpg', data: Buffer.from('jpegdaten').toString('base64') }],
    });
    expect(d.saveResult).toHaveBeenCalledOnce();
  });

  it('lädt Anhänge vor dem Bericht hoch und verlinkt sie im PDF', async () => {
    const { drive, files } = fakeDrive();
    let report: ArchiveReport | undefined;
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive, {
      renderPdf: async (r) => {
        report = r;
        return new TextEncoder().encode('%PDF-test');
      },
    });

    await archiveFirecall('fc1', d);

    const [photoId] = [...files.entries()].find(([, f]) => f.name === 'foto.jpg')!;
    const table = report!.tables.find((t) => t.title === 'Anhänge')!;
    const row = table.rows.findIndex((r) => r[0] === 'foto.jpg');
    expect(table.links?.[row]?.[0]).toBe(`https://drive/file/${photoId}`);
    // Der Anhang liegt im Ordner „Anhänge" des Einsatzes
    expect(files.get(photoId)!.parent).toBe('archiv/2026/2026-03-01_Brand Musterstraße/Anhänge');
  });

  it('legt je Kostenersatz-Berechnung einen Beleg als PDF in den Ordner „Kostenersatz"', async () => {
    const { drive, files } = fakeDrive();
    const tree = {
      ...sampleTree(),
      kostenersatz: [
        doc('k1', { recipient: { name: 'Muster GmbH' } }),
        doc('k2', { recipient: { name: 'Beispiel KG' } }),
      ],
    };
    const renderKostenersatz = vi.fn(async (id: string) => {
      if (id === 'k2') throw new Error('Stammdaten unvollständig');
      return { name: `Kostenersatz_${id}.pdf`, data: new TextEncoder().encode('%PDF-ke') };
    });
    const d = deps(fakeSource(firecallDoc, tree, { files: photo }), drive, { renderKostenersatz });

    const info = await archiveFirecall('fc1', d);

    const beleg = [...files.values()].find((f) => f.name === 'Kostenersatz_k1.pdf');
    expect(beleg?.parent).toBe('archiv/2026/2026-03-01_Brand Musterstraße/Kostenersatz');
    expect(info.files.map((f) => f.name)).toContain('Kostenersatz_k1.pdf');
    // Ein gescheiterter Beleg bricht nicht ab, er wird vermerkt
    expect(info.warnings?.some((w) => w.includes('k2'))).toBe(true);
    expect(d.saveResult).toHaveBeenCalledOnce();
  });

  it('legt den Einsatz-Ordner direkt in einen selbst gewählten Ordner, ohne Jahresebene', async () => {
    const { drive } = fakeDrive();
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive, {
      archiveFolderId: 'gewaehlt',
      yearFolder: false,
    });

    const info = await archiveFirecall('fc1', d);

    expect(info.folderId).toBe('gewaehlt/2026-03-01_Brand Musterstraße');
  });

  it('verweigert einen Einsatz, der nicht auf „nur lesen" steht', async () => {
    const { drive } = fakeDrive();
    const d = deps(
      fakeSource({ ...firecallDoc, readOnly: false }, sampleTree(), { files: photo }),
      drive,
    );
    await expect(archiveFirecall('fc1', d)).rejects.toMatchObject({ code: 'notReadOnly' });
  });

  it('bricht ab, wenn Firestore mehr Dokumente zählt, als gelesen wurden', async () => {
    const { drive, files } = fakeDrive();
    const source = fakeSource(firecallDoc, sampleTree(), { files: photo, extraCount: { chat: 1 } });
    await expect(archiveFirecall('fc1', deps(source, drive))).rejects.toMatchObject({
      code: 'verificationFailed',
    });
    expect(files.size).toBe(0);
  });

  it('bricht ab bei einer unbekannten Untersammlung', async () => {
    const { drive } = fakeDrive();
    const source = fakeSource(firecallDoc, sampleTree(), {
      files: photo,
      subcollections: ['item', 'neuesFeature'],
    });
    await expect(archiveFirecall('fc1', deps(source, drive))).rejects.toMatchObject({
      code: 'unknownSubcollection',
    });
  });

  it('bricht ab, wenn ein Anhang nicht geladen werden kann', async () => {
    const { drive } = fakeDrive();
    const source = fakeSource(firecallDoc, sampleTree(), { failDownload: true });
    await expect(archiveFirecall('fc1', deps(source, drive))).rejects.toMatchObject({
      code: 'attachmentFailed',
    });
  });

  it('vermerkt einen Anhang, den es im Storage nicht mehr gibt, statt abzubrechen', async () => {
    const { drive } = fakeDrive();
    const info = await archiveFirecall('fc1', deps(fakeSource(firecallDoc, sampleTree()), drive));
    expect(info.counts.attachments).toBe(0);
    expect(info.warnings?.[0]).toContain('foto.jpg');
  });

  it('bricht ab, wenn der Bericht im PDF unvollständig ist', async () => {
    const { drive } = fakeDrive();
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive, {
      verifyPdf: async () => ['PDF: „Wasser marsch" (Chat) fehlt'],
    });
    await expect(archiveFirecall('fc1', d)).rejects.toThrow('Wasser marsch');
    expect(d.saveResult).not.toHaveBeenCalled();
  });

  it('bricht ab, wenn Drive eine andere Prüfsumme meldet', async () => {
    const { drive } = fakeDrive({ wrongMd5: true });
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive);
    await expect(archiveFirecall('fc1', d)).rejects.toMatchObject({ code: 'verificationFailed' });
    expect(d.saveResult).not.toHaveBeenCalled();
  });

  it('bricht ab, wenn die zurückgelesene Sicherung beschädigt ist', async () => {
    const { drive } = fakeDrive({ corrupt: true });
    const d = deps(fakeSource(firecallDoc, sampleTree(), { files: photo }), drive);
    await expect(archiveFirecall('fc1', d)).rejects.toThrow('Sicherung im Drive fehlerhaft');
    expect(d.saveResult).not.toHaveBeenCalled();
  });
});

describe('deleteArchivedFirecall', () => {
  async function archived() {
    const { drive, files } = fakeDrive();
    const tree = sampleTree();
    const source = fakeSource(firecallDoc, tree, { files: photo });
    const archive = await archiveFirecall('fc1', deps(source, drive));
    const firecall: Firecall = { ...firecallDoc, archive };
    return { drive, files, tree, firecall };
  }

  it('löscht Storage, dann Firestore, dann den Vermerk — nach erneuter Prüfung', async () => {
    const { drive, tree, firecall } = await archived();
    const calls: string[] = [];
    await deleteArchivedFirecall('fc1', firecall, {
      source: fakeSource(firecallDoc, tree, { files: photo }),
      drive,
      deleteStorage: async () => void calls.push('storage'),
      deleteFirestore: async () => void calls.push('firestore'),
      markDeleted: async () => void calls.push('mark'),
    });
    expect(calls).toEqual(['storage', 'firestore', 'mark']);
  });

  it('löscht nicht, wenn seit der Archivierung Daten dazugekommen sind', async () => {
    const { drive, tree, firecall } = await archived();
    tree.chat = [...tree.chat, doc('c2', { message: 'später', uid: 'u', timestamp: 'x' })];
    const deleteFirestore = vi.fn();
    await expect(
      deleteArchivedFirecall('fc1', firecall, {
        source: fakeSource(firecallDoc, tree, { files: photo }),
        drive,
        deleteStorage: vi.fn(),
        deleteFirestore,
        markDeleted: vi.fn(),
      }),
    ).rejects.toThrow('chat');
    expect(deleteFirestore).not.toHaveBeenCalled();
  });

  it('löscht nicht, wenn die Sicherung im Drive ersetzt wurde', async () => {
    const { drive, files, tree, firecall } = await archived();
    const backupId = firecall.archive!.files.find(
      (f) => f.name === ARCHIVE_BACKUP_FILE,
    )!.driveFileId;
    files.get(backupId)!.data = new TextEncoder().encode('{}');
    const problems = await verifyArchiveBeforeDelete('fc1', firecall, {
      source: fakeSource(firecallDoc, tree, { files: photo }),
      drive,
    });
    expect(problems.join('\n')).toContain(ARCHIVE_BACKUP_FILE);
  });

  it('löscht nicht ohne Archivierung oder ohne „nur lesen"', async () => {
    const { drive, tree, firecall } = await archived();
    const source = fakeSource(firecallDoc, tree);
    expect(
      await verifyArchiveBeforeDelete(
        'fc1',
        { ...firecall, archive: undefined },
        { source, drive },
      ),
    ).toEqual(['Einsatz ist nicht archiviert']);
    expect(
      (
        await verifyArchiveBeforeDelete('fc1', { ...firecall, readOnly: false }, { source, drive })
      )[0],
    ).toContain('nur lesen');
  });
});
