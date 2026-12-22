// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const { state } = vi.hoisted(() => ({
  state: { pathname: '/', enabled: true, imEinsatz: [] as unknown[] },
}));
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('../../hooks/useFeature', () => ({ useRouteEnabled: () => () => state.enabled }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useAtemschutzEinsatzdaten', () => ({
  default: () => ({ trupps: { imEinsatz: state.imEinsatz, zugeteilt: [] } }),
}));

import FeatureGate from './FeatureGate';

const mounted = vi.fn();
function Page() {
  useEffect(() => mounted(), []);
  return <p>page content</p>;
}
const ui = (
  <FeatureGate>
    <Page />
  </FeatureGate>
);

beforeEach(() => {
  mounted.mockClear();
  Object.assign(state, { pathname: '/einsatz/fc1/chat', enabled: true, imEinsatz: [] });
});

it('keeps the page mounted when the section changes', () => {
  const { rerender } = renderWithIntl(ui);
  state.pathname = '/einsatz/fc1/tagebuch';
  rerender(
    <FeatureGate>
      <Page />
    </FeatureGate>,
  );
  expect(mounted).toHaveBeenCalledOnce();
});

it('shows a notice instead of a switched-off page', () => {
  state.enabled = false;
  renderWithIntl(ui);
  expect(screen.queryByText('page content')).not.toBeInTheDocument();
  expect(screen.getByRole('heading')).toBeInTheDocument();
});

it('keeps breathing apparatus open while teams are deployed', () => {
  Object.assign(state, {
    pathname: '/einsatz/fc1/atemschutzueberwachung',
    enabled: false,
    imEinsatz: [{}],
  });
  renderWithIntl(ui);
  expect(screen.getByText('page content')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

it('closes breathing apparatus without deployed teams', () => {
  Object.assign(state, { pathname: '/einsatz/fc1/atemschutz', enabled: false });
  renderWithIntl(ui);
  expect(screen.queryByText('page content')).not.toBeInTheDocument();
});
