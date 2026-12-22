// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { login, firecall, getFirecallDisabledFeatures } = vi.hoisted(() => ({
  login: { current: {} as Record<string, unknown> },
  firecall: { current: {} as { id?: string; group?: string } },
  getFirecallDisabledFeatures: vi.fn(),
}));
vi.mock('./useFirebaseLogin', () => ({ default: () => login.current }));
vi.mock('./useFirecall', () => ({ useFirecall: () => firecall.current }));
vi.mock('../app/groups/featureActions', () => ({ getFirecallDisabledFeatures }));

import { useFirecallFeature, useGroupFeature, useRouteEnabled } from './useFeature';

const off = { id: 'off', name: 'Off', disabledFeatures: ['chat', 'fahrtenbuch'] };
const on = { id: 'on', name: 'On' };

beforeEach(() => {
  getFirecallDisabledFeatures.mockReset().mockResolvedValue(['chat']);
  login.current = { isAuthorized: true, groups: ['off', 'on'], myGroups: [off, on] };
  firecall.current = { id: 'fc-member', group: 'off' };
});

describe('useFirecallFeature', () => {
  it('uses the own group without a request', () => {
    expect(renderHook(() => useFirecallFeature('chat')).result.current).toBe(false);
    expect(renderHook(() => useFirecallFeature('sybos')).result.current).toBe(true);
    expect(getFirecallDisabledFeatures).not.toHaveBeenCalled();
  });

  it('sends no request while the groups of a member are loading', () => {
    login.current = { isAuthorized: true, groups: ['off'], myGroups: [] };
    expect(renderHook(() => useFirecallFeature('chat')).result.current).toBe(true);
    expect(getFirecallDisabledFeatures).not.toHaveBeenCalled();
  });

  it('asks once per firecall for a guest', async () => {
    login.current = { isAuthorized: true, groups: [], myGroups: [] };
    firecall.current = { id: 'fc-guest', group: 'off' };
    const { result } = renderHook(() => [useFirecallFeature('chat'), useFirecallFeature('chat')]);
    expect(result.current).toEqual([true, true]);
    await waitFor(() => expect(result.current).toEqual([false, false]));
    expect(getFirecallDisabledFeatures).toHaveBeenCalledExactlyOnceWith('fc-guest');
  });

  it('leaves everything on when the request fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    getFirecallDisabledFeatures.mockRejectedValue(new Error('offline'));
    login.current = { isAuthorized: true, groups: [], myGroups: [] };
    firecall.current = { id: 'fc-offline', group: 'off' };
    const { result } = renderHook(() => useFirecallFeature('chat'));
    await waitFor(() => expect(getFirecallDisabledFeatures).toHaveBeenCalled());
    expect(result.current).toBe(true);
  });
});

it('useGroupFeature treats an unknown group as on', () => {
  expect(renderHook(() => useGroupFeature('off', 'chat')).result.current).toBe(false);
  expect(renderHook(() => useGroupFeature('other', 'chat')).result.current).toBe(true);
});

it('useRouteEnabled combines own groups and firecall group', () => {
  const isEnabled = renderHook(() => useRouteEnabled()).result.current;
  expect(isEnabled('/einsatz/fc-member/chat')).toBe(false);
  expect(isEnabled('/fahrtenbuch')).toBe(true);
  expect(isEnabled('/fahrtenbuch/off/v1')).toBe(false);
  expect(isEnabled('/einsatz/fc-member/tagebuch')).toBe(true);
});
