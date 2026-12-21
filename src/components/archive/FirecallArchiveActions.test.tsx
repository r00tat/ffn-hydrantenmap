// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { Firecall } from '../firebase/firestore';

const actions = vi.hoisted(() => ({
  setFirecallReadOnly: vi.fn(),
  archiveFirecallToDrive: vi.fn(),
  deleteArchivedFirecallAction: vi.fn(),
  getArchiveConfig: vi.fn(),
  listArchiveDriveFolders: vi.fn(),
  getArchiveServiceAccount: vi.fn(),
  openArchiveDriveFolder: vi.fn(),
}));
vi.mock('./archiveActions', () => actions);

let canManage = true;
vi.mock('../../hooks/usePermissions', () => ({
  useCan: () => canManage,
}));

import { FirecallArchiveBulkActions, FirecallArchiveRowActions } from './FirecallArchiveActions';

const open: Firecall = { id: 'f1', name: 'Brand Musterstraße', group: 'g1' } as Firecall;
const archived: Firecall = {
  id: 'f2',
  name: 'Technik Beispielweg',
  group: 'g1',
  readOnly: true,
  archive: { status: 'archived', folderUrl: 'https://drive.google.com/x' },
} as unknown as Firecall;

beforeEach(() => {
  canManage = true;
  vi.clearAllMocks();
  actions.setFirecallReadOnly.mockResolvedValue({ ok: true, value: undefined });
  actions.archiveFirecallToDrive.mockResolvedValue({ ok: true, value: { warnings: [] } });
  actions.deleteArchivedFirecallAction.mockResolvedValue({ ok: true, value: undefined });
  actions.getArchiveConfig.mockResolvedValue({ ok: true, value: { archiveFolderId: 'std' } });
  actions.getArchiveServiceAccount.mockResolvedValue({ ok: true, value: null });
  actions.openArchiveDriveFolder.mockImplementation(async (_group: string, id: string) => ({
    ok: true,
    value: { id, name: id === 'std' ? 'Einsatzarchiv' : `Ordner ${id}` },
  }));
});

/** Ordnerdialog bestätigen, sobald der Standardordner geladen ist. */
async function confirmTarget(folder?: string) {
  const input = await screen.findByRole('textbox');
  await waitFor(() => expect(input).toHaveValue('std'));
  if (folder !== undefined) fireEvent.change(input, { target: { value: folder } });
  fireEvent.click(document.querySelector('.t-archive-target-confirm')!);
}

describe('FirecallArchiveRowActions', () => {
  it('zeigt nichts ohne Gruppenverwaltungsrecht', () => {
    canManage = false;
    const { container } = renderWithIntl(<FirecallArchiveRowActions einsatz={open} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('setzt einen offenen Einsatz auf „nur lesen"', async () => {
    renderWithIntl(<FirecallArchiveRowActions einsatz={open} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByText('Ins Drive archivieren')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Auf „nur lesen“ setzen'));
    await waitFor(() => expect(actions.setFirecallReadOnly).toHaveBeenCalledWith('f1', true));
  });

  it('löscht einen archivierten Einsatz erst nach Bestätigung', async () => {
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Einsatz löschen (Archiv geprüft)'));
    expect(actions.deleteArchivedFirecallAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Endgültig löschen'));
    await waitFor(() => expect(actions.deleteArchivedFirecallAction).toHaveBeenCalledWith('f2'));
  });

  it('zeigt die Meldung einer gescheiterten Prüfung', async () => {
    actions.archiveFirecallToDrive.mockResolvedValue({
      ok: false,
      code: 'verificationFailed',
      message: 'Anzahl item: Firestore 3, Sicherung 2',
    });
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Erneut ins Drive archivieren'));
    await confirmTarget();
    expect(await screen.findByText('Anzahl item: Firestore 3, Sicherung 2')).toBeInTheDocument();
  });
});

describe('Zielordner', () => {
  it('zeigt den Namen des Ordners statt nur der ID', async () => {
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Erneut ins Drive archivieren'));
    expect(
      await screen.findByText('Standardordner der Gruppe: „Einsatzarchiv“', {}, { timeout: 2000 }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'eigen123' } });
    expect(
      await screen.findByText('Ordner „Ordner eigen123“', {}, { timeout: 2000 }),
    ).toBeInTheDocument();
  });

  it('nimmt ohne Änderung den Standardordner der Gruppe', async () => {
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Erneut ins Drive archivieren'));
    await confirmTarget();
    await waitFor(() =>
      expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f2', undefined),
    );
    expect(actions.getArchiveConfig).toHaveBeenCalledWith('g1');
  });

  it('reicht einen selbst gewählten Ordner aus einem Drive-Link weiter', async () => {
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Erneut ins Drive archivieren'));
    await confirmTarget('https://drive.google.com/drive/folders/eigen123');
    await waitFor(() =>
      expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f2', 'eigen123'),
    );
  });

  it('übernimmt einen Ordner aus dem Drive-Picker', async () => {
    actions.listArchiveDriveFolders.mockImplementation(async (_g: string, parent?: string) => ({
      ok: true,
      value: parent
        ? [{ id: 'picked1', name: 'Archiv 2026', kind: 'folder' }]
        : [{ id: 'd1', name: 'Feuerwehr', kind: 'drive' }],
    }));
    renderWithIntl(<FirecallArchiveRowActions einsatz={archived} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Erneut ins Drive archivieren'));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('std'));
    fireEvent.click(screen.getByText('Im Drive auswählen'));
    fireEvent.click(await screen.findByText('Feuerwehr'));
    fireEvent.click(await screen.findByText('Archiv 2026'));
    fireEvent.click(await screen.findByRole('button', { name: '„Archiv 2026“ wählen' }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('picked1'));
    fireEvent.click(document.querySelector('.t-archive-target-confirm')!);
    await waitFor(() =>
      expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f2', 'picked1'),
    );
  });
});

describe('FirecallArchiveBulkActions', () => {
  it('archiviert nacheinander und setzt fehlendes „nur lesen" vorher', async () => {
    renderWithIntl(<FirecallArchiveBulkActions firecalls={[open, archived]} onDone={vi.fn()} />);
    fireEvent.click(screen.getByText('Archivieren'));
    await confirmTarget();
    await waitFor(() => expect(actions.archiveFirecallToDrive).toHaveBeenCalledTimes(2));
    expect(actions.setFirecallReadOnly).toHaveBeenCalledTimes(1);
    expect(actions.setFirecallReadOnly).toHaveBeenCalledWith('f1', true);
  });

  it('passes the shown default folder as fallback for groups without their own', async () => {
    const otherGroup = { ...archived, id: 'f3', group: 'g2' } as Firecall;
    renderWithIntl(
      <FirecallArchiveBulkActions firecalls={[archived, otherGroup]} onDone={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('Archivieren'));
    expect(
      await screen.findByText(
        'Einsätze von Gruppen ohne eigenen Archivordner landen ebenfalls in diesem Ordner.',
      ),
    ).toBeInTheDocument();
    await confirmTarget();
    await waitFor(() => expect(actions.archiveFirecallToDrive).toHaveBeenCalledTimes(2));
    expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f2', undefined, 'std');
    expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f3', undefined, 'std');
  });

  it('sends no fallback when a folder was chosen explicitly', async () => {
    renderWithIntl(<FirecallArchiveBulkActions firecalls={[archived]} onDone={vi.fn()} />);
    fireEvent.click(screen.getByText('Archivieren'));
    await confirmTarget('eigen123');
    await waitFor(() =>
      expect(actions.archiveFirecallToDrive).toHaveBeenCalledWith('f2', 'eigen123', undefined),
    );
  });

  it('überspringt beim Löschen nicht archivierte Einsätze', async () => {
    renderWithIntl(<FirecallArchiveBulkActions firecalls={[open, archived]} onDone={vi.fn()} />);
    fireEvent.click(screen.getByText('Archivierte löschen'));
    fireEvent.click(screen.getByText('Endgültig löschen'));
    await waitFor(() => expect(actions.deleteArchivedFirecallAction).toHaveBeenCalledWith('f2'));
    expect(actions.deleteArchivedFirecallAction).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText('Nicht archiviert oder nicht auf „nur lesen“ — übersprungen.'),
    ).toBeInTheDocument();
  });

  it('bricht bei einem Fehler nicht ab', async () => {
    actions.archiveFirecallToDrive
      .mockResolvedValueOnce({ ok: false, code: 'error', message: 'Drive nicht erreichbar' })
      .mockResolvedValueOnce({ ok: true, value: { warnings: [] } });
    renderWithIntl(<FirecallArchiveBulkActions firecalls={[open, archived]} onDone={vi.fn()} />);
    fireEvent.click(screen.getByText('Archivieren'));
    await confirmTarget();
    expect(await screen.findByText('Drive nicht erreichbar')).toBeInTheDocument();
    await waitFor(() => expect(actions.archiveFirecallToDrive).toHaveBeenCalledTimes(2));
  });
});
