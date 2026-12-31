// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import { Diary } from '../firebase/firestore';

vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => async () => undefined,
}));
vi.mock('../FirecallItems/FirecallItemUpdateDialog', () => ({
  default: ({ item }: { item: Diary }) => (
    <div role="dialog">
      {item.nummer} {item.datum}
    </div>
  ),
}));

const { default: DiaryEntryList } = await import('./DiaryEntryList');

const entry = (over: Partial<Diary>): Diary => {
  const original: Diary = {
    id: 'd1',
    type: 'diary',
    art: 'M',
    name: 'Strahlenmessung',
    datum: '2020-01-02T20:37:00.000Z',
    ...over,
  };
  return { ...original, datum: '02.01.2020 21:37:00', editable: true, original };
};

describe('DiaryEntryList', () => {
  it('shows the type of every entry after the time', () => {
    renderWithIntl(
      <DiaryEntryList
        canEdit
        diaries={[entry({}), entry({ id: 'd2', art: 'B' }), entry({ id: 'd3', art: 'F' })]}
      />,
    );
    for (const label of ['Meldung', 'Befehl', 'Frage']) {
      const badge = screen.getByLabelText(label);
      expect(badge).toHaveTextContent(label[0]);
      expect(badge.previousElementSibling).toHaveTextContent('21:37');
    }
    expect(screen.getByText('02.01.2020')).toBeInTheDocument();
  });

  it('offers the done mark on every entry without opening it', () => {
    renderWithIntl(
      <DiaryEntryList canEdit diaries={[entry({}), entry({ id: 'd2', art: 'B' })]} />,
    );
    const marks = screen.getAllByRole('button', { name: /erledigt markieren/ });
    expect(marks).toHaveLength(2);
    fireEvent.click(marks[0]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the stored entry in the edit dialog with a click or the keyboard', () => {
    renderWithIntl(<DiaryEntryList canEdit diaries={[{ ...entry({}), nummer: 7 }]} />);
    fireEvent.click(screen.getByText('Strahlenmessung'));
    expect(screen.getByRole('dialog')).toHaveTextContent('7 2020-01-02T20:37:00.000Z');
    fireEvent.keyDown(screen.getByRole('button', { name: /21:37.*Strahlenmessung/ }), {
      key: 'Enter',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the whole text instead without write access', () => {
    renderWithIntl(
      <DiaryEntryList
        canEdit={false}
        diaries={[
          entry({
            name: 'Trupp 4 am Ziel',
            von: 'Trupp 4',
            an: 'RLFA',
            beschreibung: 'Keller\nDruck: 240 bar',
          }),
        ]}
      />,
    );
    expect(screen.getByText('→ RLFA')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Keller · Druck: 240 bar'));
    expect(screen.getByText('Trupp 4 → RLFA')).toBeInTheDocument();
    expect(screen.getByText(/^Keller\s+Druck: 240 bar$/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows that an entry is done without write access', () => {
    renderWithIntl(
      <DiaryEntryList
        canEdit={false}
        diaries={[{ ...entry({ art: 'B' }), erledigt: '02.01.2020 22:05:00' }]}
      />,
    );
    expect(screen.getByLabelText(/erledigt/)).toHaveTextContent('22:05');
    expect(screen.queryByRole('button', { name: /öffnen/ })).toBeNull();
  });
});
