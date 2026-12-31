import { describe, expect, it } from 'vitest';
import { isLinkUser, isMonitorUser, isTestUser } from './userKind';

describe('isLinkUser', () => {
  it('recognizes a firecall guest', () => {
    expect(isLinkUser({ firecall: 'fc1' })).toBe(true);
  });

  it('recognizes a monitor user without a current firecall', () => {
    const monitor = { displayName: 'Monitor Florianstation', monitorLinkId: 'l1' };
    expect(isMonitorUser(monitor)).toBe(true);
    expect(isLinkUser(monitor)).toBe(true);
  });

  it('recognizes a guest account whose user document is gone', () => {
    expect(isLinkUser({ email: 'firecall+fc1-abcd@example.org' })).toBe(true);
  });

  it('leaves regular users alone', () => {
    expect(isLinkUser({ displayName: 'Monitor Muster', email: 'm@example.org' })).toBe(false);
  });
});

describe('isTestUser', () => {
  it.each([
    [{ displayName: 'Test' }],
    [{ displayName: 'Max Test-User' }],
    [{ displayName: 'Testbenutzer 2' }],
    [{ email: 'test@example.org' }],
    [{ email: 'max+test1@example.org' }],
    [{ email: 'testuser3@example.org' }],
  ])('guesses from name and address: %o', (user) => {
    expect(isTestUser(user)).toBe(true);
  });

  it.each([
    [{ displayName: 'Anna Testarossa', email: 'anna@example.org' }],
    [{ displayName: 'Max Protest', email: 'contest@example.org' }],
    [{ displayName: 'Max Muster', email: 'max@test.example.org' }],
    [{}],
  ])('does not mistake similar words: %o', (user) => {
    expect(isTestUser(user)).toBe(false);
  });

  it('lets the mark of the admin win over the guess', () => {
    expect(isTestUser({ displayName: 'Test', testUser: false })).toBe(false);
    expect(isTestUser({ displayName: 'Max Muster', testUser: true })).toBe(true);
  });
});
