// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assistantLaunchRequests,
  documentEntryRequests,
} from '../hotkeys/pendingRequest';
import LaunchActions from './LaunchActions';

afterEach(() => {
  assistantLaunchRequests.take();
  documentEntryRequests.take();
  window.history.replaceState(null, '', '/');
});

describe('LaunchActions', () => {
  it('hinterlegt den Start des Assistenten und entfernt den Parameter', () => {
    window.history.replaceState(null, '', '/map?start=assistant');
    render(<LaunchActions />);
    expect(assistantLaunchRequests.take()).toBe(true);
    expect(window.location.pathname + window.location.search).toBe('/map');
  });

  it('hinterlegt einen neuen Tagebucheintrag', () => {
    window.history.replaceState(null, '', '/tagebuch?start=diary');
    render(<LaunchActions />);
    expect(documentEntryRequests.take()).toBe('diary');
    expect(window.location.search).toBe('');
  });

  it('tut ohne Startparameter nichts', () => {
    window.history.replaceState(null, '', '/fahrtenbuch?vehicle=1');
    render(<LaunchActions />);
    expect(assistantLaunchRequests.take()).toBeUndefined();
    expect(documentEntryRequests.take()).toBeUndefined();
    expect(window.location.search).toBe('?vehicle=1');
  });
});
