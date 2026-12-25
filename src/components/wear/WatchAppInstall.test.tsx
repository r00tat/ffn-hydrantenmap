// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const mocks = vi.hoisted(() => ({ status: vi.fn(), open: vi.fn(), snackbar: vi.fn() }));
vi.mock('../../lib/nativeWear', () => ({
  getWatchStatus: mocks.status,
  openStoreOnWatch: mocks.open,
}));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => mocks.snackbar }));

import WatchAppInstall from './WatchAppInstall';

async function show(connected: boolean, installed: boolean) {
  mocks.status.mockResolvedValue({ connected, installed });
  await act(async () => void renderWithIntl(<WatchAppInstall />));
}
const button = () => screen.queryByRole('button', { name: 'Auf der Uhr installieren' });

describe('WatchAppInstall', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.open.mockResolvedValue(undefined);
  });

  it('opens the store on a watch without the app', async () => {
    await show(true, false);
    await act(async () => void fireEvent.click(button()!));
    expect(mocks.open).toHaveBeenCalled();
    expect(mocks.snackbar).toHaveBeenCalledWith(expect.any(String), 'success');
  });

  it('offers no installation when the app is already there', async () => {
    await show(true, true);
    expect(button()).toBeNull();
    expect(screen.getByText(/ist auf deiner Uhr installiert/)).toBeInTheDocument();
  });

  it('shows nothing without a watch', async () => {
    await show(false, false);
    expect(screen.queryByText(/Uhr/)).toBeNull();
  });
});
