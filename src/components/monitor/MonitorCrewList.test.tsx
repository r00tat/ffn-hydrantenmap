// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CrewAssignment } from '../firebase/firestore';
import MonitorCrewList from './MonitorCrewList';

const person = (id: string, name: string, extra: Partial<CrewAssignment> = {}): CrewAssignment => ({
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

  it('hält bei FM den Platz der Funktion frei, damit die Namen fluchten', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'Mustermann Max', { funktion: 'Gruppenkommandant' }),
          person('p2', 'Beispiel Otto'),
        ]}
      />,
    );
    expect(screen.getByTestId('funktion-placeholder')).toBeInTheDocument();
  });

  it('färbt GK grün, MA blau und ATS gelb', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'A', { funktion: 'Gruppenkommandant' }),
          person('p2', 'B', { funktion: 'Maschinist' }),
          person('p3', 'C', { funktion: 'Atemschutzträger' }),
        ]}
      />,
    );
    const bg = (label: string) =>
      getComputedStyle(screen.getByText(label).closest('.MuiChip-root')!).backgroundColor;
    expect(bg('GK')).toBe('rgb(46, 125, 50)');
    expect(bg('MA')).toBe('rgb(21, 101, 192)');
    expect(bg('ATS')).toBe('rgb(249, 168, 37)');
  });

  it('markiert Personen aus der Alarmierung grün wie die Zusagen bei BlaulichtSMS', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'Aus Alarm', { source: 'alarm' }),
          person('p2', 'Von Hand', { source: 'manual' }),
        ]}
      />,
    );
    const [alarm, manual] = screen.getAllByTestId('crew-card');
    expect(getComputedStyle(alarm).borderLeftColor).toBe('rgb(8, 138, 8)');
    expect(getComputedStyle(manual).borderLeftColor).not.toBe('rgb(8, 138, 8)');
  });
});
