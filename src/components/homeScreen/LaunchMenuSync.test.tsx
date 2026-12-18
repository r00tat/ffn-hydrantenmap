// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const updateLaunchMenu = vi.fn().mockResolvedValue(undefined);
vi.mock('../../lib/nativeHomeScreen', () => ({
  isHomeScreenAvailable: () => true,
  updateLaunchMenu: (...args: unknown[]) => updateLaunchMenu(...args),
}));
vi.mock('../site/drawerItems', () => ({ useDrawerItems: vi.fn() }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

import { LaunchMenuSender } from './LaunchMenuSync';

const icon = (d: string) => (
  <svg viewBox="0 0 24 24">
    <path d={d} />
  </svg>
);

const props = {
  directTitle: 'Einsatz',
  directItems: [{ id: 'map', text: 'Karte', href: '/', einsatzSection: '', icon: icon('M1 1') }],
  groups: [
    {
      id: 'groupAtemschutz',
      text: 'Atemschutz',
      children: [
        { id: 'atemschutz', text: 'Sammelplatz', href: '/atemschutz', icon: icon('M2 2') },
        { id: 'secret', text: 'Admin', href: '/admin', admin: true, icon: icon('M3 3') },
      ],
    },
  ],
  isVisible: (item: { admin?: boolean }) => !item.admin,
};

beforeEach(() => updateLaunchMenu.mockClear());

describe('LaunchMenuSender', () => {
  it('schickt sichtbare Menüpunkte samt Symbolpfad an die App', () => {
    render(<LaunchMenuSender {...props} />);
    expect(updateLaunchMenu).toHaveBeenCalledWith([
      { title: 'Einsatz', items: [{ id: 'menu:map', label: 'Karte', path: '/map', iconPath: 'M1 1' }] },
      {
        title: 'Atemschutz',
        items: [
          { id: 'menu:atemschutz', label: 'Sammelplatz', path: '/atemschutz', iconPath: 'M2 2' },
        ],
      },
    ]);
  });

  it('schickt ein unverändertes Menü nicht erneut', () => {
    const { rerender } = render(<LaunchMenuSender {...props} />);
    rerender(<LaunchMenuSender {...props} groups={[...props.groups]} />);
    expect(updateLaunchMenu).toHaveBeenCalledTimes(1);
  });

  it('schickt ein geändertes Menü erneut', () => {
    const { rerender } = render(<LaunchMenuSender {...props} />);
    rerender(<LaunchMenuSender {...props} directTitle="Operation" />);
    expect(updateLaunchMenu).toHaveBeenCalledTimes(2);
  });
});
