/**
 * Hands an uploaded iOS build to the external TestFlight group: waits until
 * Apple has processed it, sets the "What to Test" text, adds the build to the
 * group and submits it for beta review. See docs/ios-app.md.
 */

export interface AscResource {
  id: string;
  attributes?: Record<string, unknown>;
}

/** One request to the App Store Connect API; throws on an error status. */
export type AscRequest = (
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown
) => Promise<{ data?: unknown }>;

export interface DistributeOptions {
  bundleId: string;
  version: string;
  buildNumber: string;
  groupName: string;
  /** Text for the testers; empty leaves the field untouched. */
  whatsNew: string;
  pollSeconds: number;
  timeoutSeconds: number;
}

export interface DistributeDeps {
  request: AscRequest;
  sleep: (seconds: number) => Promise<void>;
}

export type DistributeResult =
  | 'submitted'
  /** The build already is in review or approved. */
  | 'already-submitted'
  /** Apple reviews only one build per version at a time. */
  | 'review-busy';

const LOCALE = 'de-DE';

/** States in which nothing is left to submit. */
const SUBMITTED_STATES = new Set([
  'WAITING_FOR_BETA_REVIEW',
  'IN_BETA_REVIEW',
  'BETA_APPROVED',
  'READY_FOR_BETA_TESTING',
  'IN_BETA_TESTING',
]);

export async function distributeBuild(
  options: DistributeOptions,
  { request, sleep }: DistributeDeps
): Promise<DistributeResult> {
  const list = async (path: string) =>
    ((await request('GET', path)).data ?? []) as AscResource[];

  const [app] = await list(
    `apps?${new URLSearchParams({ 'filter[bundleId]': options.bundleId })}`
  );
  if (!app) throw new Error(`App ${options.bundleId} not found`);

  // Checked first, so that a wrong name does not surface after a long wait.
  const groups = await list(`apps/${app.id}/betaGroups?limit=200`);
  const group = groups.find((g) => g.attributes?.name === options.groupName);
  if (!group) throw new Error(`TestFlight group ${options.groupName} not found`);

  const build = await waitForBuild(app.id);
  const buildRef = { data: { type: 'builds', id: build.id } };

  if (options.whatsNew.trim() !== '') await setWhatsNew();

  await request('POST', `betaGroups/${group.id}/relationships/builds`, {
    data: [buildRef.data],
  });

  const detail = (await request('GET', `builds/${build.id}/buildBetaDetail`))
    .data as AscResource;
  const state = String(detail.attributes?.externalBuildState);
  if (SUBMITTED_STATES.has(state)) return 'already-submitted';
  if (state !== 'READY_FOR_BETA_SUBMISSION') {
    throw new Error(`Build cannot be submitted for beta review: ${state}`);
  }

  const inReview = await list(
    `builds?${new URLSearchParams({
      'filter[app]': app.id,
      'filter[preReleaseVersion.version]': options.version,
      'filter[betaAppReviewSubmission.betaReviewState]':
        'WAITING_FOR_REVIEW,IN_REVIEW',
    })}`
  );
  if (inReview.length > 0) return 'review-busy';

  await request('POST', 'betaAppReviewSubmissions', {
    data: {
      type: 'betaAppReviewSubmissions',
      relationships: { build: buildRef },
    },
  });
  return 'submitted';

  async function waitForBuild(appId: string): Promise<AscResource> {
    const query = new URLSearchParams({
      'filter[app]': appId,
      'filter[version]': options.buildNumber,
      'filter[preReleaseVersion.version]': options.version,
    });
    for (let waited = 0; ; waited += options.pollSeconds) {
      const [found] = await list(`builds?${query}`);
      const processing = found?.attributes?.processingState;
      if (processing === 'VALID') return found;
      if (processing === 'INVALID' || processing === 'FAILED') {
        throw new Error(`Apple rejected the build: ${processing}`);
      }
      if (waited >= options.timeoutSeconds) {
        throw new Error(
          `Build not processed after ${options.timeoutSeconds} seconds`
        );
      }
      await sleep(options.pollSeconds);
    }
  }

  async function setWhatsNew(): Promise<void> {
    const localizations = await list(
      `builds/${build.id}/betaBuildLocalizations`
    );
    const existing = localizations.find((l) => l.attributes?.locale === LOCALE);
    if (existing) {
      await request('PATCH', `betaBuildLocalizations/${existing.id}`, {
        data: {
          type: 'betaBuildLocalizations',
          id: existing.id,
          attributes: { whatsNew: options.whatsNew },
        },
      });
      return;
    }
    await request('POST', 'betaBuildLocalizations', {
      data: {
        type: 'betaBuildLocalizations',
        attributes: { locale: LOCALE, whatsNew: options.whatsNew },
        relationships: { build: buildRef },
      },
    });
  }
}
