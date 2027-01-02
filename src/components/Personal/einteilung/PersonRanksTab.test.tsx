// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_CREW_FUNKTIONEN } from '../../../common/crewFunktionen';
import { renderWithIntl } from '../../../test-utils/intlRender';

const { saveEinteilungRules, savePersonQualificationRanks, showSnackbar, downloadText, state } = vi.hoisted(() => ({
  downloadText: vi.fn(async (_text: string, _filename: string, _mimeType: string) => {}),
  saveEinteilungRules: vi.fn(async (_input: unknown) => ({ success: true })),
  savePersonQualificationRanks: vi.fn(async (_input: unknown) => ({ success: true })),
  showSnackbar: vi.fn(),
  state: { rules: undefined as unknown },
}));

vi.mock('../../../app/groups/einteilungRulesActions', () => ({
  saveEinteilungRules,
  savePersonQualificationRanks,
  loadFirecallSamples: async () => ({ firecalls: [] }),
  loadBlaulichtSmsQualifications: async () => ({
    catalog: [
      { shortForm: 'KDT', name: 'Kommandant', order: 1, backgroundColor: '#c00', color: '#fff' },
      { shortForm: 'TLF', name: 'Maschinist TLF', order: 2, backgroundColor: '#00c', color: '#fff' },
    ],
    recipients: [
      { recipientId: 'r1', name: 'Muster Max', shortForms: ['KDT'] },
      { recipientId: 'alarm-uuid-2', name: 'Beispiel Erika', shortForms: ['TLF'] },
      { recipientId: 'r6', name: 'Zach Olga', shortForms: ['KDT'] },
    ],
  }),
}));
vi.mock('../../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: state.rules, loaded: true }),
}));
vi.mock('../../../hooks/useGroupCrewFunktionen', () => ({
  default: () => BUILTIN_CREW_FUNKTIONEN,
}));
vi.mock('../../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [
      { id: 'k1', name: 'KDTFA' },
      { id: 'k2', name: 'WLA Mulde' },
      { id: 'k3', name: 'Anhänger Stromerzeuger' },
    ],
  }),
}));
vi.mock('../../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({
    persons: [
      { id: 'p1', name: 'Max Muster', blaulichtSmsRecipientId: 'r1', active: true },
      { id: 'p2', name: 'Erika Beispiel', active: true, qualifikationRang: { KDT: 2 } },
      { id: 'p3', name: 'Hans Probe', active: true },
      { id: 'p4', name: 'Rita Reserve', active: true, reserve: true },
      {
        id: 'p5',
        name: 'Anton Zeller',
        active: true,
        qualifikationRang: { TLF: 1 },
        zusatzQualifikationen: ['TEC'],
      },
      // Gepflegt wie in BlaulichtSMS, „Nachname Vorname“.
      { id: 'p6', name: 'Zach Olga', blaulichtSmsRecipientId: 'r6', active: true },
    ],
  }),
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));

vi.mock('../../firebase/download', () => ({ downloadText }));

import PersonRanksTab from './PersonRanksTab';

beforeEach(() => {
  vi.clearAllMocks();
  state.rules = undefined;
});

describe('PersonRanksTab', () => {
  it('zeigt die Ränge als Tabelle: Person × Qualifikation, Alarm über ID oder Namen', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    // Ohne Regeln sind alle Qualifikationen Spalten.
    const maxKdt = await screen.findByLabelText('Rang von Max Muster in KDT');
    expect(maxKdt).toHaveValue(null);
    // Max hat KDT laut Alarm (ID), Erika TLF (fremde ID, Name genügt).
    expect(maxKdt).toHaveAttribute('placeholder', '50');
    expect(maxKdt).toHaveAttribute('max', '100');
    expect(screen.getByLabelText('Rang von Erika Beispiel in TLF')).toHaveAttribute('placeholder', '50');
    expect(screen.getByLabelText('Rang von Max Muster in TLF')).toHaveAttribute('placeholder', '');
    // Erikas Rang aus der App, ohne KDT im Alarm.
    expect(screen.getByLabelText('Rang von Erika Beispiel in KDT')).toHaveValue(2);
    // Ohne bekannte Qualifikation und Reserve nicht in der Vorgabe.
    expect(screen.queryByLabelText('Rang von Hans Probe in KDT')).toBeNull();
    expect(screen.queryByLabelText(/Rita Reserve/)).toBeNull();
  });

  function rowNames() {
    return screen
      .getAllByLabelText(/^Rang von .* in KDT$/)
      .map((input) => input.getAttribute('aria-label')!.replace(/^Rang von (.*) in KDT$/, '$1'));
  }

  it('sortiert nach Nachnamen', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));
    // Gepflegt als „Vorname Nachname“: das letzte Wort zählt.
    expect(rowNames()).toEqual(['Erika Beispiel', 'Max Muster', 'Hans Probe', 'Zach Olga', 'Anton Zeller']);
  });

  it('nimmt den Namen aus BlaulichtSMS, wenn die Person zugeordnet ist', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));
    // Nach dem letzten Wort stünde „Olga“ vor „Probe“; BlaulichtSMS sagt
    // „Zach Olga“, also Nachname Zach.
    expect(rowNames().slice(-2)).toEqual(['Zach Olga', 'Anton Zeller']);
  });

  it('sortiert per Klick nach einer Qualifikation, ein zweiter Klick wieder nach Namen', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));

    fireEvent.click(screen.getByRole('button', { name: 'Nach TLF sortieren' }));
    // Zeller hat Rang 1, Beispiel TLF laut Alarm (Vorgabe 50), der Rest ohne TLF.
    expect(rowNames()).toEqual(['Anton Zeller', 'Erika Beispiel', 'Max Muster', 'Hans Probe', 'Zach Olga']);

    fireEvent.click(screen.getByRole('button', { name: 'Nach TLF sortieren' }));
    expect(rowNames()).toEqual(['Erika Beispiel', 'Max Muster', 'Hans Probe', 'Zach Olga', 'Anton Zeller']);
  });

  it('sortiert beim Tippen nicht um, erst nach dem Speichern', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    fireEvent.click(screen.getByRole('button', { name: 'Nach KDT sortieren' }));
    const before = rowNames();
    fireEvent.change(screen.getByLabelText('Rang von Max Muster in KDT'), {
      target: { value: '1' },
    });
    expect(rowNames()).toEqual(before);
  });

  it('hat immer eine Spalte FM für die Sitzplätze, vorne und mit Vorgabe 50 für alle', async () => {
    state.rules = {
      stages: [{ funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'KDT', rank: 1 }] }],
      vehicles: [],
    };
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    const fm = await screen.findByLabelText('Rang von Max Muster in FM');
    expect(fm).toHaveAttribute('placeholder', '50');
    expect(screen.getByLabelText('Rang von Erika Beispiel in FM')).toHaveAttribute('placeholder', '50');
    const headers = screen.getAllByRole('button', { name: /^Nach .* sortieren$/ });
    expect(headers[0]).toHaveAccessibleName('Nach FM sortieren');
  });

  it('findet Personen ohne Qualifikation über die Suche und den Schalter', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');

    fireEvent.change(screen.getByLabelText('Person suchen'), { target: { value: 'hans' } });
    expect(screen.getByLabelText('Rang von Hans Probe in KDT')).toBeInTheDocument();
    expect(screen.queryByLabelText('Rang von Max Muster in KDT')).toBeNull();

    fireEvent.change(screen.getByLabelText('Person suchen'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));
    expect(screen.getByLabelText('Rang von Hans Probe in KDT')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Rita Reserve/)).toBeNull();
  });

  it('zeigt mit Regeln nur deren Qualifikationen, auf Wunsch alle', async () => {
    state.rules = {
      stages: [{ funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'KDT', rank: 1 }] }],
      vehicles: [],
    };
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    expect(screen.queryByLabelText('Rang von Erika Beispiel in TLF')).toBeNull();

    fireEvent.click(screen.getByLabelText('Alle Qualifikationen'));
    expect(screen.getByLabelText('Rang von Erika Beispiel in TLF')).toBeInTheDocument();
  });

  it('speichert geänderte Ränge zusammen mit den bestehenden', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    fireEvent.change(await screen.findByLabelText('Rang von Max Muster in KDT'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Rang von Erika Beispiel in TLF'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));

    await waitFor(() =>
      expect(savePersonQualificationRanks).toHaveBeenCalledWith({
        groupId: 'ffnd',
        ranks: [
          { personId: 'p1', qualifikationRang: { KDT: 1 } },
          { personId: 'p2', qualifikationRang: { KDT: 2, TLF: 3 } },
        ],
      }),
    );
  });

  it('entfernt einen Rang, wenn die Zelle geleert wird', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    fireEvent.change(await screen.findByLabelText('Rang von Erika Beispiel in KDT'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));

    await waitFor(() =>
      expect(savePersonQualificationRanks).toHaveBeenCalledWith({
        groupId: 'ffnd',
        ranks: [{ personId: 'p2', qualifikationRang: {} }],
      }),
    );
  });

  describe('CSV export and import', () => {
    function importFile(...lines: string[]) {
      const bytes = new TextEncoder().encode(lines.join('\n'));
      const file = new File([bytes], 'ranks.csv', { type: 'text/csv' });
      // jsdom has no File.arrayBuffer().
      file.arrayBuffer = async () => bytes.buffer as ArrayBuffer;
      fireEvent.change(screen.getByLabelText('CSV importieren'), { target: { files: [file] } });
    }

    it('exports the people of the table, unsaved edits included', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      fireEvent.change(await screen.findByLabelText('Rang von Max Muster in KDT'), {
        target: { value: '7' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'CSV exportieren' }));

      const [text, filename] = downloadText.mock.calls[0];
      expect(filename).toBe('raenge-ffnd.csv');
      const lines = text.slice(1).split('\r\n');
      expect(lines[0]).toBe('Name;BlaulichtSMS-ID;Nur Einsatzkarte;Rang FM;Rang KDT;Rang TLF;Rang TEC');
      expect(lines).toContain('Max Muster;r1;;;7;;');
      expect(lines).toContain('Anton Zeller;;TEC;;;1;');
      expect(text).not.toContain('Rita Reserve');
    });

    it('enters an import in the table and saves only on the button', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      await screen.findByLabelText('Rang von Max Muster in KDT');
      importFile(
        'Name;Nur Einsatzkarte;Rang KDT;Rang NEU',
        'Muster Max;TEC;5;9',
        'Erika Beispiel;;;',
        'Niemand Da;;1;',
      );

      expect(await screen.findByLabelText('Rang von Max Muster in NEU')).toHaveValue(9);
      expect(screen.getByLabelText('Rang von Max Muster in KDT')).toHaveValue(5);
      expect(screen.getByText(/2 Personen werden geändert/)).toBeInTheDocument();
      expect(screen.getByText(/Zeile 4: Niemand Da nicht gefunden/)).toBeInTheDocument();
      expect(savePersonQualificationRanks).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));
      await waitFor(() =>
        expect(savePersonQualificationRanks).toHaveBeenCalledWith({
          groupId: 'ffnd',
          ranks: [
            {
              personId: 'p1',
              qualifikationRang: { KDT: 5, NEU: 9 },
              zusatzQualifikationen: ['TEC'],
            },
            { personId: 'p2', qualifikationRang: {} },
          ],
        }),
      );
    });

    it('discards an import', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      await screen.findByLabelText('Rang von Max Muster in KDT');
      importFile('Name;Rang KDT', 'Max Muster;5');
      fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
      expect(screen.getByLabelText('Rang von Max Muster in KDT')).toHaveValue(null);
      expect(screen.getByRole('button', { name: 'Ränge speichern' })).toBeDisabled();
    });

    it('explains a file that does not fit', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      await screen.findByLabelText('Rang von Max Muster in KDT');
      importFile('Name;Telefon', 'Max Muster;1');
      expect(await screen.findByText(/Die Datei passt nicht/)).toBeInTheDocument();
    });
  });

  describe('Qualifikationen nur in der Einsatzkarte', () => {
    it('zeigt sie als eigene Spalte, angehakt und mit Vorgabe 50', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      const cell = await screen.findByLabelText('Rang von Anton Zeller in TEC');
      expect(cell).toHaveAttribute('placeholder', '50');
      expect(
        screen.getByRole('checkbox', { name: 'TEC für Anton Zeller in der Einsatzkarte vergeben' }),
      ).toBeChecked();
    });

    it('zeigt sie auch mit Regeln als Spalte, in denen das Kürzel nicht vorkommt', async () => {
      state.rules = {
        stages: [{ funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'KDT', rank: 1 }] }],
        vehicles: [],
      };
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      expect(await screen.findByLabelText('Rang von Anton Zeller in TEC')).toBeInTheDocument();
    });

    it('bietet keinen Haken, wo BlaulichtSMS das Kürzel schon liefert, und keinen für FM', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      await screen.findByLabelText('Rang von Max Muster in KDT');
      expect(
        screen.queryByRole('checkbox', { name: 'KDT für Max Muster in der Einsatzkarte vergeben' }),
      ).toBeNull();
      expect(
        screen.queryByRole('checkbox', { name: 'FM für Max Muster in der Einsatzkarte vergeben' }),
      ).toBeNull();
    });

    it('vergibt und entzieht sie und speichert sie mit den Rängen', async () => {
      renderWithIntl(<PersonRanksTab groupId="ffnd" />);
      await screen.findByLabelText('Rang von Max Muster in KDT');
      fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));

      const hans = screen.getByRole('checkbox', {
        name: 'KDT für Hans Probe in der Einsatzkarte vergeben',
      });
      fireEvent.click(hans);
      expect(hans).toBeChecked();
      expect(screen.getByLabelText('Rang von Hans Probe in KDT')).toHaveAttribute('placeholder', '50');
      fireEvent.click(
        screen.getByRole('checkbox', { name: 'TEC für Anton Zeller in der Einsatzkarte vergeben' }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));

      await waitFor(() =>
        expect(savePersonQualificationRanks).toHaveBeenCalledWith({
          groupId: 'ffnd',
          ranks: [
            { personId: 'p3', qualifikationRang: {}, zusatzQualifikationen: ['KDT'] },
            { personId: 'p5', qualifikationRang: { TLF: 1 }, zusatzQualifikationen: [] },
          ],
        }),
      );
    });
  });
});

