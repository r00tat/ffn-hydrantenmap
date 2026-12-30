// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfflineRegion } from '../../common/terrain/offlineRegions';
import { renderWithIntl } from '../../test-utils/intlRender';

const client = vi.hoisted(() => ({
  regions: vi.fn(),
  blocks: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock('../../common/terrain/terrainClient', () => ({
  terrainClient: () => client,
}));

import HoehenmodellOffline from './HoehenmodellOffline';

const REGIONS: OfflineRegion[] = [
  { id: 'burgenland', blockIds: ['a', 'b'], bytes: 56_000_000 },
  { id: 'steiermark', blockIds: ['b', 'c'], bytes: 325_000_000 },
];

beforeEach(() => {
  vi.clearAllMocks();
  client.regions.mockResolvedValue(REGIONS);
  client.blocks.mockResolvedValue(['x']);
  client.prefetch.mockImplementation(async (_level: string, ids: string[]) => ({
    loaded: ids.length,
    failed: 0,
  }));
});

const load = () => screen.getByRole('button', { name: 'Laden' });

describe('HoehenmodellOffline', () => {
  it('offers the states with their size and ticks only Burgenland', async () => {
    renderWithIntl(<HoehenmodellOffline />);
    expect(
      await screen.findByRole('checkbox', { name: /Burgenland.*56 MB/ })
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /Steiermark.*325 MB/ })
    ).not.toBeChecked();
  });

  it('does not grow by itself: only the ticked state is loaded', async () => {
    const user = userEvent.setup();
    renderWithIntl(<HoehenmodellOffline />);
    await screen.findByRole('checkbox', { name: /Burgenland/ });
    await user.click(load());
    await waitFor(() =>
      expect(client.prefetch).toHaveBeenCalledWith('overview', ['a', 'b'])
    );
    expect(client.blocks).not.toHaveBeenCalled();
  });

  it('loads a shared border block once', async () => {
    const user = userEvent.setup();
    renderWithIntl(<HoehenmodellOffline />);
    await user.click(
      await screen.findByRole('checkbox', { name: /Steiermark/ })
    );
    await user.click(load());
    await waitFor(() =>
      expect(client.prefetch).toHaveBeenCalledWith('overview', ['a', 'b', 'c'])
    );
  });

  it('cannot start without a state', async () => {
    const user = userEvent.setup();
    renderWithIntl(<HoehenmodellOffline />);
    await user.click(
      await screen.findByRole('checkbox', { name: /Burgenland/ })
    );
    expect(load()).toBeDisabled();
  });

  it('loads the whole level with an index that has no regions', async () => {
    client.regions.mockResolvedValue([]);
    const user = userEvent.setup();
    renderWithIntl(<HoehenmodellOffline />);
    await user.click(load());
    await waitFor(() =>
      expect(client.prefetch).toHaveBeenCalledWith('overview', ['x'])
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
