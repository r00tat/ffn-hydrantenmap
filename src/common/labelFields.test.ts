import { describe, expect, it } from 'vitest';
import type { DataSchemaField } from '../components/firebase/firestore';
import { LABEL_NAME_KEY, resolveLabelFields } from './labelFields';

const schema: DataSchemaField[] = [
  { key: 'co', label: 'CO', unit: 'ppm', type: 'number' },
];

describe('resolveLabelFields', () => {
  it('shows the name without a selection', () => {
    expect(resolveLabelFields(undefined, schema)).toEqual([LABEL_NAME_KEY]);
    expect(resolveLabelFields([], schema)).toEqual([LABEL_NAME_KEY]);
  });

  it('ignores fields that no longer exist', () => {
    expect(resolveLabelFields(['co', 'gone'], schema)).toEqual(['co']);
    expect(resolveLabelFields(['gone'], schema)).toEqual([LABEL_NAME_KEY]);
  });
});
