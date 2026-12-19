// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoginStatus } from './auth/types';

const loginStatus = vi.fn<() => Partial<LoginStatus>>(() => ({}));

vi.mock('./useFirebaseLogin', () => ({
  default: () => loginStatus(),
}));

vi.mock('../components/firebase/firebase', () => ({ db: {}, firestore: {} }));

const { default: useFirecallWriteAccess, useIsReadOnlyFirecallGuest } =
  await import('./useFirecallWriteAccess');
const { FirecallContext } = await import('./useFirecall');

function withFirecall(firecall: Record<string, unknown>) {
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      FirecallContext.Provider,
      {
        value: {
          firecall: { id: 'f', name: 'x', ...firecall },
          crewAssignments: [],
          assignVehicle: async () => {},
          updateFunktion: async () => {},
        },
      },
      children,
    );
  }
  return Wrapper;
}

describe('useFirecallWriteAccess', () => {
  beforeEach(() => {
    loginStatus.mockReturnValue({});
  });

  it('denies writing for everyone when the firecall is read-only', () => {
    const { result } = renderHook(() => useFirecallWriteAccess(), {
      wrapper: withFirecall({ readOnly: true }),
    });
    expect(result.current).toBe(false);
  });

  it('allows writing for regular users without a firecall claim', () => {
    const { result } = renderHook(() => useFirecallWriteAccess());
    expect(result.current).toBe(true);
  });

  it('allows writing for guests with write access', () => {
    loginStatus.mockReturnValue({ firecall: 'abc', firecallWrite: true });
    const { result } = renderHook(() => useFirecallWriteAccess());
    expect(result.current).toBe(true);
  });

  it('denies writing for read-only guests', () => {
    loginStatus.mockReturnValue({ firecall: 'abc', firecallWrite: false });
    const { result } = renderHook(() => useFirecallWriteAccess());
    expect(result.current).toBe(false);
  });

  it('allows writing for guests created before the flag existed', () => {
    loginStatus.mockReturnValue({ firecall: 'abc' });
    const { result } = renderHook(() => useFirecallWriteAccess());
    expect(result.current).toBe(true);
  });

  it('ignores a stray firecallWrite flag on a non-guest', () => {
    loginStatus.mockReturnValue({ firecallWrite: false });
    const { result } = renderHook(() => useFirecallWriteAccess());
    expect(result.current).toBe(true);
  });
});

describe('useIsReadOnlyFirecallGuest', () => {
  it('is true only for guests without write access', () => {
    loginStatus.mockReturnValue({ firecall: 'abc', firecallWrite: false });
    expect(renderHook(() => useIsReadOnlyFirecallGuest()).result.current).toBe(true);

    loginStatus.mockReturnValue({ firecall: 'abc', firecallWrite: true });
    expect(renderHook(() => useIsReadOnlyFirecallGuest()).result.current).toBe(false);

    loginStatus.mockReturnValue({});
    expect(renderHook(() => useIsReadOnlyFirecallGuest()).result.current).toBe(false);
  });
});
