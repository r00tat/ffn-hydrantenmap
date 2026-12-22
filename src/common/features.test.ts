import { describe, expect, it } from 'vitest';
import {
  FEATURE_IDS,
  isFeatureEnabled,
  isFeatureEnabledInAny,
  isToolEnabled,
  lowestGroups,
  sanitizeDisabledFeatures,
} from './features';

describe('isFeatureEnabled', () => {
  it('enables everything without configuration', () => {
    for (const id of FEATURE_IDS) {
      expect(isFeatureEnabled({ id: 'a' }, id)).toBe(true);
      expect(isFeatureEnabled({ id: 'a', disabledFeatures: [] }, id)).toBe(true);
    }
  });

  it('treats an unknown group as enabled', () => {
    expect(isFeatureEnabled(undefined, 'chat')).toBe(true);
  });

  it('disables only the listed module', () => {
    const group = { id: 'a', disabledFeatures: ['chat'] };
    expect(isFeatureEnabled(group, 'chat')).toBe(false);
    expect(isFeatureEnabled(group, 'sybos')).toBe(true);
  });

  it('needs only one module of a list', () => {
    const both = ['fahrtenbuch', 'atemschutz'] as const;
    expect(isFeatureEnabled({ id: 'a', disabledFeatures: ['fahrtenbuch'] }, both)).toBe(true);
    expect(isFeatureEnabled({ id: 'a', disabledFeatures: [...both] }, both)).toBe(false);
  });
});

describe('sanitizeDisabledFeatures', () => {
  it('drops unknown values, duplicates and prototype keys', () => {
    expect(sanitizeDisabledFeatures(['ki', 'x', 'chat', 'chat', 'toString', 1])).toEqual([
      'chat',
      'ki',
    ]);
    expect(sanitizeDisabledFeatures('chat')).toEqual([]);
  });
});

describe('several groups', () => {
  const off = { id: 'a', disabledFeatures: ['geraete', 'ki'] };

  it('keeps a group module when one group has it', () => {
    expect(isFeatureEnabledInAny([off, { id: 'b' }], 'geraete')).toBe(true);
    expect(isFeatureEnabledInAny([off], 'geraete')).toBe(false);
  });

  it('ignores pseudo groups and allows users without a group', () => {
    expect(isFeatureEnabledInAny([off, { id: 'allUsers' }], 'geraete')).toBe(false);
    expect(isFeatureEnabledInAny([], 'geraete')).toBe(true);
  });

  it('does not keep a tool visible through a parent group', () => {
    const child = { ...off, parentId: 'district' };
    expect(isToolEnabled([child, { id: 'district' }], 'ki')).toBe(false);
    expect(isToolEnabled([child, { id: 'district' }, { id: 'b' }], 'ki')).toBe(true);
  });

  it('survives a cycle in the hierarchy', () => {
    const groups = [
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ];
    expect(lowestGroups(groups)).toHaveLength(2);
  });
});
