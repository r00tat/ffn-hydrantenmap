import 'server-only';

import { renderToBuffer } from '@react-pdf/renderer';
import { getDefaultRatesWithVersion } from '../../common/defaultKostenersatzRates';
import {
  KOSTENERSATZ_RATES_COLLECTION,
  KOSTENERSATZ_SUBCOLLECTION,
  type KostenersatzCalculation,
  type KostenersatzRate,
} from '../../common/kostenersatz';
import KostenersatzPdf from '../../components/Kostenersatz/KostenersatzPdf';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import { requireStammdatenForFirecall } from '../groups/requireStammdaten';
import { loadStammdatenLogo } from '../groups/stammdatenStore';

/** Tarife der Version, mit der die Berechnung erstellt wurde. */
async function ratesFor(version: string | undefined): Promise<KostenersatzRate[]> {
  const snapshot = await firestore
    .collection(KOSTENERSATZ_RATES_COLLECTION)
    .where('version', '==', version)
    .get();
  if (snapshot.empty) return getDefaultRatesWithVersion();
  const rates = snapshot.docs.map((doc) => ({
    id: doc.data().id,
    ...doc.data(),
  })) as KostenersatzRate[];
  return rates.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Berechnung eines Einsatzes lesen; `undefined`, wenn es sie nicht gibt. */
export async function loadKostenersatzCalculation(
  firecallId: string,
  calculationId: string,
): Promise<KostenersatzCalculation | undefined> {
  const doc = await firestore
    .collection(FIRECALL_COLLECTION_ID)
    .doc(firecallId)
    .collection(KOSTENERSATZ_SUBCOLLECTION)
    .doc(calculationId)
    .get();
  return doc.exists ? ({ id: doc.id, ...doc.data() } as KostenersatzCalculation) : undefined;
}

/**
 * Beleg einer Kostenersatz-Berechnung als PDF — derselbe für den Download,
 * die E-Mail und das Archiv. Ohne Berechtigungsprüfung: Der Aufrufer muss
 * `kostenersatz.use` in der Gruppe des Einsatzes geprüft haben.
 *
 * Wirft `StammdatenUnvollstaendigError`, wenn Absender oder Bankverbindung der
 * Gruppe fehlen: Ohne sie entstünde ein Blatt, das aussieht wie ein Beleg und
 * keiner ist.
 */
export async function renderKostenersatzPdf(
  firecall: Firecall,
  calculation: KostenersatzCalculation,
): Promise<Buffer> {
  const { stammdaten, feuerwehrName } = await requireStammdatenForFirecall(firecall);
  const [logo, rates] = await Promise.all([
    loadStammdatenLogo(stammdaten),
    ratesFor(calculation.rateVersion),
  ]);
  return renderToBuffer(
    KostenersatzPdf({ calculation, rates, firecall, stammdaten, feuerwehrName, logo }),
  );
}

/** Dateiname des Belegs, nur ASCII wie beim bisherigen Download. */
export function kostenersatzPdfFileName(
  firecall: Pick<Firecall, 'name'>,
  calculation: Pick<KostenersatzCalculation, 'recipient'>,
): string {
  const safe = (s: string | undefined) => (s ?? '').replace(/[^a-zA-Z0-9]/g, '_');
  return `Kostenersatz_${safe(firecall.name)}_${safe(calculation.recipient?.name)}.pdf`;
}
