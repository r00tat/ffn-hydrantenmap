import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';
import de from '../../messages/de.json';
import en from '../../messages/en.json';

type Catalog = { [key: string]: string | Catalog };

function flatten(catalog: Catalog, prefix = ''): [string, string][] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );
}

/**
 * Meldungen, die nur über `t.raw()` gelesen werden und deshalb kein ICU sein
 * müssen — etwa HTML, das unverändert an Leaflet geht.
 */
const RAW_KEYS = new Set([
  // RoadEventsLayer: Quellenangabe mit Link als HTML für das Leaflet-Attribution-Control
  'roadEvents.attribution',
]);

/**
 * Jede Meldung muss sich als ICU-Nachricht parsen lassen. Spitze Klammern
 * gelten dort als Tag: „<Jahr>" ohne schließendes Tag wirft erst zur Laufzeit
 * (INVALID_MESSAGE: UNCLOSED_TAG) — dieser Test fängt das vorher ab.
 */
describe.each([
  ['de', de as Catalog],
  ['en', en as Catalog],
])('Meldungskatalog %s', (locale, catalog) => {
  it('enthält nur gültige ICU-Nachrichten', () => {
    const broken = flatten(catalog).flatMap(([key, message]) => {
      if (RAW_KEYS.has(key)) return [];
      try {
        new IntlMessageFormat(message, locale);
        return [];
      } catch (err) {
        return [`${key}: ${(err as Error).message}`];
      }
    });
    expect(broken).toEqual([]);
  });
});
