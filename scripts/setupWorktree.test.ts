import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs script without type declarations
import { LOCAL_FILES, worktreeFolderName } from './setupWorktree.mjs';

describe('setupWorktree', () => {
  it('ersetzt Schrägstriche im Branch durch Bindestriche', () => {
    expect(worktreeFolderName('fix/123-kurz')).toBe('fix-123-kurz');
    expect(worktreeFolderName('feat/a/b')).toBe('feat-a-b');
    expect(worktreeFolderName('main')).toBe('main');
  });

  it('kopiert .env.local und die Zertifikate für dev:https', () => {
    expect(LOCAL_FILES).toContain('.env.local');
    expect(LOCAL_FILES).toContain('certificates');
  });

  it('copies the Firebase configuration of the iOS app', () => {
    expect(LOCAL_FILES).toContain('capacitor/ios/App/App/GoogleService-Info.plist');
  });
});
