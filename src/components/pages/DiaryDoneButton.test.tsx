// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import { Diary } from '../firebase/firestore';

const update = vi.fn();
vi.mock('../../hooks/useFirecallItemUpdate', () => ({ default: () => update }));

const { default: DiaryDoneButton } = await import('./DiaryDoneButton');

const stored: Diary = {
  id: 'd1',
  type: 'diary',
  art: 'B',
  name: 'Wasser marsch',
  datum: '2026-12-30T10:00:00.000Z',
};
const shown = (original: Diary, over: Partial<Diary> = {}): Diary => ({
  ...original,
  datum: '30.12.2026 11:00:00',
  editable: true,
  original,
  ...over,
});

describe('DiaryDoneButton', () => {
  beforeEach(() => {
    update.mockReset();
    update.mockResolvedValue(undefined);
  });

  it('writes the time to the stored entry, not to the formatted one', async () => {
    renderWithIntl(<DiaryDoneButton diary={shown(stored)} />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Wasser marsch als erledigt markieren' }),
    );
    const [item] = update.mock.calls[0];
    expect(item).toMatchObject({ ...stored, erledigt: expect.stringMatching(/^\d{4}-.*Z$/) });
    expect(item).not.toHaveProperty('original');
  });

  it('takes the mark back', async () => {
    const done = { ...stored, erledigt: '2026-12-30T10:05:00.000Z' };
    renderWithIntl(<DiaryDoneButton diary={shown(done, { erledigt: '30.12.2026 11:05:00' })} />);
    const button = screen.getByRole('button', { name: 'Wasser marsch wieder öffnen' });
    expect(button).toHaveTextContent('11:05');
    await userEvent.click(button);
    expect(update.mock.calls[0][0].erledigt).toBe('');
  });

  it('is missing on entries derived from a vehicle', () => {
    const { container } = renderWithIntl(
      <DiaryDoneButton diary={shown(stored, { editable: false })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
