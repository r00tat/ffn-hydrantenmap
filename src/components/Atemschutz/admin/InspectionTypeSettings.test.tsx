// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_INSPECTION_TYPES } from '../../../common/atemschutzInspection';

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

  it('changes the interval of a type', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InspectionTypeSettings groupId="ffnd" />);
    await user.click(screen.getByText('Flaschen-Druckprüfung'));
    const interval = screen.getByLabelText('Intervall (Monate)');
    await user.clear(interval);
    await user.type(interval, '120');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(saveMock.mock.calls[0][0]).toBe('ffnd');
    expect(saveMock.mock.calls[0][1][2]).toMatchObject({
      id: 'flaschendruck',
      intervalMonths: 120,
    });
    expect(await screen.findByText('Die Prüfarten sind gespeichert.')).toBeInTheDocument();
  });
});
