import { describe, expect, it } from 'vitest';
import type { AscRequest } from './distribute';
import { submitForReview } from './submitForReview';

const OPTIONS = {
  bundleId: 'at.example.app',
  version: '3.5.0',
  buildNumber: '100.5.1',
  whatsNew: 'Neue Karte',
};

const RELEASED = { version: '3.4.0', state: 'READY_FOR_DISTRIBUTION' };

function fakeApi({
  versions = [RELEASED],
  submissions = [],
  processing = 'VALID',
  locales = ['de-DE', 'en-US'],
}: {
  versions?: { version: string; state: string }[];
  submissions?: string[];
  processing?: string;
  locales?: string[];
} = {}) {
  const writes: { method: string; path: string; body?: unknown }[] = [];
  const request: AscRequest = async (method, path, body) => {
    if (method !== 'GET') {
      writes.push({ method, path, body });
      return { data: { id: `new-${path}` } };
    }
    const resource = path.split('?')[0];
    if (resource === 'apps') return { data: [{ id: 'app1' }] };
    if (resource === 'apps/app1/appStoreVersions') {
      return {
        data: versions.map(({ version, state }) => ({
          id: `v-${version}`,
          attributes: { versionString: version, appVersionState: state },
        })),
      };
    }
    if (resource === 'reviewSubmissions') {
      return {
        data: submissions.map((state) => ({ id: `s-${state}`, attributes: { state } })),
      };
    }
    if (resource === 'builds') {
      return { data: [{ id: 'build1', attributes: { processingState: processing } }] };
    }
    if (resource.endsWith('/appStoreVersionLocalizations')) {
      return { data: locales.map((locale) => ({ id: `loc-${locale}`, attributes: { locale } })) };
    }
    throw new Error(`Unexpected request ${method} ${path}`);
  };
  return { request, writes, paths: () => writes.map((w) => `${w.method} ${w.path}`) };
}

describe('submitForReview', () => {
  it('creates the version, sets the texts and submits it', async () => {
    const api = fakeApi();
    await expect(submitForReview(OPTIONS, api.request)).resolves.toBe('submitted');
    expect(api.paths()).toEqual([
      'POST appStoreVersions',
      'PATCH appStoreVersionLocalizations/loc-de-DE',
      'PATCH appStoreVersionLocalizations/loc-en-US',
      'POST reviewSubmissions',
      'POST reviewSubmissionItems',
      'PATCH reviewSubmissions/new-reviewSubmissions',
    ]);
    expect(api.writes[0].body).toEqual({
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'IOS', versionString: '3.5.0', releaseType: 'AFTER_APPROVAL' },
        relationships: {
          app: { data: { type: 'apps', id: 'app1' } },
          build: { data: { type: 'builds', id: 'build1' } },
        },
      },
    });
    expect(api.writes[1].body).toMatchObject({ data: { attributes: { whatsNew: 'Neue Karte' } } });
    expect(api.writes[4].body).toMatchObject({
      data: {
        relationships: {
          appStoreVersion: { data: { type: 'appStoreVersions', id: 'new-appStoreVersions' } },
        },
      },
    });
    expect(api.writes[5].body).toMatchObject({ data: { attributes: { submitted: true } } });
  });

  it('takes over a prepared version', async () => {
    const api = fakeApi({
      versions: [{ version: '3.4.9', state: 'PREPARE_FOR_SUBMISSION' }, RELEASED],
    });
    await expect(submitForReview(OPTIONS, api.request)).resolves.toBe('submitted');
    expect(api.paths()[0]).toBe('PATCH appStoreVersions/v-3.4.9');
    expect(api.paths()).not.toContain('POST appStoreVersions');
  });

  it('continues a run that stopped before submitting', async () => {
    const api = fakeApi({
      versions: [{ version: '3.5.0', state: 'READY_FOR_REVIEW' }, RELEASED],
      submissions: ['READY_FOR_REVIEW'],
    });
    await expect(submitForReview(OPTIONS, api.request)).resolves.toBe('submitted');
    expect(api.paths()).not.toContain('POST reviewSubmissionItems');
    expect(api.paths().at(-1)).toBe('PATCH reviewSubmissions/s-READY_FOR_REVIEW');
  });

  it.each([
    ['first-release', { versions: [] }],
    ['first-release', { versions: [{ version: '3.5.0', state: 'PREPARE_FOR_SUBMISSION' }] }],
    ['already-submitted', { versions: [{ version: '3.5.0', state: 'IN_REVIEW' }, RELEASED] }],
    ['already-submitted', { versions: [{ version: '3.5.0', state: 'READY_FOR_DISTRIBUTION' }] }],
    ['review-busy', { versions: [{ version: '3.4.9', state: 'WAITING_FOR_REVIEW' }, RELEASED] }],
    ['review-busy', { submissions: ['IN_REVIEW'] }],
    ['rejected', { versions: [{ version: '3.4.9', state: 'REJECTED' }, RELEASED] }],
    ['rejected', { submissions: ['UNRESOLVED_ISSUES'] }],
  ])('reports %s without writing anything', async (result, state) => {
    const api = fakeApi(state);
    await expect(submitForReview(OPTIONS, api.request)).resolves.toBe(result);
    expect(api.writes).toEqual([]);
  });

  it('fails without a processed build', async () => {
    const api = fakeApi({ processing: 'PROCESSING' });
    await expect(submitForReview(OPTIONS, api.request)).rejects.toThrow(/PROCESSING/);
    expect(api.writes).toEqual([]);
  });

  it('does not submit a version without texts', async () => {
    const api = fakeApi({ locales: [] });
    await expect(submitForReview(OPTIONS, api.request)).rejects.toThrow(/no texts/);
    expect(api.paths()).not.toContain('POST reviewSubmissions');
  });
});
