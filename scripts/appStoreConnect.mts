/**
 * What happens to an uploaded iOS build in App Store Connect. Called by the iOS
 * release workflow:
 *   distribute    publish it to the external TestFlight group
 *   submit        submit it to the App Store review
 *
 * Environment:
 *   API_KEY       content of the App Store Connect key (.p8), base64
 *   API_KEY_ID, API_ISSUER_ID
 *   BUNDLE_ID, IOS_VERSION, IOS_BUILD_NUMBER
 *   TESTFLIGHT_GROUP, WHATS_NEW (may be empty)   for distribute
 *   RELEASE_BODY  description of the GitHub release, for submit
 */
import { createPrivateKey, sign } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  distributeBuild,
  type AscRequest,
} from '../src/server/appStoreConnect/distribute.ts';
import { submitForReview } from '../src/server/appStoreConnect/submitForReview.ts';
import { buildAppStoreReleaseNotes } from '../src/server/play/releaseNotes.ts';

const API = 'https://api.appstoreconnect.apple.com/v1/';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const key = createPrivateKey(Buffer.from(env('API_KEY'), 'base64'));
const keyId = env('API_KEY_ID');
const issuerId = env('API_ISSUER_ID');

/** A new token per request, because Apple accepts at most 20 minutes. */
function createToken(): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = [
    encode({ alg: 'ES256', kid: keyId, typ: 'JWT' }),
    encode({
      iss: issuerId,
      iat: now,
      exp: now + 600,
      aud: 'appstoreconnect-v1',
    }),
  ].join('.');
  const signature = sign('sha256', Buffer.from(payload), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  return `${payload}.${signature.toString('base64url')}`;
}

const request: AscRequest = async (method, path, body) => {
  // Only reads are repeated; a write might have arrived despite the error.
  const attempts = method === 'GET' ? 4 : 1;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(API + path, {
        method,
        headers: {
          Authorization: `Bearer ${createToken()}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      const text = await response.text();
      if (response.ok) return text === '' ? {} : JSON.parse(text);
      const error = new Error(
        `${method} ${path.split('?')[0]}: HTTP ${response.status} ${text}`
      );
      if (response.status < 500 && response.status !== 429) {
        throw Object.assign(error, { permanent: true });
      }
      throw error;
    } catch (error) {
      if (attempt >= attempts || (error as { permanent?: boolean }).permanent) {
        throw error;
      }
      await delay(attempt * 10_000);
    }
  }
};

const bundleId = env('BUNDLE_ID');
const version = env('IOS_VERSION');
const buildNumber = env('IOS_BUILD_NUMBER');
const name = `${version} (${buildNumber})`;

async function distribute(): Promise<void> {
  const groupName = env('TESTFLIGHT_GROUP');
  const result = await distributeBuild(
    {
      bundleId,
      version,
      buildNumber,
      groupName,
      whatsNew: process.env.WHATS_NEW ?? '',
      pollSeconds: 30,
      timeoutSeconds: 45 * 60,
    },
    { request, sleep: (seconds) => delay(seconds * 1000) }
  );
  if (result === 'review-busy') {
    console.log(
      `::warning::Build ${name} is in the group ${groupName}, but not submitted: ` +
        'another build of this version is still in beta review. ' +
        'Submit it in App Store Connect once that review is done.'
    );
  } else {
    console.log(`Build ${name}, group ${groupName}: ${result}`);
  }
}

const NOT_SUBMITTED = {
  'first-release': 'the first version has to be submitted by hand',
  'review-busy': 'another version is still in review or waits for its release',
  rejected: 'Apple has rejected a version, answer in App Store Connect',
};

async function submit(): Promise<void> {
  const result = await submitForReview(
    {
      bundleId,
      version,
      buildNumber,
      whatsNew: buildAppStoreReleaseNotes(process.env.RELEASE_BODY),
    },
    request
  );
  if (result === 'submitted' || result === 'already-submitted') {
    console.log(`Build ${name}, App Store: ${result}`);
  } else {
    console.log(
      `::warning::Build ${name} was not submitted to the App Store: ` +
        `${NOT_SUBMITTED[result]}. See docs/ios-app.md`
    );
  }
}

const command = process.argv[2];
if (command === 'distribute') await distribute();
else if (command === 'submit') await submit();
else throw new Error(`Unknown command ${command}`);
