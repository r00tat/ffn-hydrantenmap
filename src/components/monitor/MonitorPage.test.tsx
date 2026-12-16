// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MONITOR_CONFIG, type MonitorConfig } from '../../common/monitorLink';
import { renderWithIntl } from '../../test-utils/intlRender';
import MonitorPage from './MonitorPage';

const session = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('./useMonitorSession', () => ({
  default: () => session.current,
}));
vi.mock('./useMonitorCrewSync', () => ({ default: () => undefined }));
vi.mock('./MonitorFirecallProvider', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecall: () => ({ id: 'unknown' }) }));
vi.mock('../../hooks/useCrewFunktionen', () => ({
  CrewFunktionenProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('./MonitorDetails', () => ({ default: () => null }));

function withDisplay(display: Partial<MonitorConfig['display']>) {
  session.current = {
    ready: true,
    mode: 'monitor',
    session: {
      name: 'Monitor Halle',
      firecallId: undefined,
      config: {
        ...DEFAULT_MONITOR_CONFIG,
        view: 'details',
        display: { ...DEFAULT_MONITOR_CONFIG.display, ...display },
      },
    },
  };
}

describe('MonitorPage', () => {
  beforeEach(() => withDisplay({}));

  it('zeigt die Kopfleiste als Vorgabe', () => {
    renderWithIntl(<MonitorPage token="t" />);
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('blendet die Kopfleiste aus, wenn der Link es so will', () => {
    withDisplay({ showHeader: false });
    renderWithIntl(<MonitorPage token="t" />);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.getByText('Kein aktueller Einsatz')).toBeInTheDocument();
  });

  it('übersetzt in die Sprache des Links', () => {
    withDisplay({ language: 'en' });
    renderWithIntl(<MonitorPage token="t" />);
    expect(screen.getAllByText('No current operation').length).toBeGreaterThan(0);
    expect(screen.queryByText('Kein aktueller Einsatz')).not.toBeInTheDocument();
  });
});
