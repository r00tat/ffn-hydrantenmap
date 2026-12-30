/**
 * The alarm tone, generated instead of a file: it needs no network and no
 * precaching. Browsers keep audio silent until the page has been touched, so
 * the context is unlocked with the first tap or key.
 */

let context: AudioContext | undefined;

/** Call from a user gesture. */
export function unlockAlarmTone(): void {
  try {
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume().catch(() => undefined);
  } catch {
    // No Web Audio: the banner and the vibration remain.
  }
}

export function closeAlarmTone(): void {
  void context?.close().catch(() => undefined);
  context = undefined;
}

/** @returns `false` if the device stays silent. */
export function playAlarmTone(critical: boolean): boolean {
  if (!context || context.state !== 'running') return false;
  // Two tones alternating; twice for a warning, five times when the team has
  // to turn back.
  const beats = critical ? 5 : 2;
  const start = context.currentTime + 0.02;
  for (let beat = 0; beat < beats; beat++) {
    [880, 1175].forEach((frequency, index) => {
      const at = start + beat * 0.5 + index * 0.22;
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = frequency;
      // Ramps instead of steps, a hard edge crackles.
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.35, at + 0.01);
      gain.gain.setValueAtTime(0.35, at + 0.18);
      gain.gain.linearRampToValueAtTime(0, at + 0.2);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.21);
    });
  }
  return true;
}
