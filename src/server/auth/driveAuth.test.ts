import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { driveServiceAccountEmail } from './driveAuth';

const original = process.env.GOOGLE_SERVICE_ACCOUNT;

afterEach(() => {
  if (original === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT;
  else process.env.GOOGLE_SERVICE_ACCOUNT = original;
});

describe('driveServiceAccountEmail', () => {
  it('liest die Adresse aus dem Schlüssel des Dienstkontos', async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT = JSON.stringify({
      client_email: 'einsatzkarte@demo-project.iam.gserviceaccount.com',
      private_key: 'unused',
    });
    await expect(driveServiceAccountEmail()).resolves.toBe(
      'einsatzkarte@demo-project.iam.gserviceaccount.com',
    );
  });
});
