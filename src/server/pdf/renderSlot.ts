import 'server-only';

/**
 * Serialisiert die PDF-Renderläufe einer Instanz — dienstweit, nicht je
 * Export. Cloud Run lässt bis zu 80 Anfragen gleichzeitig auf denselben
 * Container, und zwei Renderläufe zur selben Zeit addieren ihren
 * Spitzenbedarf (react-pdf hält das ausgelegte Dokument bis zum Schluss im
 * Speicher, siehe `renderFahrtenbuchPdf.ts`). Warten ist hier das kleinere
 * Übel: Ein OOM reißt alle laufenden Anfragen der Instanz mit.
 *
 * Fahrtenbuch-Export und Einsatzarchiv teilen sich diese eine Warteschlange.
 */
let renderQueue: Promise<unknown> = Promise.resolve();

export function withRenderSlot<T>(run: () => Promise<T>): Promise<T> {
  // `then(run, run)` startet auch dann, wenn der Vorgänger gescheitert ist.
  const started = renderQueue.then(run, run);
  renderQueue = started.catch(() => undefined);
  return started;
}
