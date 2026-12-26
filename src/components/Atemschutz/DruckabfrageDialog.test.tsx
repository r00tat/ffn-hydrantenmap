// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AtemschutzTrupp } from '../../common/atemschutz';
import { renderWithIntl } from '../../test-utils/intlRender';
import DruckabfrageDialog from './DruckabfrageDialog';

const trupp: AtemschutzTrupp = {
  id: 't1',
  truppKey: 'k1',
  laufendeNummer: 1,
  truppName: 'Trupp 1',
  feuerwehr: 'Neusiedl am See',
  mitglieder: ['Anna Beispiel'],
  status: 'imEinsatz',
  bereitSeit: '2026-09-02T10:00:00.000Z',
  abmarschZeit: '2026-09-02T10:00:00.000Z',
  druckAbmarsch: 300,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
};

function render(zielMeldungFehlt = true, rueckzugGemeldet = false) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  renderWithIntl(
    <DruckabfrageDialog
      open
      trupp={trupp}
      zielMeldungFehlt={zielMeldungFehlt}
      rueckzugGemeldet={rueckzugGemeldet}
      onClose={vi.fn()}
      onSave={onSave}
    />,
  );
  return onSave;
}

const ankunftHaken = () =>
  screen.getByRole('checkbox', { name: /am Einsatzziel angekommen/ });
const rueckzugHaken = () =>
  screen.getByRole('checkbox', { name: /Rückmarsch angetreten/ });

describe('DruckabfrageDialog', () => {
  it('hakt die Ankunft nicht vor, solange sie fehlt', () => {
    // Vorbelegt hätte jede gewöhnliche Zwischenabfrage als Ankunft gegolten,
    // und daraus rechnet sich der Rückmarschdruck.
    render(true);
    expect(ankunftHaken()).not.toBeChecked();
    expect(
      screen.getByText(/noch keine Ankunft am Einsatzziel erfasst/),
    ).toBeInTheDocument();
  });

  it('blendet die Ankunft aus, sobald sie gemeldet ist', async () => {
    // Die Ankunft ist ein **Ereignis** und kein Zustand: Sie gibt es genau
    // einmal. Vorbelegt schrieb jede weitere Abfrage erneut `amZiel`, und im
    // Verlauf stand dann an jeder Zeile „Ankunft".
    const onSave = render(false);
    expect(
      screen.queryByRole('checkbox', { name: /am Einsatzziel angekommen/ }),
    ).toBeNull();
    expect(screen.queryByText(/noch keine Ankunft/)).toBeNull();

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '150',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].amZiel).toBe(false);
  });

  it('blendet den Rückzug aus, sobald er angetreten ist', async () => {
    // Aus demselben Grund: Ein zweites „Rückzug angetreten" gibt es nicht.
    const onSave = render(false, true);
    expect(
      screen.queryByRole('checkbox', { name: /Rückmarsch angetreten/ }),
    ).toBeNull();

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '80',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].rueckzug).toBe(false);
  });

  it('hakt den Rückzug nicht vor, solange er nicht gemeldet ist', () => {
    // Er beendet die Warnungen — das darf nicht aus Versehen passieren.
    render(false);
    expect(rueckzugHaken()).not.toBeChecked();
  });

  it('nimmt die Ankunft auf, wenn sie angekreuzt wird', async () => {
    const onSave = render(true);
    await userEvent.click(ankunftHaken());
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '250',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ druck: 250, amZiel: true });
  });

  it('speichert erst mit einem Druck', async () => {
    const onSave = render();
    const speichern = screen.getByRole('button', { name: 'Speichern' });
    expect(speichern).toBeDisabled();

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '200',
    );
    await waitFor(() => expect(speichern).toBeEnabled());
    await userEvent.click(speichern);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ druck: 200, amZiel: false });
  });

  it('lehnt einen unsinnig hohen Druck ab', async () => {
    render();
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '900',
    );
    expect(
      await screen.findByText('Druck muss zwischen 0 und 400 bar liegen'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  });

  it('lässt den Zeitpunkt ohne Änderung weg — Sekunden bleiben erhalten', async () => {
    // `datetime-local` kennt nur Minuten. Fehlt der Zeitpunkt, nimmt
    // `buildDruckabfrage` den Moment des Speicherns samt Sekunden — sonst wäre
    // der gemessene Verbrauch um bis zu eine Minute verschoben.
    const onSave = render();
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '180',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('zeitpunkt');
  });

  it('schickt einen von Hand eingetippten Zeitpunkt mit', async () => {
    // Die Meldung kommt über Funk und wird eine Minute später erfasst.
    const onSave = render();
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /Geringster Druck/ }),
      '180',
    );
    fireEvent.change(screen.getByLabelText(/Zeitpunkt der Meldung/), {
      target: { value: '2026-09-02T10:05' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].zeitpunkt).toBe(
      new Date('2026-09-02T10:05').toISOString(),
    );
  });
});

const tagebuchHaken = () =>
  screen.getByRole('checkbox', { name: /Eintrag ins Einsatztagebuch/ });

describe('DruckabfrageDialog als Statusmeldung', () => {
  it('speichert eine Meldung ohne Druck, wenn eine Bemerkung dasteht', async () => {
    const onSave = render();
    fireEvent.change(screen.getByLabelText(/Bemerkung/), {
      target: { value: 'starke Verrauchung' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      bemerkung: 'starke Verrauchung',
    });
    expect(onSave.mock.calls[0][0].druck).toBeUndefined();
  });

  it('lässt das Tagebuch-Häkchen leer — Zwischenabfragen bleiben draußen', () => {
    render();
    expect(tagebuchHaken()).not.toBeChecked();
    expect(tagebuchHaken()).not.toBeDisabled();
  });

  it('setzt und sperrt das Häkchen, sobald die Ankunft neu gemeldet wird', async () => {
    // Ankunft und Rückzug sind Einsatzereignisse — der Eintrag entsteht
    // unabhängig vom Haken, und das soll man sehen.
    const onSave = render(true);
    fireEvent.click(ankunftHaken());
    expect(tagebuchHaken()).toBeChecked();
    expect(tagebuchHaken()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Geringster Druck/), {
      target: { value: '240' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].tagebuch).toBe(true);
  });

  it('sperrt das Häkchen nicht, wenn die Ankunft längst gemeldet ist', () => {
    // Dann ist die Abfrage eine gewöhnliche Zwischenmeldung.
    render(false);
    expect(tagebuchHaken()).not.toBeDisabled();
  });
});

describe('DruckabfrageDialog — bearbeiten', () => {
  const abfrage = {
    zeitpunkt: '2026-09-02T10:05:12.000Z',
    druck: 280,
    amZiel: true,
    bemerkung: 'vertippt',
    erfasstVon: 'u1',
  };

  function renderEdit() {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderWithIntl(
      <DruckabfrageDialog
        open
        trupp={{ ...trupp, abfragen: [abfrage] }}
        abfrage={abfrage}
        // Die Ankunft ist mit genau dieser Meldung erfasst — der Haken muss
        // trotzdem da sein, sonst ließe sie sich nicht zurücknehmen.
        zielMeldungFehlt={false}
        rueckzugGemeldet={false}
        onClose={vi.fn()}
        onSave={onSave}
        onDelete={onDelete}
      />,
    );
    return { onSave, onDelete };
  }

  it('belegt die Felder mit der erfassten Meldung vor', () => {
    renderEdit();
    expect(screen.getByText('Meldung bearbeiten')).toBeInTheDocument();
    expect(screen.getByLabelText(/Geringster Druck/)).toHaveValue(280);
    expect(ankunftHaken()).toBeChecked();
    expect(screen.getByLabelText('Bemerkung')).toHaveValue('vertippt');
    // Das Tagebuch wird beim Korrigieren nicht angefasst.
    expect(
      screen.queryByRole('checkbox', { name: /Einsatztagebuch/ }),
    ).not.toBeInTheDocument();
  });

  it('speichert den korrigierten Druck und behält den Zeitpunkt samt Sekunden', async () => {
    const { onSave } = renderEdit();
    fireEvent.change(screen.getByLabelText(/Geringster Druck/), {
      target: { value: '208' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ druck: 208, amZiel: true });
    expect(onSave.mock.calls[0][0].zeitpunkt).toBeUndefined();
  });

  it('löscht erst nach der Bestätigung im Dialog', async () => {
    const { onDelete } = renderEdit();
    await userEvent.click(screen.getByRole('button', { name: 'Meldung löschen' }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Diese Meldung wirklich löschen?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalled());
  });
});

describe('DruckabfrageDialog mit Ereignis aus der Karte', () => {
  function renderEreignis(
    ereignis: 'amZiel' | 'rueckzug' | 'pauseStart' | 'pauseEnde',
    vermuteterDruck?: number,
  ) {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderWithIntl(
      <DruckabfrageDialog
        open
        trupp={trupp}
        zielMeldungFehlt
        rueckzugGemeldet={false}
        ereignis={ereignis}
        vermuteterDruck={vermuteterDruck}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    return onSave;
  }

  it('hakt die Ankunft vor, wenn sie über den Knopf kommt', () => {
    renderEreignis('amZiel');
    expect(ankunftHaken()).toBeChecked();
  });

  it('hakt den Rückzug vor, wenn er über den Knopf kommt', () => {
    renderEreignis('rueckzug');
    expect(rueckzugHaken()).toBeChecked();
  });

  it('speichert eine Pause auch ohne Druck und nennt den vermuteten Druck', async () => {
    const onSave = renderEreignis('pauseStart', 212.4);
    expect(screen.getByText(/vermutet etwa 212 bar/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /am Einsatzziel angekommen/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ pause: 'start' });
    expect(onSave.mock.calls[0][0].druck).toBeUndefined();
  });

  it('beendet die Pause mit dem Fortsetzen', async () => {
    const onSave = renderEreignis('pauseEnde');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ pause: 'ende' });
  });
});

describe('DruckabfrageDialog with an estimate', () => {
  const pressureField = () => screen.getByRole('spinbutton', { name: /Geringster Druck/ });

  function renderEstimate(vermuteterDruck?: number) {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const dialog = (estimate?: number) => (
      <DruckabfrageDialog
        open
        trupp={trupp}
        vermuteterDruck={estimate}
        zielMeldungFehlt
        rueckzugGemeldet={false}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    renderWithIntl(dialog(vermuteterDruck));
    return onSave;
  }

  it('starts with the rounded estimate and saves it once confirmed', async () => {
    const onSave = renderEstimate(187.4);
    expect(pressureField()).toHaveValue(180);
    expect(screen.getByText(/Geschätzt/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].druck).toBe(180);
  });

  it('is replaced by typing', async () => {
    renderEstimate(187.4);
    await userEvent.keyboard('165');
    expect(pressureField()).toHaveValue(165);
    expect(screen.queryByText(/Geschätzt/)).toBeNull();
  });

  it('can be cleared', () => {
    renderEstimate(187.4);
    fireEvent.change(pressureField(), { target: { value: '' } });
    expect(pressureField()).toHaveValue(null);
  });

  it('does not report the untouched estimate with the arrival', async () => {
    const onSave = renderEstimate(187.4);
    await userEvent.click(ankunftHaken());
    expect(pressureField()).toHaveValue(null);
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].druck).toBeUndefined();
  });

  it('stays empty without a usable estimate', () => {
    renderEstimate(3);
    expect(pressureField()).toHaveValue(null);
  });
});
