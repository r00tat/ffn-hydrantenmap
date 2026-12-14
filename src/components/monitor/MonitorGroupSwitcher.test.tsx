// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const { push, setGroupId, state } = vi.hoisted(() => ({
  push: vi.fn(),
  setGroupId: vi.fn(),
  state: {
    groups: [] as { id: string; name: string }[],
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../../hooks/useFahrtenbuchGroup', () => ({
  default: () => ({ groups: state.groups, setGroupId }),
}));

const { default: MonitorGroupSwitcher } = await import('./MonitorGroupSwitcher');

beforeEach(() => {
  vi.clearAllMocks();
  state.groups = [
    { id: 'ffa', name: 'FF Musterdorf' },
    { id: 'ffb', name: 'FF Beispielstadt' },
  ];
});

describe('MonitorGroupSwitcher', () => {
  it('wechselt auf die Monitore der gewählten Gruppe und merkt sie sich', () => {
    render(<MonitorGroupSwitcher groupId="ffa" />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(
      within(screen.getByRole('listbox')).getByText('FF Beispielstadt'),
    );
    expect(setGroupId).toHaveBeenCalledWith('ffb');
    expect(push).toHaveBeenCalledWith('/groups/ffb/monitor');
  });

  it('zeigt die aktuelle Gruppe auch, wenn sie nicht zur Auswahl steht', () => {
    render(<MonitorGroupSwitcher groupId="ffx" />);
    expect(screen.getByRole('combobox')).toHaveTextContent('ffx');
  });
});
