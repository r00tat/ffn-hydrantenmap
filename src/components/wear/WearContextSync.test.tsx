// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  firecall: {} as object,
  reading: null as object | null,
}));
vi.mock('../../lib/nativeWear', () => ({ updateWearContext: mocks.update }));
vi.mock('../../hooks/useFirecall', () => ({ default: () => mocks.firecall }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ email: 'a@b.at' }) }));
vi.mock('../providers/RadiacodeProvider', () => ({ useRadiacode: () => ({ device: null }) }));
vi.mock('../providers/GasDetectorProvider', () => ({
  useGasDetector: () => ({ device: { id: 'g', name: 'X-am' }, reading: mocks.reading }),
}));

import WearContextSync from './WearContextSync';

const reading = (value: number) => ({
  timestamp: value,
  channels: [{ id: 1, gas: 'CO', cas: '', unit: 'ppm', value, decimals: 0, state: 0, updatedAt: value }],
});

describe('WearContextSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    mocks.firecall = { id: 'fc1', name: 'T1' };
    mocks.reading = null;
  });

  it('sends the selected firecall and again when it changes', () => {
    const { rerender } = render(<WearContextSync />);
    mocks.firecall = { id: 'fc2', name: 'B2' };
    rerender(<WearContextSync />);
    expect(mocks.update.mock.calls.map(([c]) => c.firecall.id)).toEqual(['fc1', 'fc2']);
  });

  it('does not send again for every new measured value', () => {
    mocks.reading = reading(1);
    const { rerender } = render(<WearContextSync />);
    mocks.reading = reading(2);
    rerender(<WearContextSync />);
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });

  it('sends nothing while no firecall is known', () => {
    mocks.firecall = { id: 'unknown', name: '' };
    render(<WearContextSync />);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
