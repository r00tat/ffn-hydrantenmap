// @vitest-environment node
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/** The CSP value next.config.js sends for the monitor page. */
async function monitorCsp(): Promise<string | undefined> {
  const configPath = path.resolve(process.cwd(), 'next.config.js');
  delete require.cache[configPath];
  const config = await require(configPath)();
  const rules: HeaderRule[] = await config.headers();
  return rules
    .find((rule) => rule.source === '/monitor/:path*')
    ?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;
}

describe('frame-ancestors of the monitor page', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('allows the old and the new BlaulichtSMS dashboard', async () => {
    vi.stubEnv('MONITOR_FRAME_ANCESTORS', '');
    const sources = (await monitorCsp())?.split(' ') ?? [];
    expect(sources[0]).toBe('frame-ancestors');
    expect(sources).toContain("'self'");
    expect(sources).toContain('https://dashboard.blaulichtsms.net');
    // v4.dashboard.prod.blaulichtsms.net and later versions
    expect(sources).toContain('https://*.dashboard.prod.blaulichtsms.net');
    expect(sources).toContain('https://dashboard.prod.blaulichtsms.net');
  });

  it('ignores anything but https origins in the override', async () => {
    vi.stubEnv('MONITOR_FRAME_ANCESTORS', 'https://example.org * http://example.com');
    expect(await monitorCsp()).toBe("frame-ancestors 'self' https://example.org");
  });
});
