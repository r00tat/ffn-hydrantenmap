// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { UndoStep } from '../../hooks/undo/undoStore';

const state = vi.hoisted(() => ({
  nextStep: undefined as unknown,
  undo: vi.fn(),
  snackbar: vi.fn(),
  drawing: {} as { isDrawing?: boolean; undoLastStroke?: () => void },
}));
vi.mock('../../hooks/undo/useUndo', () => ({
  default: () => ({ nextStep: state.nextStep, undo: state.undo }),
}));
vi.mock('../providers/SnackbarProvider', () => ({
  useSnackbar: () => state.snackbar,
}));
vi.mock('./Drawing/DrawingContext', () => ({ useDrawing: () => state.drawing }));
vi.mock('./Leitungen/context', () => ({ useLeitungen: () => ({}) }));

import HotkeyProvider from '../hotkeys/HotkeyProvider';
import MapUndoButton from './MapUndoButton';

const step = (kind: string, ...changes: object[]) =>
  ({ id: 1, kind, changes }) as unknown as UndoStep;
const moved = step('move', { type: 'marker', name: 'Marker 4' });

const renderButton = () =>
  renderWithIntl(
    <HotkeyProvider>
      <input aria-label="field" />
      <MapUndoButton />
    </HotkeyProvider>
  );
const pressUndo = (target: Element = document.body) =>
  fireEvent.keyDown(target, { key: 'z', code: 'KeyY', ctrlKey: true });

beforeEach(() => {
  state.nextStep = moved;
  state.undo.mockReset().mockResolvedValue({ step: moved, outcome: 'done' });
  state.snackbar.mockReset();
  state.drawing = {};
});

describe('MapUndoButton', () => {
  it('names what it takes back and confirms it', async () => {
    renderButton();
    fireEvent.click(
      screen.getByRole('button', { name: 'Rückgängig: Marker 4 verschoben' })
    );
    await waitFor(() =>
      expect(state.snackbar).toHaveBeenCalledWith(
        'Rückgängig gemacht: Marker 4 verschoben',
        'success'
      )
    );
  });

  it('counts the elements of a multi-selection', () => {
    state.nextStep = step('move', { type: 'marker' }, { type: 'marker' });
    renderButton();
    expect(screen.getByLabelText(/2 Elemente verschoben/)).toBeVisible();
  });

  it('tells when somebody else has changed the element', async () => {
    state.undo.mockResolvedValue({ step: moved, outcome: 'changedSince' });
    renderButton();
    pressUndo();
    await waitFor(() =>
      expect(state.snackbar).toHaveBeenCalledWith(
        expect.stringContaining('inzwischen geändert'),
        'warning'
      )
    );
  });

  it('is hidden and leaves the shortcut alone without a step', () => {
    state.nextStep = undefined;
    renderButton();
    expect(screen.queryByRole('button')).toBeNull();
    // `fireEvent` returns false if the default was prevented.
    expect(pressUndo()).toBe(true);
  });

  it('keeps the native undo in input fields', () => {
    renderButton();
    expect(pressUndo(screen.getByLabelText('field'))).toBe(true);
    expect(state.undo).not.toHaveBeenCalled();
  });

  it('hands the shortcut to the drawing while sketching', () => {
    const undoLastStroke = vi.fn();
    state.drawing = { isDrawing: true, undoLastStroke };
    renderButton();
    expect(screen.queryByRole('button')).toBeNull();
    pressUndo();
    expect(undoLastStroke).toHaveBeenCalledTimes(1);
    expect(state.undo).not.toHaveBeenCalled();
  });
});
