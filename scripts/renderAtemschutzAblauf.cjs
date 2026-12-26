// Renders docs/design/atemschutz-ablauf.html for the help page, one picture per
// language. CHROMIUM_PATH points to a browser other than the one of Playwright.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 880, height: 600 }, deviceScaleFactor: 2 });
  for (const lang of ['de', 'en']) {
    await page.goto(`${pathToFileURL(path.join(root, 'docs/design/atemschutz-ablauf.html'))}?lang=${lang}`);
    await page.screenshot({
      path: path.join(root, `public/docs-assets/diagrams/atemschutz-ablauf-${lang}.png`),
      fullPage: true,
    });
  }
  await browser.close();
})();
