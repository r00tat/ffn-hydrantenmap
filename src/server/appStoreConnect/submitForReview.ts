/**
 * Submits an uploaded iOS build to the App Store review. Apple publishes it by
 * itself after the approval. See docs/ios-app.md, "App Store".
 *
 * Nothing is written while a person is needed: before the first release, while
 * another version is in review and after a rejection.
 */
import type { AscRequest, AscResource } from './distribute';

export interface SubmitOptions {
  bundleId: string;
  version: string;
  buildNumber: string;
  /** "What's New", see `buildAppStoreReleaseNotes`. */
  whatsNew: string;
}

export type SubmitResult =
  | 'submitted'
  /** This version already is in review, approved or released. */
  | 'already-submitted'
  /** The app has never been in the App Store: a person submits it first. */
  | 'first-release'
  /** Apple reviews only one version at a time. */
  | 'review-busy'
  /** Apple has rejected something, a person has to answer. */
  | 'rejected';

const RELEASED = new Set(['READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION']);
const REJECTED = new Set(['REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY']);
/** Not submitted yet; `READY_FOR_REVIEW` is part of an open submission. */
const EDITABLE = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'READY_FOR_REVIEW',
]);

export async function submitForReview(
  options: SubmitOptions,
  request: AscRequest
): Promise<SubmitResult> {
  const list = async (path: string, query: Record<string, string> = {}) =>
    ((await request('GET', `${path}?${new URLSearchParams(query)}`)).data ??
      []) as AscResource[];
  const create = async (type: string, attributes: object, relationships: object) =>
    (await request('POST', type, { data: { type, attributes, relationships } }))
      .data as AscResource;
  const update = (type: string, id: string, attributes: object, relationships?: object) =>
    request('PATCH', `${type}/${id}`, {
      data: { type, id, attributes, ...(relationships ? { relationships } : {}) },
    });

  const [app] = await list('apps', { 'filter[bundleId]': options.bundleId });
  if (!app) throw new Error(`App ${options.bundleId} not found`);
  const appRef = { data: { type: 'apps', id: app.id } };

  const versions = await list(`apps/${app.id}/appStoreVersions`, {
    'filter[platform]': 'IOS',
    limit: '200',
  });
  const stateOf = (version: AscResource) =>
    String(version.attributes?.appVersionState);

  if (!versions.some((v) => RELEASED.has(stateOf(v)))) return 'first-release';
  const pending = versions.find((v) => !RELEASED.has(stateOf(v)));
  const same = versions.find(
    (v) => v.attributes?.versionString === options.version
  );
  if (pending && REJECTED.has(stateOf(pending))) return 'rejected';
  if (same && !EDITABLE.has(stateOf(same))) return 'already-submitted';
  if (pending && !EDITABLE.has(stateOf(pending))) return 'review-busy';

  const submissions = await list('reviewSubmissions', {
    'filter[app]': app.id,
    'filter[platform]': 'IOS',
    'filter[state]': 'READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES',
  });
  const submissionStates = submissions.map((s) => s.attributes?.state);
  if (submissionStates.includes('UNRESOLVED_ISSUES')) return 'rejected';
  if (submissionStates.some((state) => state !== 'READY_FOR_REVIEW')) {
    return 'review-busy';
  }

  const [build] = await list('builds', {
    'filter[app]': app.id,
    'filter[version]': options.buildNumber,
    'filter[preReleaseVersion.version]': options.version,
  });
  if (build?.attributes?.processingState !== 'VALID') {
    throw new Error(
      `Build ${options.version} (${options.buildNumber}) is not ready: ` +
        String(build?.attributes?.processingState ?? 'not found')
    );
  }

  const attributes = {
    versionString: options.version,
    releaseType: 'AFTER_APPROVAL',
  };
  const buildRelation = { build: { data: { type: 'builds', id: build.id } } };
  let versionId = pending?.id;
  if (versionId) {
    await update('appStoreVersions', versionId, attributes, buildRelation);
  } else {
    const created = await create(
      'appStoreVersions',
      { platform: 'IOS', ...attributes },
      { app: appRef, ...buildRelation }
    );
    versionId = created.id;
  }

  // A new version takes over the texts and languages of the previous one,
  // except for "What's New", which every language requires.
  const localizations = await list(
    `appStoreVersions/${versionId}/appStoreVersionLocalizations`
  );
  if (localizations.length === 0) {
    throw new Error(`Version ${options.version} has no texts`);
  }
  for (const { id } of localizations) {
    await update('appStoreVersionLocalizations', id, {
      whatsNew: options.whatsNew,
    });
  }

  const submissionId =
    submissions[0]?.id ??
    (await create('reviewSubmissions', { platform: 'IOS' }, { app: appRef })).id;
  // Already part of the open submission if an earlier run stopped halfway.
  if (!pending || stateOf(pending) !== 'READY_FOR_REVIEW') {
    await create('reviewSubmissionItems', {}, {
      reviewSubmission: { data: { type: 'reviewSubmissions', id: submissionId } },
      appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
    });
  }
  await update('reviewSubmissions', submissionId, { submitted: true });
  return 'submitted';
}
