// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import AiAssistantButton from './AiAssistantButton';

const mocks = vi.hoisted(() => ({
  ensureConsent: vi.fn<() => Promise<boolean>>(),
  startConversation: vi.fn(async () => undefined),
  startRecording: vi.fn(async () => undefined),
}));

vi.mock('../aiConsent/AiConsentProvider', () => ({
  useAiConsent: () => ({ ensureConsent: mocks.ensureConsent }),
}));
vi.mock('../../hooks/useFeature', () => ({ useFirecallFeature: () => true }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'call1' }));
vi.mock('../../hooks/useAudioRecorder', () => ({
  default: () => ({ state: 'idle', startRecording: mocks.startRecording }),
}));
vi.mock('../../hooks/useAiAssistant', () => ({
  default: () => ({ processingStatus: 'idle' }),
}));
vi.mock('../../hooks/aiAssistant/useAiLiveAssistant', () => ({
  default: () => ({ isSupported: true, startConversation: mocks.startConversation }),
}));
vi.mock('../../hooks/useHoseLineDraft', () => ({ useHoseLineDraft: () => ({}) }));
vi.mock('../site/OnlineOnly', () => ({ useOnlineOnly: () => ({ offline: false, hint: '' }) }));
vi.mock('../../hooks/useDebugging', () => ({ useDebugLogging: () => ({ warn: vi.fn() }) }));
vi.mock('../../app/actions/aiLiveToken', () => ({ reportLiveFailure: vi.fn() }));
vi.mock('../../common/speech', () => ({ speakMessage: vi.fn() }));
vi.mock('./AiActionToast', () => ({ default: () => null }));
vi.mock('./AiMemoryNotes', () => ({ default: () => null }));

const tap = () =>
  act(async () => {
    fireEvent.click(screen.getAllByRole('button')[0]);
  });

describe('AiAssistantButton', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not listen without consent', async () => {
    mocks.ensureConsent.mockResolvedValue(false);
    render(<AiAssistantButton firecallItems={[]} />);
    await tap();
    expect(mocks.ensureConsent).toHaveBeenCalled();
    expect(mocks.startConversation).not.toHaveBeenCalled();
    expect(mocks.startRecording).not.toHaveBeenCalled();
  });

  it('starts the conversation with consent', async () => {
    mocks.ensureConsent.mockResolvedValue(true);
    render(<AiAssistantButton firecallItems={[]} />);
    await tap();
    expect(mocks.startConversation).toHaveBeenCalled();
  });
});
