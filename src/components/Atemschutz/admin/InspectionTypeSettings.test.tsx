// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_INSPECTION_TYPES, type InspectionType } from '../../../common/atemschutzInspection';

const { saveMock, typesMock } = vi.hoisted(() => ({ saveMock: vi.fn(), typesMock: vi.fn() }));
vi.mock('../inspectionActions', () => ({ saveInspectionTypes: saveMock }));
vi.mock('../../../hooks/useAtemschutzInspections', () => ({ useInspectionTypes: typesMock }));

import { renderWithIntl } from '../../../test-utils/intlRender';
import InspectionTypeSettings from './InspectionTypeSettings';

beforeEach(() => {
  vi.clearAllMocks();
  typesMock.mockReturnValue({ types: DEFAULT_INSPECTION_TYPES, loaded: true });
  saveMock.mockResolvedValue({ success: true });
});
afterEach(cleanup);

describe('InspectionTypeSettings', () => {
  it('offers no saving before the types are loaded', () => {
    typesMock.mockReturnValue({ types: [], loaded: false });
    renderWithIntl(<InspectionTypeSettings groupId="ffnd" />);
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  });

  it('switches whether a device type becomes due', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InspectionTypeSettings groupId="ffnd" />);
    await user.click(screen.getByText('Monatsprüfung'));
    const due = (name: string) =>
      within(screen.getByRole('group', { name })).getByRole('switch', { name: /Wird fällig/ });
    expect(due('Atemmaske')).not.toBeChecked();
    await user.click(due('Atemmaske'));
    await user.click(due('Atemluftflasche'));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    const saved = saveMock.mock.calls[0][1] as InspectionType[];
    expect(saved.find((type) => type.id === 'monat')?.optional).toEqual(['flasche']);
  });

  it('changes the interval of a type', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InspectionTypeSettings groupId="ffnd" />);
    await user.click(screen.getByText('Druckprüfung Composite-Flaschen'));
    const interval = screen.getByLabelText('Intervall (Monate)');
    await user.clear(interval);
    await user.type(interval, '36');
    await user.type(screen.getByLabelText('Geräte ausnehmen mit'), ', Alu');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(saveMock.mock.calls[0][0]).toBe('ffnd');
    const saved = saveMock.mock.calls[0][1] as InspectionType[];
    expect(saved.find((type) => type.id === 'flaschendruck')).toMatchObject({
      id: 'flaschendruck',
      intervalMonths: 36,
      except: 'Stahl, Alu',
    });
    expect(await screen.findByText('Die Prüfarten sind gespeichert.')).toBeInTheDocument();
  });
});
