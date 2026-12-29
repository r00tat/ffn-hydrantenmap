// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import TruppDialog from './TruppDialog';

function render(props: Partial<React.ComponentProps<typeof TruppDialog>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  renderWithIntl(
    <TruppDialog
      open
      feuerwehren={['Neusiedl am See']}
      personSuggestions={['Anna Beispiel']}
      onClose={vi.fn()}
      onSave={onSave}
      {...props}
    />,
  );
  return { onSave };
}

describe('TruppDialog', () => {
  it('fragt am Sammelplatz nicht nach der Einheit', () => {
    // Dort steht beim Erfassen noch nicht fest, wohin der Trupp geht — das
    // entscheidet sich beim Entsenden.
    render();
    expect(screen.queryByLabelText(/Taktische Einheit/)).toBeNull();
  });

  it('belegt die Einheit mit der eigenen vor', async () => {
    // Wer bei seinem Fahrzeug einen Trupp erfasst, erfasst ihn für dieses —
    // das Feld soll das schon zeigen und nicht erst beim Speichern zufallen.
    const { onSave } = render({
      einheitVorschlaege: ['RLFA-ND', 'TLFA'],
      einheitVorgabe: 'RLFA-ND',
    });
    expect(screen.getByLabelText(/Taktische Einheit/)).toHaveValue('RLFA-ND');

    fireEvent.change(screen.getByLabelText(/Feuerwehr/), {
      target: { value: 'Neusiedl am See' },
    });
    // Das Chip-Feld trägt sein Label an mehreren Knoten — der erste ist das
    // Eingabefeld.
    const mitglieder = screen.getAllByLabelText(/Truppmitglieder/)[0];
    fireEvent.change(mitglieder, { target: { value: 'Anna Beispiel' } });
    fireEvent.keyDown(mitglieder, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: /speichern/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].entsendetAn).toBe('RLFA-ND');
  });

  it('lässt die Einheit eines bestehenden Trupps stehen', () => {
    render({
      einheitVorschlaege: ['RLFA-ND'],
      einheitVorgabe: 'RLFA-ND',
      trupp: {
        truppKey: 'k1',
        laufendeNummer: 1,
        feuerwehr: 'Neusiedl am See',
        mitglieder: ['Anna Beispiel'],
        status: 'bereit',
        bereitSeit: '2026-09-02T10:00:00.000Z',
        entsendetAn: 'TLFA',
        createdAt: '',
        createdBy: '',
        updatedAt: '',
        updatedBy: '',
      },
    });
    expect(screen.getByLabelText(/Taktische Einheit/)).toHaveValue('TLFA');
  });
});

describe('TruppDialog: Namen korrigieren', () => {
  it('gibt eine Korrektur als Umbenennung heraus', async () => {
    const { onSave } = render({
      trupp: {
        truppKey: 'k1',
        laufendeNummer: 1,
        feuerwehr: 'Neusiedl am See',
        mitglieder: ['Franz', 'Anna Beispiel'],
        status: 'bereit',
        bereitSeit: '2026-09-02T10:00:00.000Z',
        createdAt: '',
        createdBy: '',
        updatedAt: '',
        updatedBy: '',
      },
    });
    fireEvent.click(screen.getByText('Franz'));
    const feld = screen.getAllByLabelText(/Truppmitglieder/)[0];
    fireEvent.change(feld, { target: { value: 'Franz Beispiel' } });
    fireEvent.keyDown(feld, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: /speichern/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].umbenennungen).toEqual({
      Franz: 'Franz Beispiel',
    });
  });
});


describe('TruppDialog: new team without input', () => {
  it('saves at once with the suggested name, nothing else is mandatory', async () => {
    const { onSave } = render({ defaultName: 'Trupp 2' });
    expect(screen.getByLabelText(/Truppname/)).toHaveValue('Trupp 2');
    expect(screen.getByLabelText(/Feuerwehr/)).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ truppName: 'Trupp 2', feuerwehr: '', mitglieder: [] });
    // Not asked at the staging area, so it must not be cleared either.
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('entsendetAn');
  });

  it('lets a preselected fire department be cleared', async () => {
    const { onSave } = render({ defaultFeuerwehr: 'Neusiedl am See' });
    const field = screen.getByLabelText(/Feuerwehr/);
    expect(field).toHaveValue('Neusiedl am See');
    fireEvent.change(field, { target: { value: '' } });
    expect(field).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].feuerwehr).toBe('');
  });

  it('goes on to the start without closing itself', async () => {
    const onSaveAndStart = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const { onSave } = render({ defaultName: 'Trupp 1', onSaveAndStart, onClose });
    fireEvent.click(screen.getByRole('button', { name: /starten/ }));
    await waitFor(() => expect(onSaveAndStart).toHaveBeenCalled());
    expect(onSaveAndStart.mock.calls[0][0].truppName).toBe('Trupp 1');
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
