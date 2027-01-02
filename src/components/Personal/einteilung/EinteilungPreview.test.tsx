// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BUILTIN_CREW_FUNKTIONEN } from '../../../common/crewFunktionen';
import type { EinteilungRules } from '../../../common/crewProposal/einteilungRules';
import type { AlarmSample } from '../../../common/crewProposal/qualificationCatalog';
import { renderWithIntl } from '../../../test-utils/intlRender';
import EinteilungPreview from './EinteilungPreview';

const rules: EinteilungRules = {
  stages: [
    {
      funktion: 'Einsatzleiter',
      qualifications: [
        { shortForm: 'KDT', rank: 1 },
        { shortForm: 'KDTSTV', rank: 2 },
      ],
      oncePerFirecall: true,
      vehiclePreference: ['KDTFA'],
      replaces: ['Gruppenkommandant'],
    },
    { funktion: 'Maschinist', qualifications: [{ shortForm: 'MA', rank: 1 }] },
    { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK', rank: 1 }] },
    { funktion: 'Atemschutzträger', qualifications: [{ shortForm: 'ATS', rank: 1 }] },
  ],
  vehicles: [
    {
      vehicleName: 'KDTFA',
      seats: 3,
      positions: [{ funktion: 'Gruppenkommandant' }],
    },
    {
      vehicleName: 'TLFA',
      seats: 4,
      positions: [
        { funktion: 'Maschinist', qualifications: [{ shortForm: 'TLF', rank: 1 }] },
        { funktion: 'Gruppenkommandant' },
      ],
    },
  ],
};

const alarms: AlarmSample[] = [
  {
    alarmId: 'a1',
    alarmDate: '2026-12-01T10:00:00Z',
    title: 'B1 Testbrand',
    participants: [
      { recipientId: 'r1', name: 'Max Muster', shortForms: ['KDT'] },
      { recipientId: 'r2', name: 'Erika Beispiel', shortForms: ['TLF'] },
      { recipientId: 'r3', name: 'Hans Probe', shortForms: ['GK'] },
    ],
  },
];

function renderPreview() {
  return renderWithIntl(
    <EinteilungPreview
      rules={rules}
      funktionen={BUILTIN_CREW_FUNKTIONEN}
      catalog={[]}
      alarms={alarms}
      personal={[]}
      vehicleNames={['KDTFA', 'TLFA', 'RLFA']}
    />,
  );
}

describe('EinteilungPreview', () => {
  it('zeigt den Ablauf mit Besonderheiten und Lücken', () => {
    renderPreview();
    expect(screen.getByText('einmal je Einsatz · Vorzug: KDTFA')).toBeInTheDocument();
    expect(screen.getByText('ersetzt dort GK')).toBeInTheDocument();
    // ATS steht an keinem Fahrzeug.
    expect(screen.getByText('an keinem Fahrzeug – bleibt leer')).toBeInTheDocument();
    expect(screen.getByText('KDTFA: 3 Plätze')).toBeInTheDocument();
  });

  it('rechnet den Testlauf mit Begründung und zeigt, was entfällt', () => {
    renderPreview();
    const kdtfa = screen.getByText('KDTFA · 1/3').closest('div')!.parentElement!;
    expect(within(kdtfa).getByText('Max Muster')).toBeInTheDocument();
    expect(within(kdtfa).getByText('Stufe 1 über KDT (1. Wahl) · ohne Personenrang · 1 in Frage')).toBeInTheDocument();
    expect(within(kdtfa).getByText('GK entfällt, ersetzt durch EL')).toBeInTheDocument();
    expect(screen.getByText('Erika Beispiel')).toBeInTheDocument();
    expect(screen.getByText('Hans Probe')).toBeInTheDocument();
  });

  it('lässt bei einem Alarm nichts gewählt und rechnet nur mit den gewählten Fahrzeugen', () => {
    renderPreview();
    for (const name of ['KDTFA', 'TLFA', 'RLFA']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
    }
    // Ohne Ausrückeordnung: gerechnet mit den Fahrzeugen mit Regeln.
    expect(screen.getByText(/^TLFA ·/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'KDTFA' }));
    expect(screen.getByRole('button', { name: 'KDTFA' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/^TLFA ·/)).toBeNull();
    // Ohne TLFA sitzen Erika und Hans auf den freien Plätzen des KDTFA.
    expect(screen.getByText('KDTFA · 3/3')).toBeInTheDocument();
    expect(screen.getAllByText('Sitzplatz')).toHaveLength(2);
  });

  it('nennt je Fahrzeug die geltende Rangliste und warnt, wenn keine gilt', () => {
    renderWithIntl(
      <EinteilungPreview
        rules={{
          stages: [{ funktion: 'Maschinist', qualifications: [] }],
          vehicles: [
            {
              vehicleName: 'TLFA',
              positions: [
                { funktion: 'Maschinist', qualifications: [{ shortForm: 'TLF', rank: 1 }] },
              ],
            },
            { vehicleName: 'TB', positions: [{ funktion: 'Maschinist' }] },
          ],
        }}
        funktionen={BUILTIN_CREW_FUNKTIONEN}
        catalog={[]}
        alarms={[]}
        personal={[]}
        vehicleNames={['TLFA', 'TB']}
      />,
    );
    expect(screen.getByText('keine Rangliste der Stufe')).toBeInTheDocument();
    const tlfa = screen.getByText('TLFA').closest('li')!;
    expect(within(tlfa).getByText('TLF')).toBeInTheDocument();
    const tb = screen.getByText('TB').closest('li')!;
    expect(within(tb).getByText('keine Rangliste – bleibt immer offen')).toBeInTheDocument();
  });

  it('kennzeichnet Fahrzeuge, die die Liste der Stufe übernehmen', () => {
    renderPreview();
    const kdtfa = screen
      .getAllByText('KDTFA')
      .map((el) => el.closest('li'))
      .find(Boolean)!;
    expect(within(kdtfa).getByText('(wie Stufe)')).toBeInTheDocument();
  });

  it('rechnet auch einen vergangenen Einsatz mit dessen Fahrzeugen', () => {
    renderWithIntl(
      <EinteilungPreview
        rules={rules}
        funktionen={BUILTIN_CREW_FUNKTIONEN}
        catalog={[]}
        alarms={[
          ...alarms,
          {
            alarmId: 'firecall:f1',
            alarmDate: '2026-11-02T08:00:00Z',
            title: 'T1 Testeinsatz',
            source: 'firecall',
            vehicleNames: ['KDTFA'],
            participants: [{ recipientId: 'r9', name: 'Otto Beispiel', shortForms: ['KDT'] }],
          },
        ]}
        personal={[]}
        vehicleNames={['KDTFA', 'TLFA', 'RLFA']}
      />,
    );
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Alarm oder Einsatz' }));
    expect(screen.getByText('Vergangene Einsätze')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /T1 Testeinsatz · 1 Personen/ }));

    // Nur die Fahrzeuge des Einsatzes sind aktiv.
    expect(screen.getByRole('button', { name: 'KDTFA' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'TLFA' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Otto Beispiel')).toBeInTheDocument();
  });

  it('wählt im Testlauf die Ausrückeordnung nach der Alarmstufe und zeigt sie im Ablauf', () => {
    renderWithIntl(
      <EinteilungPreview
        rules={{
          ...rules,
          dispatchOrders: [
            { id: 'std', name: 'Standard', levels: [], vehicles: ['KDTFA', 'TLFA'] },
            { id: 'b1', name: 'Kleinbrand', levels: ['B1'], vehicles: ['TLFA'] },
          ],
        }}
        funktionen={BUILTIN_CREW_FUNKTIONEN}
        catalog={[]}
        alarms={[
          { ...alarms[0], alarmText: 'Neusiedl am See/Sirene/B1/Kleinbrand/Neusiedl am See/Ort/1' },
        ]}
        personal={[]}
        vehicleNames={['KDTFA', 'TLFA', 'RLFA']}
      />,
    );
    expect(screen.getByText('Kleinbrand (B1): TLFA')).toBeInTheDocument();
    expect(screen.getByText('Standard (jede Stufe): KDTFA › TLFA')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Ausrückeordnung' })).toHaveTextContent(
      'Kleinbrand',
    );
    // Nichts gewählt: gerechnet nur mit den Fahrzeugen der Regel.
    expect(screen.getByRole('button', { name: 'TLFA' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/^TLFA ·/)).toBeInTheDocument();
    expect(screen.queryByText(/^KDTFA ·/)).toBeNull();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Ausrückeordnung' }));
    fireEvent.click(screen.getByRole('option', { name: 'Standard' }));
    expect(screen.getByText(/^KDTFA ·/)).toBeInTheDocument();
  });

  it('wählt ohne Fahrzeug wie am Tablet die der Ausrückeordnung und sagt es', () => {
    renderWithIntl(
      <EinteilungPreview
        rules={{
          ...rules,
          dispatchOrders: [{ id: 'std', name: 'Standard', levels: [], vehicles: ['TLFA'] }],
        }}
        funktionen={BUILTIN_CREW_FUNKTIONEN}
        catalog={[]}
        alarms={[
          {
            alarmId: 'firecall:f1',
            alarmDate: '2026-11-02T08:00:00Z',
            title: 'T1 Testeinsatz',
            source: 'firecall',
            vehicleNames: [],
            participants: [
              { recipientId: 'r9', name: 'Otto Beispiel', shortForms: ['TLF'] },
              { recipientId: 'r10', name: 'Eva Probe', shortForms: [] },
            ],
          },
        ]}
        personal={[]}
        vehicleNames={['KDTFA', 'TLFA', 'RLFA']}
      />,
    );
    const hint = /Kein Fahrzeug gewählt – wie am Tablet die Fahrzeuge der Ausrückeordnung „Standard“/;
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'TLFA' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/^TLFA ·/)).toBeInTheDocument();
    expect(screen.getByText('Otto Beispiel')).toBeInTheDocument();

    // Selbst gewählt: kein Hinweis mehr, gerechnet mit der Wahl.
    fireEvent.click(screen.getByRole('button', { name: 'KDTFA' }));
    expect(screen.queryByText(hint)).toBeNull();
    expect(screen.queryByText(/^TLFA ·/)).toBeNull();
    // Wieder abgewählt: wieder die Ausrückeordnung.
    fireEvent.click(screen.getByRole('button', { name: 'KDTFA' }));
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'KDTFA' })).toHaveAttribute('aria-pressed', 'false');
  });

  describe('Historie, Reihenfolge und Ort', () => {
    const orderedRules: EinteilungRules = {
      ...rules,
      dispatchOrders: [
        { id: 'std', name: 'Standard', levels: [], vehicles: ['TLFA', 'KDTFA'] },
        { id: 'ueb', name: 'Überörtlich', levels: [], ueberoertlich: true, vehicles: ['RLFA'] },
      ],
    };
    const station = { lat: 47.9484, lng: 16.8484 };
    const bma: AlarmSample = {
      ...alarms[0],
      alarmId: 'a7',
      title: 'BMA Hotel',
      alarmText: 'Neusiedl am See/SA1/BMA/Hotel Beispiel/Seestraße/40',
      position: { lat: 47.9455, lng: 16.8425 },
    };
    const vehiclesOnly: AlarmSample = {
      alarmId: 'firecall:f7',
      alarmDate: '2026-12-12T21:46:00Z',
      title: 'BMA Hotel (Einsatz)',
      source: 'firecall',
      alarmIds: ['a7'],
      vehicleNames: ['KDTFA'],
      participants: [],
    };

    function renderWith(samples: AlarmSample[]) {
      return renderWithIntl(
        <EinteilungPreview
          rules={orderedRules}
          funktionen={BUILTIN_CREW_FUNKTIONEN}
          catalog={[]}
          alarms={samples}
          personal={[]}
          vehicleNames={['KDTFA', 'TLFA', 'RLFA']}
          station={station}
        />,
      );
    }

    it('wählt bei einem Alarm die Fahrzeuge seines Einsatzes aus der Historie', () => {
      renderWith([bma, vehiclesOnly]);
      expect(screen.getByRole('button', { name: 'KDTFA' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'TLFA' })).toHaveAttribute('aria-pressed', 'false');
      // Ein Einsatz ohne Einteilung steht nicht zur Wahl.
      fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Alarm oder Einsatz' }));
      expect(screen.queryByRole('option', { name: /BMA Hotel \(Einsatz\)/ })).toBeNull();
    });

    it('erkennt eine BMA ohne Ortsnamen über die Koordinaten als örtlich', () => {
      renderWith([bma]);
      expect(screen.getByRole('switch', { name: 'überörtlich' })).not.toBeChecked();
      expect(screen.getByText('laut Umkreis um das Feuerwehrhaus')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Ausrückeordnung' })).toHaveTextContent(
        'Standard',
      );
    });

    it('zeigt die Fahrzeuge in der Reihenfolge der Ausrückeordnung', () => {
      renderWith([bma]);
      const chips = ['KDTFA', 'TLFA', 'RLFA']
        .map((name) => screen.getByRole('button', { name }))
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
        .map((el) => el.textContent);
      expect(chips).toEqual(['TLFA', 'KDTFA', 'RLFA']);
    });
  });
});
