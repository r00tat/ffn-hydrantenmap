// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import useOverlayVisible from './useOverlayVisible';

describe('useOverlayVisible', () => {
  it('ist anfangs unsichtbar', () => {
    const { result } = renderHook(() => useOverlayVisible());
    expect(result.current.visible).toBe(false);
  });

  it('folgt add und remove der eigenen Ebene', () => {
    const { result } = renderHook(() => useOverlayVisible());
    act(() => result.current.eventHandlers.add());
    expect(result.current.visible).toBe(true);
    act(() => result.current.eventHandlers.remove());
    expect(result.current.visible).toBe(false);
  });

  it('behält die Handler über Renders bei', () => {
    const { result, rerender } = renderHook(() => useOverlayVisible());
    const first = result.current.eventHandlers;
    rerender();
    expect(result.current.eventHandlers).toBe(first);
  });
});
