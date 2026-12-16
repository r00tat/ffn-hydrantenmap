// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test-utils/intlRender';

const { saveHiddenRecipients, showSnackbar, state } = vi.hoisted(() => ({
  saveHiddenRecipients: vi.fn(async (_input: unknown) => ({ success: true })),
  showSnackbar: vi.fn(),
  state: { rules: undefined as unknown },
}));

vi.mock('../../../app/groups/einteilungRulesActions', () => ({ saveHiddenRecipients }));
vi.mock('../../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: state.rules, loaded: true }),
}));
vi.mock('../../../hooks/useBlaulichtSmsQualifications', () => ({
  default: () => ({
    catalog: [],
    alarms: [],
    recipients: [
      { recipientId: 'r1', name: 'Mustermann Max', shortForms: [] },
      { recipientId: 'r2', name: 'Tablet TLFA', shortForms: [] },
    ],
  }),
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));

import HiddenRecipientsTab from './HiddenRecipientsTab';

beforeEach(() => {
  vi.clearAllMocks();
  state.rules = { stages: [], vehicles: [], hiddenRecipients: ['Tablet KDTFA'] };
});

describe('HiddenRecipientsTab', () => {
  it('zeigt die gespeicherten Namen und speichert einen ergänzten', async () => {
    renderWithIntl(<HiddenRecipientsTab groupId="ffnd" />);
    expect(screen.getByText('Tablet KDTFA')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Speichern' });
    expect(save).toBeDisabled();

    const input = screen.getByLabelText('Ausgeblendete Empfänger');
    fireEvent.change(input, { target: { value: 'Tablet' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Tablet TLFA' }));
    fireEvent.click(save);

    await waitFor(() =>
      expect(saveHiddenRecipients).toHaveBeenCalledWith({
        groupId: 'ffnd',
        names: ['Tablet KDTFA', 'Tablet TLFA'],
      }),
    );
    expect(showSnackbar).toHaveBeenCalledWith('Ausgeblendete Empfänger gespeichert', 'success');
  });

  it('übernimmt auch einen eingetippten Namen', async () => {
    renderWithIntl(<HiddenRecipientsTab groupId="ffnd" />);
    const input = screen.getByLabelText('Ausgeblendete Empfänger');
    fireEvent.change(input, { target: { value: 'Tablet MTFA' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(saveHiddenRecipients).toHaveBeenCalledWith({
        groupId: 'ffnd',
        names: ['Tablet KDTFA', 'Tablet MTFA'],
      }),
    );
  });
});
