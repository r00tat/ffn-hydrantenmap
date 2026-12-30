// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeDashboard, type WidgetId } from '../../common/firecallDashboard';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { WidgetProps } from './dashboardContext';

const mocks = vi.hoisted(() => ({
  layout: undefined as unknown,
  editable: true,
  unavailable: [] as string[],
  save: vi.fn(),
  scrollIntoView: vi.fn(),
}));

vi.mock('./useDashboardFirecall', () => ({
  useDashboardFirecall: () => ({ firecall: { id: 'fc1', name: 'Übung' }, notFound: false }),
  usePatchFirecall: () => vi.fn(),
}));
vi.mock('./widgetCatalog', async () => {
  const { WIDGET_IDS } = await import('../../common/firecallDashboard');
  return {
    WIDGETS: Object.fromEntries(
      WIDGET_IDS.map((id) => [
        id,
        {
          titleKey: id === 'kostenersatz-section' ? 'kostenersatz' : id,
          href: id === 'diary' ? () => '/einsatz/fc1/tagebuch' : undefined,
          Content: ({ size }: WidgetProps) => <span>{`${id}:${size}`}</span>,
        },
      ]),
    ),
    useWidgetAvailability: () => (id: WidgetId) => !mocks.unavailable.includes(id),
  };
});
vi.mock('../../hooks/useFirecallDashboard', () => ({
  default: () => ({ layout: mocks.layout, editable: mocks.editable, save: mocks.save }),
}));
vi.mock('../../hooks/useFirecallAlarms', () => ({ default: () => undefined }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallSelect: () => undefined }));
vi.mock('../../hooks/usePermissions', () => ({ useCan: () => false }));
vi.mock('../Objektplan/RisikoobjektMatches', () => ({ default: () => <p>object matches</p> }));
vi.mock('../FirecallItems/EinsatzDialog', () => ({ default: () => null }));
vi.mock('../firecallShare/FirecallShareDialog', () => ({ default: () => null }));
vi.mock('../firebase/FirecallExport', () => ({ default: () => null }));
vi.mock('../firebase/LagekarteExport', () => ({ default: () => null }));
vi.mock('../firebase/crashlytics', () => ({ recordError: vi.fn() }));
vi.mock('../site/FirecallLink', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { default: FirecallDashboard, dashboardAlarmRefreshMs } = await import('./FirecallDashboard');

const widget = (name: string) => screen.getByRole('region', { name });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  mocks.layout = normalizeDashboard({
    template: 'standard',
    widgets: [
      { id: 'times', size: 'S' },
      { id: 'diary', size: 'M' },
      { id: 'fromTheFuture', size: 'S' },
      { id: 'scba', size: 'S' },
    ],
  });
  mocks.editable = true;
  mocks.unavailable = [];
  mocks.save.mockReset();
  mocks.scrollIntoView.mockReset();
  window.location.hash = '';
  Element.prototype.scrollIntoView = mocks.scrollIntoView;
});

describe('FirecallDashboard', () => {
  it('shows the widgets in their size and the rest as closed sections', () => {
    renderWithIntl(<FirecallDashboard />);
    expect(screen.getByText('times:S')).toBeInTheDocument();
    expect(screen.getByText('diary:M')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wetter' })).toBeInTheDocument();
    expect(screen.queryByText(/^weather:/)).not.toBeInTheDocument();
    click('Wetter');
    expect(screen.getByText('weather:M')).toBeInTheDocument();
  });

  it('links to the page and expands in place', () => {
    renderWithIntl(<FirecallDashboard />);
    expect(within(widget('Einsatztagebuch')).getByRole('link')).toHaveAttribute(
      'href',
      '/einsatz/fc1/tagebuch',
    );
    click('Einsatztagebuch aufklappen');
    expect(screen.getByText('diary:L')).toBeInTheDocument();
    click('Einsatztagebuch zuklappen');
    expect(screen.getByText('diary:M')).toBeInTheDocument();
  });

  it('leaves out what is not available', () => {
    mocks.unavailable = ['scba', 'weather'];
    renderWithIntl(<FirecallDashboard />);
    expect(screen.queryByText(/^scba:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wetter' })).not.toBeInTheDocument();
  });

  it('keeps the object matches on top unless they are a widget', () => {
    const { unmount } = renderWithIntl(<FirecallDashboard />);
    expect(screen.getByText('object matches')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Risikoobjekte' })).not.toBeInTheDocument();
    unmount();
    mocks.layout = normalizeDashboard({ widgets: [{ id: 'riskObjects', size: 'S' }] });
    renderWithIntl(<FirecallDashboard />);
    expect(screen.getByText('riskObjects:S')).toBeInTheDocument();
    expect(screen.queryByText('object matches')).not.toBeInTheDocument();
  });

  it('opens the widget of the address', () => {
    window.location.hash = '#kostenersatz-section';
    renderWithIntl(<FirecallDashboard />);
    expect(screen.getByText('kostenersatz-section:L')).toBeInTheDocument();
    expect(mocks.scrollIntoView).toHaveBeenCalled();
  });

  it('cannot be customized by guests', () => {
    mocks.editable = false;
    renderWithIntl(<FirecallDashboard />);
    expect(screen.queryByRole('button', { name: 'Anpassen' })).not.toBeInTheDocument();
  });
});

describe('arranging the widgets', () => {
  const start = () => {
    renderWithIntl(<FirecallDashboard />);
    click('Anpassen');
  };

  it('stores order, size, added and removed widgets and keeps unknown ones', () => {
    start();
    click('Atemschutzüberwachung nach vorne');
    fireEvent.click(within(widget('Atemschutzüberwachung')).getByRole('button', { name: 'Groß' }));
    click('Einsatzzeiten entfernen');
    click('Wetter');
    expect(mocks.save).not.toHaveBeenCalled();
    click('Fertig');
    const [template, widgets] = mocks.save.mock.calls[0];
    expect(template).toBe('standard');
    expect(widgets).toHaveLength(4);
    expect(widgets).toEqual(
      expect.arrayContaining([
        { id: 'scba', size: 'L' },
        { id: 'diary', size: 'M' },
        { id: 'fromTheFuture', size: 'S' },
        { id: 'weather', size: 'S' },
      ]),
    );
    const ids = widgets.map((w: { id: string }) => w.id);
    expect(ids.indexOf('scba')).toBeLessThan(ids.indexOf('diary'));
    expect(screen.getByRole('button', { name: 'Anpassen' })).toBeInTheDocument();
  });

  it('takes over a template', () => {
    start();
    click('Einsatzleitung');
    click('Fertig');
    expect(mocks.save.mock.calls[0][0]).toBe('command');
    expect(mocks.save.mock.calls[0][1][0]).toEqual({ id: 'map', size: 'L' });
  });

  it('stores nothing on cancel', () => {
    start();
    click('Einsatzzeiten entfernen');
    click('Abbrechen');
    expect(mocks.save).not.toHaveBeenCalled();
    expect(screen.getByText('times:S')).toBeInTheDocument();
  });
});

describe('dashboardAlarmRefreshMs', () => {
  const alarm = '2026-12-30T10:00:00Z';
  const after = (minutes: number) => Date.parse(alarm) + minutes * 60_000;

  it('asks often at first and stops after some hours', () => {
    expect(dashboardAlarmRefreshMs(alarm, after(1))).toBe(10_000);
    expect(dashboardAlarmRefreshMs(alarm, after(60))).toBe(30_000);
    expect(dashboardAlarmRefreshMs(alarm, after(181))).toBe(0);
    expect(dashboardAlarmRefreshMs(undefined, after(1))).toBe(0);
  });
});
