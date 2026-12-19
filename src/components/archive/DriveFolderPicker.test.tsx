// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const actions = vi.hoisted(() => ({ listArchiveDriveFolders: vi.fn() }));
vi.mock('./archiveActions', () => actions);

import DriveFolderPicker from './DriveFolderPicker';

const TREE: Record<string, { id: string; name: string; kind: 'drive' | 'folder' }[]> = {
  '': [{ id: 'd1', name: 'Feuerwehr', kind: 'drive' }],
  d1: [{ id: 'f1', name: 'Archiv', kind: 'folder' }],
  f1: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  actions.listArchiveDriveFolders.mockImplementation(async (_g: string, parent?: string) => ({
    ok: true,
    value: TREE[parent ?? ''],
  }));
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
