import { describe, expect, it } from 'vitest';
import { availableDocsSlugs, loadDocsContent } from './loadDocsContent';
import { selectPlatformContent } from './platformContent';

describe('selectPlatformContent', () => {
  const text =
    'On the page<!-- not-ios --> and on the watch<!-- /not-ios --><!-- ios --> and in the widget<!-- /ios -->.';

  it('shows the part for the platform', () => {
    expect(selectPlatformContent(text, true)).toBe('On the page and in the widget.');
    expect(selectPlatformContent(text, false)).toBe('On the page and on the watch.');
  });

  const guides = availableDocsSlugs().flatMap((slug) => [
    [slug, 'de'],
    [slug, 'en'],
  ]);

  it.each(guides)('keeps other platforms out of the iOS app: %s (%s)', async (slug, locale) => {
    const ios = selectPlatformContent(await loadDocsContent(slug, locale), true);
    expect(ios).not.toMatch(/Android|Wear OS|Google Play|Play Store/i);
  });

  it.each(guides)('leaves no markers: %s (%s)', async (slug, locale) => {
    const markdown = await loadDocsContent(slug, locale);
    for (const iosApp of [true, false]) {
      expect(selectPlatformContent(markdown, iosApp)).not.toMatch(/<!-- \/?(not-)?ios -->/);
    }
  });
});
