import 'server-only';

import { GoogleAuth, JWT } from 'googleapis-common';

/**
 * Voller Drive-Scope, nicht `drive.file`: mit `drive.file` sieht die App nur
 * selbst erzeugte Dateien und fände den vorhandenen Basisordner nicht.
 */
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'];

/**
 * Google-Auth für Drive.
 *
 * Bewusst **nicht** `createWorkspaceAuth`: das setzt `subject` und impersoniert
 * `EINSATZMAPPE_IMPERSONATION_ACCOUNT`, sobald die Variable gesetzt ist. Hier
 * soll der Service Account selbst schreiben — die Dateien gehören dann dem
 * Shared Drive und es braucht keine Domain-Wide Delegation, sondern nur eine
 * Mitgliedschaft im Shared Drive.
 */
export function createDriveAuth(): GoogleAuth | JWT {
  if (process.env.GOOGLE_SERVICE_ACCOUNT) {
    const serviceAccount = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT);
    return new JWT({
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      keyId: serviceAccount.private_key_id,
      projectId: serviceAccount.project_id,
      clientId: serviceAccount.client_id,
      scopes: DRIVE_SCOPES,
    });
  }
  return new GoogleAuth({ scopes: DRIVE_SCOPES });
}

/** Access-Token für Aufrufe, die nicht über den Drive-Client laufen (Upload-Session, Thumbnail). */
export async function driveAccessToken(): Promise<string> {
  const auth = createDriveAuth();
  // Bei `GoogleAuth` hängt das Token am Client, bei `JWT` an der Auth selbst.
  const client = auth instanceof JWT ? auth : await auth.getClient();
  const { token } = await client.getAccessToken();
  if (!token) throw new Error('no access token for drive');
  return token;
}

/**
 * E-Mail-Adresse des Dienstkontos, mit dem Drive aufgerufen wird. Mit genau
 * dieser Adresse muss ein Ordner oder Shared Drive geteilt sein, damit die App
 * ihn sieht und beschreiben kann. Aus dem Schlüssel in `GOOGLE_SERVICE_ACCOUNT`
 * oder, auf Cloud Run, aus den Laufzeit-Anmeldedaten; `null`, wenn sich keine
 * Adresse ermitteln lässt (etwa lokal mit Benutzer-ADC).
 */
export async function driveServiceAccountEmail(): Promise<string | null> {
  const auth = createDriveAuth();
  if (auth instanceof JWT) return auth.email ?? null;
  try {
    const credentials = await auth.getCredentials();
    return credentials.client_email ?? null;
  } catch (err) {
    console.warn('drive service account email unavailable', err);
    return null;
  }
}
