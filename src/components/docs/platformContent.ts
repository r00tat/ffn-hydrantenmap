/**
 * Parts of the guides that apply to one kind of app only. Apple rejects apps
 * that mention other mobile platforms (guideline 2.3.10), and features such as
 * the watch app do not exist on iOS anyway:
 *
 *   <!-- not-ios -->…<!-- /not-ios -->   hidden in the iOS app
 *   <!-- ios -->…<!-- /ios -->           shown only in the iOS app
 */
const BLOCK = /<!-- (not-ios|ios) -->([\s\S]*?)<!-- \/\1 -->/g;

export function selectPlatformContent(markdown: string, iosApp: boolean): string {
  return markdown
    .replace(BLOCK, (_, platform: string, content: string) =>
      (platform === 'ios') === iosApp ? content : '',
    )
    .replace(/\n{3,}/g, '\n\n');
}
