import { describe, expect, it, vi } from 'vitest';
import { distributeBuild, type AscRequest } from './distribute';

const OPTIONS = {
  bundleId: 'at.example.app',
  version: '3.4.1',
  buildNumber: '100.5.1',
  groupName: 'Extern',
  whatsNew: 'Neue Karte',
  pollSeconds: 30,
  timeoutSeconds: 90,
};

interface FakeState {
  groups?: string[];
  /** One entry per poll, the last one repeats. */
  processing?: (string | undefined)[];
  externalState?: string;
  localizations?: { id: string; attributes: { locale: string } }[];
  inReview?: string[];
}

function fakeApi(state: FakeState = {}) {
  const processing = [...(state.processing ?? ['VALID'])];
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const request: AscRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method !== 'GET') return { data: {} };
    if (path.startsWith('apps?')) return { data: [{ id: 'app1' }] };
    if (path.startsWith('apps/app1/betaGroups')) {
      return {
        data: (state.groups ?? ['Intern', 'Extern']).map((name) => ({
          id: `group-${name}`,
          attributes: { name },
        })),
      };
    }
    if (path.includes('betaReviewState')) {
      return {
        data: (state.inReview ?? []).map((version) => ({
          id: `build-${version}`,
          attributes: { version },
        })),
      };
    }
    if (path.startsWith('builds?')) {
      const current = processing.length > 1 ? processing.shift() : processing[0];
      return {
        data: current
          ? [{ id: 'build1', attributes: { processingState: current } }]
          : [],
      };
    }
    if (path.endsWith('/betaBuildLocalizations')) {
      return { data: state.localizations ?? [] };
    }
    if (path.endsWith('/buildBetaDetail')) {
      return {
        data: {
          id: 'build1',
          attributes: {
            externalBuildState:
              state.externalState ?? 'READY_FOR_BETA_SUBMISSION',
          },
        },
      };
    }
    throw new Error(`Unexpected request ${method} ${path}`);
  };
  const sleep = vi.fn(async () => {});
  const writes = () => calls.filter((c) => c.method !== 'GET');
  return { request, sleep, calls, writes };
}

const SUBMISSION = {
  method: 'POST',
  path: 'betaAppReviewSubmissions',
  body: {
    data: {
      type: 'betaAppReviewSubmissions',
      relationships: { build: { data: { type: 'builds', id: 'build1' } } },
    },
  },
};

describe('distributeBuild', () => {
  it('adds the build to the group and submits it for beta review', async () => {
    const api = fakeApi();
    await expect(distributeBuild(OPTIONS, api)).resolves.toBe('submitted');
    expect(api.writes()).toEqual([
      {
        method: 'POST',
        path: 'betaBuildLocalizations',
        body: {
          data: {
            type: 'betaBuildLocalizations',
            attributes: { locale: 'de-DE', whatsNew: 'Neue Karte' },
            relationships: { build: { data: { type: 'builds', id: 'build1' } } },
          },
        },
      },
      {
        method: 'POST',
        path: 'betaGroups/group-Extern/relationships/builds',
        body: { data: [{ type: 'builds', id: 'build1' }] },
      },
      SUBMISSION,
    ]);
  });

  it('looks for exactly the uploaded version and build number', async () => {
    const api = fakeApi();
    await distributeBuild(OPTIONS, api);
    const path = api.calls.find((c) => c.path.startsWith('builds?'))!.path;
    const query = new URLSearchParams(path.split('?')[1]);
    expect(query.get('filter[app]')).toBe('app1');
    expect(query.get('filter[version]')).toBe('100.5.1');
    expect(query.get('filter[preReleaseVersion.version]')).toBe('3.4.1');
  });

  it('waits until Apple has processed the build', async () => {
    const api = fakeApi({ processing: [undefined, 'PROCESSING', 'VALID'] });
    await expect(distributeBuild(OPTIONS, api)).resolves.toBe('submitted');
    expect(api.sleep).toHaveBeenCalledTimes(2);
  });

  it('gives up when the processing takes too long', async () => {
    const api = fakeApi({ processing: ['PROCESSING'] });
    await expect(distributeBuild(OPTIONS, api)).rejects.toThrow(/90 seconds/);
    expect(api.writes()).toEqual([]);
  });

  it('fails when Apple rejects the build', async () => {
    const api = fakeApi({ processing: ['INVALID'] });
    await expect(distributeBuild(OPTIONS, api)).rejects.toThrow(/INVALID/);
  });

  it('fails when the group does not exist', async () => {
    const api = fakeApi({ groups: ['Intern'] });
    await expect(distributeBuild(OPTIONS, api)).rejects.toThrow(/Extern/);
  });

  it('updates an existing text instead of creating a second one', async () => {
    const api = fakeApi({
      localizations: [{ id: 'loc1', attributes: { locale: 'de-DE' } }],
    });
    await distributeBuild(OPTIONS, api);
    expect(api.writes()[0]).toMatchObject({
      method: 'PATCH',
      path: 'betaBuildLocalizations/loc1',
    });
  });

  it('leaves the text alone when there is none', async () => {
    const api = fakeApi();
    await distributeBuild({ ...OPTIONS, whatsNew: '' }, api);
    expect(api.writes().map((c) => c.path)).not.toContain(
      'betaBuildLocalizations'
    );
  });

  it('does not submit a build twice', async () => {
    const api = fakeApi({ externalState: 'WAITING_FOR_BETA_REVIEW' });
    await expect(distributeBuild(OPTIONS, api)).resolves.toBe(
      'already-submitted'
    );
    expect(api.writes()).not.toContainEqual(SUBMISSION);
  });

  it('does not submit while another build of the version is in review', async () => {
    const api = fakeApi({ inReview: ['99.4.1'] });
    await expect(distributeBuild(OPTIONS, api)).resolves.toBe('review-busy');
    expect(api.writes()).not.toContainEqual(SUBMISSION);
  });

  it('fails when the export compliance is missing', async () => {
    const api = fakeApi({ externalState: 'MISSING_EXPORT_COMPLIANCE' });
    await expect(distributeBuild(OPTIONS, api)).rejects.toThrow(
      /MISSING_EXPORT_COMPLIANCE/
    );
  });
});
