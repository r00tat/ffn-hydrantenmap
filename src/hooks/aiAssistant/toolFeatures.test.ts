import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { isFeatureId } from '../../common/features';
import { TOOL_FEATURES } from './toolFeatures';

it('names existing tools and modules', () => {
  const code = globSync('src/hooks/aiAssistant/**/*.ts')
    .filter((f) => !f.includes('toolFeatures') && !f.includes('.test.'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');
  for (const [tool, feature] of Object.entries(TOOL_FEATURES)) {
    expect(code, tool).toContain(tool);
    expect(isFeatureId(feature)).toBe(true);
  }
});
