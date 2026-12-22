// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { FEATURE_IDS } from '../../common/features';
import { renderWithIntl } from '../../test-utils/intlRender';

const { state, setGroupFeatureAction, refresh } = vi.hoisted(() => ({
  state: { canManage: true, disabledFeatures: ['chat'] as string[] | undefined },
  setGroupFeatureAction: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('../../app/groups/featureActions', () => ({ setGroupFeatureAction }));
vi.mock('../../hooks/useFirebaseLogin', () => {
  const value = { myGroups: [{ id: 'ffnd', name: 'FF Muster' }], refresh };
  return { default: () => value };
});
vi.mock('../../hooks/usePermissions', () => ({ useCan: () => state.canManage }));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));
vi.mock('../monitor/MonitorGroupSwitcher', () => ({ default: () => null }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: (_ref: unknown, next: (s: unknown) => void) => {
    next({ data: () => ({ disabledFeatures: state.disabledFeatures }) });
    return () => {};
  },
}));

import GroupFeaturesAdmin from './GroupFeaturesAdmin';

beforeEach(() => {
  Object.assign(state, { canManage: true, disabledFeatures: ['chat'] });
  setGroupFeatureAction.mockReset().mockResolvedValue({ success: true });
  refresh.mockReset().mockResolvedValue(undefined);
});

it('shows everything on without a configuration', () => {
  state.disabledFeatures = undefined;
  renderWithIntl(<GroupFeaturesAdmin groupId="ffnd" />);
  const switches = screen.getAllByRole('switch');
  expect(switches).toHaveLength(FEATURE_IDS.length);
  switches.forEach((s) => expect(s).toBeChecked());
});

it('switches one module and reloads the own groups', async () => {
  renderWithIntl(<GroupFeaturesAdmin groupId="ffnd" />);
  const chat = screen.getByRole('switch', { name: 'Chat' });
  expect(chat).not.toBeChecked();
  await userEvent.click(chat);
  expect(setGroupFeatureAction).toHaveBeenCalledExactlyOnceWith({
    groupId: 'ffnd',
    feature: 'chat',
    enabled: true,
  });
  await waitFor(() => expect(chat).toBeChecked());
  expect(refresh).toHaveBeenCalledOnce();
});

it('keeps the state and reports a failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  setGroupFeatureAction.mockResolvedValue({ success: false, error: 'saveFailed' });
  renderWithIntl(<GroupFeaturesAdmin groupId="ffnd" />);
  const chat = screen.getByRole('switch', { name: 'Chat' });
  await userEvent.click(chat);
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  expect(chat).not.toBeChecked();
});

it('shows no switches without the permission', () => {
  state.canManage = false;
  renderWithIntl(<GroupFeaturesAdmin groupId="ffnd" />);
  expect(screen.queryAllByRole('switch')).toHaveLength(0);
});
