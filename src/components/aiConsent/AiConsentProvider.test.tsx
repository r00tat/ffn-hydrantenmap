// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import AiConsentProvider, { useAiConsent } from './AiConsentProvider';
import AiConsentSetting from './AiConsentSetting';
import { hasAiConsent, setAiConsent } from './aiConsentStore';

let uid: string | undefined = 'user1';
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ uid }),
}));

let ensureConsent: () => Promise<boolean>;
function Probe() {
  const consent = useAiConsent();
  useEffect(() => {
    ensureConsent = consent.ensureConsent;
  }, [consent]);
  return null;
}

const renderProvider = () =>
  render(
    <AiConsentProvider>
      <Probe />
      <AiConsentSetting />
    </AiConsentProvider>,
  );

async function ask(): Promise<Promise<boolean>[]> {
  let first!: Promise<boolean>;
  await act(async () => {
    first = ensureConsent();
  });
  // Wrapped, because an async function would wait for the answer itself.
  return [first];
}

describe('AiConsentProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    uid = 'user1';
  });

  it('asks once and remembers the consent of this user', async () => {
    renderProvider();
    const [answer] = await ask();
    fireEvent.click(screen.getByRole('button', { name: 'Zustimmen' }));
    await expect(answer).resolves.toBe(true);
    await expect(ensureConsent()).resolves.toBe(true);
    expect(hasAiConsent('user1')).toBe(true);
    expect(hasAiConsent('user2')).toBe(false);
  });

  it('stores nothing after a refusal and asks again', async () => {
    renderProvider();
    const [answer] = await ask();
    fireEvent.click(screen.getByRole('button', { name: 'Nicht zustimmen' }));
    await expect(answer).resolves.toBe(false);
    expect(hasAiConsent('user1')).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await ask();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('can be revoked in the profile', async () => {
    setAiConsent('user1', true);
    renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'Zustimmung widerrufen' }));
    expect(hasAiConsent('user1')).toBe(false);
    expect(screen.getByRole('button', { name: 'Ansehen und zustimmen' })).toBeInTheDocument();
  });

  it('never allows anything without a user or a provider', async () => {
    uid = undefined;
    renderProvider();
    await expect(ensureConsent()).resolves.toBe(false);
    render(<Probe />);
    await expect(ensureConsent()).resolves.toBe(false);
  });

  it('asks again when the version of the consent changes', () => {
    localStorage.setItem('aiConsent.user1', JSON.stringify({ version: 0 }));
    expect(hasAiConsent('user1')).toBe(false);
    localStorage.setItem('aiConsent.user1', 'broken');
    expect(hasAiConsent('user1')).toBe(false);
  });
});
