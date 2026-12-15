// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlaulichtSmsAlarm } from '../../app/blaulicht-sms/actions';
import type { FahrtenbuchPerson } from '../../common/fahrtenbuch';
import { renderWithIntl } from '../../test-utils/intlRender';
import CrewPersonSearch from './CrewPersonSearch';

function person(id: string, name: string, extra: Partial<FahrtenbuchPerson> = {}): FahrtenbuchPerson {
  return {
    id,
    name,
    active: true,
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
    ...extra,
  };
}

const alarms = [
  {
    recipients: [
      { id: 'bls-ida', name: 'Beispiel Ida', participation: 'no' },
      { id: 'bls-rudi', name: 'Ruhig Rudi', participation: 'no' },
    ],
  },
] as unknown as BlaulichtSmsAlarm[];

describe('CrewPersonSearch', () => {
  it('bietet Reservisten weder aus dem Alarm noch aus der Personenliste an', () => {
    renderWithIntl(
      <CrewPersonSearch
        alarms={alarms}
        crewAssignments={[]}
        activePersons={[
          person('p1', 'Muster Anna'),
          person('p2', 'Ruhig Rudi', { reserve: true, blaulichtSmsRecipientId: 'bls-rudi' }),
          person('p3', 'Still Stefan', { reserve: true }),
        ]}
        onAddManual={vi.fn()}
        onAddRecipient={vi.fn()}
        label="Person hinzufügen"
      />,
    );

    fireEvent.mouseDown(screen.getByLabelText('Person hinzufügen'));
    const options = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(options.some((o) => o.includes('Beispiel Ida'))).toBe(true);
    expect(options.some((o) => o.includes('Muster Anna'))).toBe(true);
    expect(options.some((o) => o.includes('Ruhig Rudi'))).toBe(false);
    expect(options.some((o) => o.includes('Still Stefan'))).toBe(false);
  });
});
