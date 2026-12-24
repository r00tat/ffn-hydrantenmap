/**
 * Publishes an uploaded iOS build to the external TestFlight group. Called by
 * the iOS release workflow.
 *
 * Environment:
 *   API_KEY       content of the App Store Connect key (.p8), base64
 *   API_KEY_ID, API_ISSUER_ID
 *   BUNDLE_ID, IOS_VERSION, IOS_BUILD_NUMBER, TESTFLIGHT_GROUP
 *   WHATS_NEW     text for the testers, may be empty
 */
import { createPrivateKey, sign } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  distributeBuild,
  type AscRequest,
} from '../src/server/testflight/distribute.ts';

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

const version = env('IOS_VERSION');
const buildNumber = env('IOS_BUILD_NUMBER');
const groupName = env('TESTFLIGHT_GROUP');

const result = await distributeBuild(
  {
    bundleId: env('BUNDLE_ID'),
    version,
    buildNumber,
    groupName,
    whatsNew: process.env.WHATS_NEW ?? '',
    pollSeconds: 30,
    timeoutSeconds: 45 * 60,
  },
  { request, sleep: (seconds) => delay(seconds * 1000) }
);

const name = `${version} (${buildNumber})`;
if (result === 'review-busy') {
  console.log(
    `::warning::Build ${name} is in the group ${groupName}, but not submitted: ` +
      'another build of this version is still in beta review. ' +
      'Submit it in App Store Connect once that review is done.'
  );
} else {
  console.log(`Build ${name}, group ${groupName}: ${result}`);
}
