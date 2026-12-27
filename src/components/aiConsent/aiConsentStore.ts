/**
 * Consent to send data to Google Gemini, per user and device. A new version
 * asks everyone again: raise it when more data or another recipient is added.
 */
export const AI_CONSENT_VERSION = 1;

const keyOf = (uid: string) => `aiConsent.${uid}`;
const listeners = new Set<() => void>();

export function hasAiConsent(uid: string | undefined): boolean {
  if (!uid) return false;
  try {
    const stored = JSON.parse(localStorage.getItem(keyOf(uid)) ?? 'null');
    return stored?.version === AI_CONSENT_VERSION;
  } catch {
    return false;
  }
}

export function setAiConsent(uid: string, granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(
        keyOf(uid),
        JSON.stringify({
          version: AI_CONSENT_VERSION,
          grantedAt: new Date().toISOString(),
        }),
      );
    } else {
      localStorage.removeItem(keyOf(uid));
    }
  } catch (error) {
    // Storage blocked: the user is asked again next time.
    console.warn('[AI] storing the consent failed', error);
  }
  listeners.forEach((listener) => listener());
}

export function subscribeAiConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
