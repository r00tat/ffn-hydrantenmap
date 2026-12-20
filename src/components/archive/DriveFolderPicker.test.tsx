// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const actions = vi.hoisted(() => ({
  listArchiveDriveFolders: vi.fn(),
  getArchiveServiceAccount: vi.fn(),
  openArchiveDriveFolder: vi.fn(),
}));
vi.mock('./archiveActions', () => actions);

import DriveFolderPicker from './DriveFolderPicker';

const TREE: Record<string, { id: string; name: string; kind: 'drive' | 'folder' }[]> = {
  '': [{ id: 'd1', name: 'Feuerwehr', kind: 'drive' }],
  d1: [{ id: 'f1', name: 'Archiv', kind: 'folder' }],
  f1: [],
  g1: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  actions.listArchiveDriveFolders.mockImplementation(async (_g: string, parent?: string) => ({
    ok: true,
    value: TREE[parent ?? ''],
  }));
  actions.getArchiveServiceAccount.mockResolvedValue({
    ok: true,
    value: 'einsatzkarte@demo-project.iam.gserviceaccount.com',
  });
});

describe('DriveFolderPicker', () => {
  it('führt von den Shared Drives zum Ordner und wählt ihn', async () => {
    const onSelect = vi.fn();
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={onSelect} />);
    // Auf der obersten Ebene ist nichts wählbar
    expect(screen.getByRole('button', { name: /Ordner wählen/ })).toBeDisabled();

    fireEvent.click(await screen.findByText('Feuerwehr'));
    fireEvent.click(await screen.findByText('Archiv'));
    expect(await screen.findByText(/keine Unterordner/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /„Archiv“ wählen/ }));
    expect(onSelect).toHaveBeenCalledWith({ id: 'f1', name: 'Archiv' });
    expect(actions.listArchiveDriveFolders).toHaveBeenCalledWith('g1', 'd1');
  });

  it('zeigt das Dienstkonto, mit dem geteilt werden muss', async () => {
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={vi.fn()} />);
    expect(
      await screen.findByText('einsatzkarte@demo-project.iam.gserviceaccount.com'),
    ).toBeInTheDocument();
    expect(actions.getArchiveServiceAccount).toHaveBeenCalledWith('g1');
  });

  it('öffnet einen einzeln geteilten Ordner über seinen Link', async () => {
    actions.openArchiveDriveFolder.mockResolvedValue({
      ok: true,
      value: { id: 'g1', name: 'Geteilt' },
    });
    const onSelect = vi.fn();
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={onSelect} />);
    await screen.findByText('Feuerwehr');
    fireEvent.change(document.querySelector('.t-drive-picker-link')!, {
      target: { value: 'https://drive.google.com/drive/u/1/folders/g1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Öffnen' }));
    fireEvent.click(await screen.findByRole('button', { name: '„Geteilt“ wählen' }));
    expect(actions.openArchiveDriveFolder).toHaveBeenCalledWith(
      'g1',
      'https://drive.google.com/drive/u/1/folders/g1',
    );
    expect(onSelect).toHaveBeenCalledWith({ id: 'g1', name: 'Geteilt' });
  });

  it('erklärt, warum ein Ordner aus „Meine Ablage“ nicht geht', async () => {
    actions.openArchiveDriveFolder.mockResolvedValue({
      ok: false,
      code: 'notInSharedDrive',
      message: 'folder is not in a shared drive',
    });
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={vi.fn()} />);
    fireEvent.change(document.querySelector('.t-drive-picker-link')!, {
      target: { value: 'privat' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Öffnen' }));
    expect(await screen.findByText(/liegt in „Meine Ablage“/)).toBeInTheDocument();
  });

  it('springt über die Brotkrumen zurück', async () => {
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={vi.fn()} />);
    fireEvent.click(await screen.findByText('Feuerwehr'));
    await screen.findByText('Archiv');
    fireEvent.click(screen.getByRole('button', { name: 'Shared Drives' }));
    expect(await screen.findByText('Feuerwehr')).toBeInTheDocument();
  });

  it('zeigt einen Fehler des Servers', async () => {
    actions.listArchiveDriveFolders.mockResolvedValue({
      ok: false,
      code: 'error',
      message: 'Kein Zugriff',
    });
    renderWithIntl(<DriveFolderPicker open groupId="g1" onCancel={vi.fn()} onSelect={vi.fn()} />);
    expect(await screen.findByText('Kein Zugriff')).toBeInTheDocument();
  });
});
