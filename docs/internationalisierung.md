# Internationalisierung (i18n)

Übersetzungen laufen über [`next-intl`](https://next-intl.dev). Unterstützt sind aktuell `de` (default/fallback) und `en`. Die Sprache wird pro Benutzer im Firestore-Profil gespeichert; die aktive Locale wird serverseitig in [src/i18n/getLocale.ts](../src/i18n/getLocale.ts) ermittelt und über den Provider in [src/components/providers/](../src/components/providers/) an Client-Komponenten weitergereicht.

**Message-Kataloge** liegen in `messages/<locale>.json` (z.B. `messages/de.json`, `messages/en.json`). Beide Dateien müssen denselben Schlüsselbaum haben — fehlende Schlüssel in `en.json` werden zur Laufzeit auf den deutschen Wert zurückfallen, fehlende Schlüssel in `de.json` führen zu Fehlern.

## Konventionen

- Namespaces folgen dem Feature/Komponenten-Kontext (`drawer`, `einsaetze`, `kostenersatz`, `docsNav`, …).
- Keine deutschen Wörter als Schlüssel — Schlüssel sind immer englisch und camelCase (`addEntry`, `noResults`, `deleteConfirm`).
- ICU-Platzhalter wie `{name}`, `{count}` werden via `t('key', { name, count })` befüllt. Pluralisierung über die `{count, plural, …}`-Syntax.
- Datums-/Zahl-/Listformatierung über `useFormatter()` statt manueller Strings.

## Verwendung in Komponenten

```tsx
// Client Component
'use client';
import { useTranslations } from 'next-intl';

export function MyButton() {
  const t = useTranslations('common');
  return <Button>{t('save')}</Button>;
}

// Server Component / Server Action
import { getTranslations } from 'next-intl/server';

export default async function Page() {
  const t = await getTranslations('einsaetze');
  return <h1>{t('title')}</h1>;
}
```

## Statisch typisierte Schlüssel

Beim Iterieren über Schlüssel (z.B. Sidebar-Listen) muss das Array `as const` getypt werden, sonst beschwert sich TypeScript über die `NamespacedMessageKeys`-Constraint von `next-intl`.

## Markdown-Doku

Statische Texte unter `/docs/<slug>` liegen in `content/docs/{de,en}/<slug>.md` und werden von `loadDocsContentForRequest(slug, locale)` geladen. Fehlt eine englische Übersetzung, wird automatisch die deutsche Version verwendet.

Apple lehnt Apps ab, die andere mobile Plattformen nennen (Richtlinie 2.3.10). Was nur außerhalb der iOS-App gilt, steht deshalb zwischen `<!-- not-ios -->` und `<!-- /not-ios -->`, was nur dort gilt, zwischen `<!-- ios -->` und `<!-- /ios -->`. Beides geht auch mitten im Satz. Der Server erkennt die App am User-Agent (`isIosApp`), `platformContent.test.ts` prüft jede Seite. In den Nachrichtenkatalogen heißt es neutral „App".

## Kataloge im Bundle, nicht in der Seite

Die Kataloge für Client-Komponenten kommen aus dem JS-Bundle, nicht aus der
Seite: Das Root-Layout rendert
[IntlClientProvider](../src/components/providers/IntlClientProvider.tsx), der
`messages/de.json` und `messages/en.json` statisch importiert. Über den
`NextIntlClientProvider` des Servers mit `getMessages()` stand der ganze
Katalog serialisiert in jeder Seite (rund 180 KiB) — für jede vorgewärmte Seite
der App-Shell aufs Neue. Jetzt lädt ihn der Precache einmal je Build; der
Preis ist, dass beide Sprachen im Bundle liegen. Server Components übersetzen
weiter über `getTranslations` und `src/i18n/request.ts`; die Zeitzone steht
für beide in `APP_TIME_ZONE` (`src/i18n/config.ts`).

## Neue UI-Strings

1. Beide Locale-Dateien gleichzeitig erweitern (Schlüssel in beiden, Wert übersetzt).
2. Komponente auf `useTranslations`/`getTranslations` umstellen — keine hartkodierten deutschen Strings im JSX.
3. Komponenten-Tests müssen mit `renderWithIntl` aus [src/test-utils/intlRender.tsx](../src/test-utils/intlRender.tsx) gerendert werden — das wrappt den Tree in einen `NextIntlClientProvider` mit der `messages/de.json` als Katalog und mit `Europe/Vienna` als Zeitzone, derselben, die `src/i18n/request.ts` der App gibt. Die Zeitzone gehört dazu: ohne sie nimmt next-intl die der Umgebung, und da der CI-Runner auf UTC läuft, käme jede formatierte Uhrzeit dort anders heraus als lokal.

Meldet `npm run typecheck` einen eben ergänzten Schlüssel als `not assignable to
parameter of type NamespacedMessageKeys`, ist es der inkrementelle Cache von TS 7:
`rm -f tsconfig.tsbuildinfo && npm run typecheck`. Siehe
[build-und-toolchain.md](build-und-toolchain.md).
