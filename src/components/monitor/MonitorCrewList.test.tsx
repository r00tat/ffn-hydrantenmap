// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CrewAssignment } from '../firebase/firestore';
import MonitorCrewList from './MonitorCrewList';

const person = (
  id: string,
  name: string,
  extra: Partial<CrewAssignment> = {},
): CrewAssignment => ({
  id,
  recipientId: id,
  name,
  vehicleId: 'v1',
  vehicleName: 'TLFA',
  funktion: 'Feuerwehrmann',
  ...extra,
});

describe('MonitorCrewList', () => {
  it('zeigt die Funktion, aber nicht FM', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'Mustermann Max', { funktion: 'Gruppenkommandant' }),
          person('p2', 'Beispiel Otto'),
        ]}
      />,
    );
    expect(screen.getByText('GK')).toBeInTheDocument();
    expect(screen.queryByText('FM')).not.toBeInTheDocument();
    expect(screen.getByText('Beispiel Otto')).toBeInTheDocument();
  });

  it('zeigt die Qualifikationen aus BlaulichtSMS', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'Beispiel Ida', {
            qualifications: [
              {
                id: 'f-bot',
                shortForm: 'BOT',
                name: 'Bootsführer',
                order: 1,
                backgroundColor: '#0000ff',
                color: '#ffffff',
              },
            ],
          }),
        ]}
      />,
    );
    expect(screen.getByText('BOT')).toBeInTheDocument();
  });
});
