// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resolveCrewFunktionen } from '../../common/crewFunktionen';
import { CrewFunktionenProvider } from '../../hooks/useCrewFunktionen';
import { renderWithIntl } from '../../test-utils/intlRender';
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

  it('zeigt ZK und EL in den Vorgabefarben', () => {
    render(
      <MonitorCrewList
        crew={[
          person('p1', 'Zug Zora', { funktion: 'Zugskommandant' }),
          person('p2', 'Leit Lena', { funktion: 'Einsatzleiter' }),
        ]}
      />,
    );
    expect(screen.getByText('ZK').closest('.MuiChip-root')).toHaveStyle({
      backgroundColor: '#ffffff',
      color: '#000000',
      border: '2px solid #000000',
    });
    expect(screen.getByText('EL').closest('.MuiChip-root')).toHaveStyle({
      backgroundColor: '#e200ff',
      color: '#000000',
    });
  });

  it('nimmt Kürzel und Farben der Gruppe, auch eigene Funktionen', () => {
    render(
      <CrewFunktionenProvider
        funktionen={resolveCrewFunktionen([
          { id: 'Maschinist', name: 'Maschinist', shortForm: 'MASCH', backgroundColor: '#123456' },
          { id: 'c-san', name: 'Sanitäter', shortForm: 'SAN' },
        ])}
      >
        <MonitorCrewList
          crew={[
            person('p1', 'Fahr Fritz', { funktion: 'Maschinist' }),
            person('p2', 'Hilf Hanna', { funktion: 'c-san' }),
          ]}
        />
      </CrewFunktionenProvider>,
    );
    expect(screen.getByText('MASCH').closest('.MuiChip-root')).toHaveStyle({
      backgroundColor: '#123456',
    });
    expect(screen.getByText('SAN')).toBeInTheDocument();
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

  it('shows message and arrival time, also without qualifications', () => {
    renderWithIntl(
      <MonitorCrewList
        showQualifications={false}
        crew={[
          person('p1', 'Mustermann Max', {
            participationMessage: 'Test Nachricht',
            estimatedArrival: '2026-12-18T14:47:14.101Z',
          }),
          person('p2', 'Beispiel Otto'),
        ]}
      />,
    );
    expect(screen.getByText('Test Nachricht')).toBeInTheDocument();
    expect(screen.getByText('an ~15:47')).toBeInTheDocument();
    expect(screen.getAllByTestId('crew-message')).toHaveLength(1);
  });
});
