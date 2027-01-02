# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Einsatzkarte (operations map) for Freiwillige Feuerwehr Neusiedl am See - a PWA for authenticated users to view fire hydrant locations, manage Lageführung (situation management), Einsatztagebuch (operational diary), vehicle tracking, and hazmat database.

## In-depth Documentation

This file holds the rules that always apply. The background on individual topics lives in
`docs/` (written in German) and is **only to be read when working in that area** — each
document holds the "why" that cannot be derived from the code:

| Document | When to read |
| --- | --- |
| [docs/build-und-toolchain.md](docs/build-und-toolchain.md) | TypeScript 6/7 side by side, Turbopack cache, Android build (JDK 21) |
| [docs/ios-app.md](docs/ios-app.md) | iOS app (on TestFlight, not in the App Store yet): project layout and Swift package `EinsatzkarteKit`, differences from Android (app-bound domains, settings, widget refresh, no pinning), activation checklist (account, identifiers, Firebase, secrets, `IOS_BUILD_ENABLED`), what is untested, App Review risks, version numbers, automatic App Store submission per release (`IOS_STORE_RELEASE_ENABLED`, when it submits nothing) |
| [docs/ios-app-store.md](docs/ios-app-store.md) | Texts and answers for App Store Connect: description, keywords, review notes, privacy, age rating, screenshots, public or unlisted, open review risks |
| [docs/internationalisierung.md](docs/internationalisierung.md) | New UI strings, message catalogs `messages/{de,en}.json`, namespaces and key conventions, `useTranslations`/`getTranslations`, `renderWithIntl` in tests, Markdown docs under `content/docs/` |
| [docs/deployment.md](docs/deployment.md) | Cloud Run, Terraform, traffic tags, rollback, project base |
| [docs/releases.md](docs/releases.md) | Creating a release |
| [docs/service-worker-pwa.md](docs/service-worker-pwa.md) | Changes under `src/worker/`, push, precaching, app shell for a cold start without network (cache per build, warm-up, template for firecall pages, fallback page `/offline`) |
| [docs/startbildschirm.md](docs/startbildschirm.md) | Shortcuts and widgets of the Android app: path instead of URL (`START_PATH`), start actions `?start=assistant`/`?start=diary` and why the parameter leaves the URL immediately, request via `pendingRequest` (assistant in two stages because of edit mode), target catalog in three copies and its test, settings among the first four shortcuts and why no static shortcuts are removed, quick-start widget with the full menu from the web app (permissions, language, icons as SVG paths, whole item stored), firecall status (latest firecall, state from the app or natively from Firestore, native sign-in only after Google login, no push, 24 h as running, chronometer), native FCM for data widgets (registration per installation in `widgetDevice`, sending with an access check, `revoked`, 4 KB), requests from widget popups through the web app (`WidgetActionBus`, timeout and app start, `WidgetActionRunner`, no double execution), breathing apparatus widget (same state for server and app, sending from the warning schedule and the cron, chronometer and color change without network, order of pushes, buttons via `useTruppActions`), commitments widget (latest firecall of the groups, `groups` on the registration, chain via Cloud Tasks `zusagen-tick` with 10 s/30 s/20 min, assignment and suggestion without undo, write logic in `crewWrites.ts`, invisible activity for suggestion/refresh), pinning a vehicle, plugin check for older apps |
| [docs/wear-os.md](docs/wear-os.md) | Wear OS watch app: remote control of the Android app, module `wear` and sources shared by both apps, same application id and signature, watch asks and phone answers without the page, context and layer templates from the page (`WearContextSync`), no value is never 0, pausing a recording (plugin `Recording`, missing on iOS and older apps), GPS track recorded by the watch (files, batches, `next`), long requests repeated with the same id (`WearJobs`), breathing apparatus teams (widget state also without a widget via `WidgetDevice.hasWatch`, actions through the page and otherwise `POST /api/wear/trupp`, creating a team without names with the request id as document id, steps and `TeamChange` until the phone reports, why the pressure of a report starts empty, warnings on the watch), marker and diary written natively by the phone, assistant via `POST /api/wear/assistant` and its missing tools, state pushed to the closed watch app, tile and complications (time of day instead of duration), why gas can fail to start in the background, install button in the profile, release only with `WEAR_RELEASE_ENABLED` and the Play Console checklist, what is untested |
| [docs/auth-und-origins.md](docs/auth-und-origins.md) | Base URL, WebAuthn origins, cron callers |
| [docs/api-keys.md](docs/api-keys.md) | API keys of the Firebase project: why the browser key is public and referrers do not protect it, the justified allow list per key, the three Android SHA-1s and their distribution channels, App Check enforcement for Gemini under `firebaseml` instead of `firebasevertexai`, local debug token, drift check |
| [docs/berechtigungen.md](docs/berechtigungen.md) | Group roles and permissions: permission catalog and roles (`gruppenadmin`, `geraetemeister`, `bekleidungswart`, `atemschutzwart`, `kostenersatz`, `kennzeichenabfrage`) in `src/common/permissions.ts`, why permissions and not roles are checked, what every member may do without a permission, global admin and firecall guest outside the group roles, who grants what (subset rule), invitations into a group by full mail address or link (`/einladung/<token>`, accepting approves a new account), group hierarchy (`parentId`, parent groups are written along when granting, not evaluated), storage of `groupRoles`/`groupPerms`/`permsAny` on the user document, membership in the claim versus domain permissions via `get()`, `writeUserRoles` as the only write path, catalog changes and re-derivation, guards (`actionPermissionRequired`, `actionFirecallPermissionRequired`) and hooks (`useCan`), Kostenersatz per group including calculations on the firecall, license plate lookup as a permission and one-time move of the ÖBFV token, migration page `/admin/berechtigungen` and the time window after the deploy, offline cache of the sign-in, home group (`homeGroup`) as preselection of the group pages |
| [docs/gruppen-funktionen.md](docs/gruppen-funktionen.md) | Switching modules on and off per group (`disabledFeatures`): catalog and scopes in `src/common/features.ts`, which group decides, unknown means on, why the Firestore rules do not check it, route mapping and server coverage tests, guard parameter, 60 s server cache, deliberate exceptions (running breathing apparatus teams, offline queue, vehicles, defect list), adding a module |
| [docs/audit-log-und-wiederherstellen.md](docs/audit-log-und-wiederherstellen.md) | Audit log and restore: soft delete and which action gets logged (`auditActionForUpdate`), previous state from the local cache, why every entry is sanitized (no `ignoreUndefinedProperties` in the browser), `deletedWithLayer` when deleting a layer, the three ways to restore (deleted items for admins, history snapshot, audit log) and when to replace or merge, undo button on the map (own in-memory stack instead of the audit log, opt-in per caller, foreign versus derived changes), known gaps |
| [docs/einsatz-zeitverlauf.md](docs/einsatz-zeitverlauf.md) | Replaying a firecall over time (slider in the map sidebar): why the states are rebuilt backwards from today's documents with the audit log instead of from snapshots, steps instead of a time axis, one-shot loading, `useFirecallRecords` as the shared way to read live, snapshot and replayed documents, why nothing can be edited or restored in the replay, why it only exists on the map, what is not replayed |
| [docs/bug-reports.md](docs/bug-reports.md) | Bug report dialog, history, resolution and visibility (`internal`/`reporter`), "Meine Meldungen", notifying the reporter, MCP access, screenshot capture |
| [docs/tabellen.md](docs/tabellen.md) | Tables: common look in the theme (hover, headings, wrapping, why `break-word`), `DataTable` for lists of entries (sorting, tight columns, input row, cards below `md`), which pages use it and which stay as they are |
| [docs/tastenkuerzel.md](docs/tastenkuerzel.md) | Keyboard shortcuts: catalog in `src/common/hotkeys.ts` and `useHotkey`, why per device in localStorage, listener in the capture phase, when plain keys rest (input field, open modal), Alt on the Mac via the physical key, punctuation without Shift, the last registered handler wins, shared dialog for diary/business log entries, markers without a dialog, global search and handing over to map or diary without a query |
| [docs/ai-sprachassistent.md](docs/ai-sprachassistent.md) | Voice assistant on the map: live conversation versus single call, why the map context goes out at the start and not at the end, why the session lives for a whole conversation, why the microphone chunks are batched, why not `startAudioConversation`, why the connection is built without the Firebase SDK, short-lived tokens and what is pinned in them, daily quota, fallback, transcript, tools outside the map (Fahrtenbuch via server action, breathing apparatus teams in the browser), when tools are merged (`createMarker` with `kind`, `calculateStrahlenschutz` with `formel`), what the model sees of an item and can change (direction with `nearItem`, rotation, fields per type), layers and measurements by voice (active layer, unit conversion, compass direction from the last measuring point), creating and changing layers including data fields (`editLayer`: keys, unit with existing values, formula check), why the context is only an overview and details come via `findItems`, memory beyond the conversation (notes via `remember`, log of the previous conversation, why localStorage per device and why saved only at the end) |
| [docs/fahrtenbuch.md](docs/fahrtenbuch.md) | PDF export, weekly report, vehicle cache, dictating a trip (voice assistant), firecall link and share link, person names, duplicate check, right to change a trip, person-to-user mapping, times when the purpose changes, defect images, Gerätemeister role and which permission each task requires (roles in general: docs/berechtigungen.md), vehicle category and display order |
| [docs/blaulicht-sms.md](docs/blaulicht-sms.md) | Several BlaulichtSMS alarms for one firecall: where double alarms come from (alarm path siren/SA, re-alerting as free text), why the 15-minute window decides and the text only shows contradictions (no fixed segment structure), counter-evidence location (only two LSZ texts, 1 km) and type (fire/technical/hazmat without a shared location word), main alarm for name and description, attaching to an existing firecall via `POST /api/einsatz` (`addedAlarmIds`) and in the firecall dialog |
| [docs/monitor-einbindung.md](docs/monitor-einbindung.md) | Monitor in the BlaulichtSMS dashboard (`/monitor/<token>`) and vehicle assignment on the tablet (section `einteilung`): monitor links under the group (`gruppe.manage`), configuration map/details, header on/off and language per link, monitor as read-only guest of the current firecall instead of its own permission, session without NextAuth in the iframe, `frame-ancestors` instead of `X-Frame-Options`, route with cache, preview with your own account, assignment via buttons |
| [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md) | Assignment suggestion in the vehicle assignment: BlaulichtSMS as the only source of qualification except for own codes only in the Einsatzkarte (`zusatzQualifikationen`, TEC), stages only for certain dispatch orders (`dispatchOrderIds`, ID on the firecall), requirements without a function (technical on the RLF, person stays FM), catalog from the alarms and codes by hand ("not in any alarm yet"), rank of the qualification versus rank of the person (`qualifikationRang`) and order of the stages, rank 1–100 with default 50, rank "FM" for the seats, ties broken randomly on the button, flow as a dialog in the assignment, rules in `groupConfig/einteilung` (stages, once per firecall with vehicle preference and fallback to the first vehicle of the dispatch order, "replaces" as a list with priority (supra-local EL instead of ZK, otherwise GK), positions and seats per vehicle as a list), too few people (`planVehicles`: minimum crew, which vehicles of the dispatch order stay empty and why), Hungarian method per stage and the cost tiers including scarcity, fixed ones stay, seats on the second press, written directly with undo, flow and test run on a past alarm next to the rules, rank of persons as its own table, page `/ausrueckeordnung` with the tabs dispatch order, assignment rules and rank per qualification (formerly under `/personal`), dispatch order per alarm level and supra-local (rules, the most specific wins, detection from the LSZ text, otherwise the group's operational area as polygon or radius under `/groups/<id>/standort`, switchable, vehicles per dispatch order via a button above the vehicle column or via "Vorschlag" without active vehicles, never when opening the page) above the rank of the qualification (matroid), CSV export and import of the ranks (fills the table, saves only on the button, matched by BlaulichtSMS ID or name, for prod → dev and spreadsheets), hidden BlaulichtSMS recipients such as tablets (by name, marked instead of removed, sync deletes adopted entries), polling interval of commitments (10 s in the first 10 minutes, then 30 s), server-side sync for the monitor and cache of the BlaulichtSMS queries per group |
| [docs/einsatz-dashboard.md](docs/einsatz-dashboard.md) | Firecall details page as a dashboard of widgets per user: sizes S/M/L and expanding in place, templates, storage in `userSettings/{uid}.firecallDashboard` (why `widgets` is missing for an unchanged template, why unknown widgets are kept), widget IDs are anchors and never renamed, "Weitere Bereiche", why the page waits for the firecall of the address, clearing times with `patchFirecall`, breathing apparatus actions and warnings in the widget, polling of the commitments, surroundings of the incident (water levels, water supply, traffic: radius, no all-clear after an error), lookup widgets, adding a widget |
| [docs/einsatz-drive-fotos.md](docs/einsatz-drive-fotos.md) | Firecall photos in the Google Shared Drive |
| [docs/einsatz-backup.md](docs/einsatz-backup.md) | Backing up and restoring a firecall: scope, what is deliberately missing, group choice on import, file names of attachments |
| [docs/einsatz-archiv.md](docs/einsatz-archiv.md) | Firecall archive: "read only" (fields `readOnly*`, enforcement in the Firestore rules, unlocking invalidates the archive), archiving to Drive on the server (backup in download format, independent count, PDF report with text check instead of the print page, MD5 and reading back), the only PDF export also for the print page (`/api/einsatz/<id>/bericht`, landscape, Kostenersatz only with the permission), Kostenersatz receipts as separate PDFs, only one importable JSON file, Drive picker via the service account (individually shared folders via `in writers`), deleting only after re-checking, order Storage before Firestore, permission `gruppe.manage`, archive folder per group, runtime limits |
| [docs/sybos-uebertrag.md](docs/sybos-uebertrag.md) | Page "Sybos-Übertrag": layout in Sybos order, when a copy field and when an alphabetical table, why German, downloading attachments and Drive photos via the server, CSV of the measurement series, derivation of times, forces and material, Gemini summary as a JSON schema with two fields, saving on the firecall |
| [docs/offline-modus.md](docs/offline-modus.md) | Offline mode: what works offline and what does not, connection status via ping to `/api/ping` instead of `navigator.onLine` (only 204 counts, `NetworkOnly` rule, `onReconnect`), why dialogs never wait for the server's confirmation and new client code uses the local write helpers (`addDocLocal` & co.), why they do not go through `withFreshAuth`, rejected writes in `syncErrors.ts` and their display on the status chip, sync icon via `hasPendingWrites`, classifying server actions (replay, read Firestore, online only with `OnlineOnly`), queue in IndexedDB for server actions and uploads, cold start without network (cache of the sign-in and why it is acceptable, app shell, Android limit), warming up the Firestore cache, preloading map tiles for offline (basemap.at only, own cache, `ignoreVary`), marking empty lists offline (`fromCache`, `includeMetadataChanges`), breathing apparatus warnings offline (alarm clock, wake lock, native notification, rescheduling), limits (no sync between devices offline, last write wins) |
| [docs/live-standort.md](docs/live-standort.md) | Live location of responders: why one document per device and not per user, coupling of the document ID to the Firestore rules, why the heartbeat does not depend on geolocation, the two time limits, device label on the marker |
| [docs/strassen-routing.md](docs/strassen-routing.md) | Routing along roads for hose lines and lines |
| [docs/loeschwasserfoerderung.md](docs/loeschwasserfoerderung.md) | Water supply along the hose line: friction table and its source, optional pipe hydraulics (Swamee-Jain) including material assumptions and coupling loss, why the table already includes the couplings, cross-section as a slider and the canonical form of `dimension`, elevation data, pump locations, length and hose division on the map |
| [docs/einsatzmittel-staerke.md](docs/einsatzmittel-staerke.md) | Strength of the resources: the notation "1:8" and who the `1` is, what the field `besatzung` stores and why it is read tolerantly, fallback to the crew assignment, type of resource (`kategorie`) and why bodies and trailers count no leader and take no persons, own versus foreign vehicles in the crew (grouping by fire department, collapsed sections), vehicles under a tactical unit (`tacticalUnitId`, strength as a sum without double counting, moving including vehicles), units under units as a tree (`unit-tree.ts`, cycles), overview by incident location |
| [docs/pendelverkehr.md](docs/pendelverkehr.md) | Water shuttle along the line and the comparison with pumping: cycle formula, filling-point limit, trip routing, planning values for setup time, page "Löschwasserversorgung" |
| [docs/dammbau-sandsaecke.md](docs/dammbau-sandsaecke.md) | Sandbag demand for building a dam along the line: laying and filling rate tables of the training document LU TE3 and their cross-check, construction methods, freeboard, logistics, sum over several dam sections |
| [docs/einsatzort-ebenen.md](docs/einsatzort-ebenen.md) | Layer per incident location: switch `locationLayers` on the firecall and why off by default, layer only on the first assignment (`layer` on the incident location), catching up when switching on, moving back to "Einsatz", why switching off deletes no layers, incident location marker in the overlay of its layer |
| [docs/koordinaten.md](docs/koordinaten.md) | Reading and writing coordinates: the notations on the item, zone choice for UTM and BMN, why the easting reveals the meridian strip, map links, what is deliberately missing |
| [docs/karte-mehrfachauswahl.md](docs/karte-mehrfachauswahl.md) | Multi-selection on the map: own store instead of the editor context, registration of the visible layers (`map.hasLayer`), what moves along (one point inside the box is enough; no drawings and water levels), fields when moving including history state and audit log, preview without jumping back, gestures (Shift + drag, selection mode for touch, box zoom off) |
| [docs/kartenlayer.md](docs/kartenlayer.md) | Map layers in `tiles.ts`: tile size of the WMS layers, GetCapabilities of the services, layer IDs Burgenland, WISA tile cache (without capabilities), airspace from Austro Control (layer choice, terms, 403 with `Origin`, why not the UAS geozones) |
| [docs/verkehrsmeldungen.md](docs/verkehrsmeldungen.md) | Traffic reports on the map: one layer, source EVIS.AT for all of Austria (region `AT`, `EVIS_REGIONS`), why no longer the ASFINAG content portal with its own motorway network and what is missing as a result, why not smaller packages per area, why not the state of Burgenland (press text only), license terms (personal key only on the server, no downgrading, load limits and cache also after errors, `TrafficRegulations` still open), gzip without Content-Encoding, checksum before fetching, reading only on a changed checksum versus a time window per minute, memory (removing blocks before parsing, situation by situation, texts as own copies), route per direction with the supplied geometry, dashed straight line without geometry, UUIDs in the text, mapping the secret only with a version, reloading only when leaving the extended viewport |
| [docs/hoehenmodell.md](docs/hoehenmodell.md) | Own elevation model: BEV data source, height datum and calibration, tile scheme, import and contour lines |
| [docs/gelaende-3d.md](docs/gelaende-3d.md) | 3D view of the terrain: mesh in Mercator, locally metric scene, vertical exaggeration, texture from the map tiles |
| [docs/wasserstandsmodell.md](docs/wasserstandsmodell.md) | Water level model: flood fill, bands on the item, symbology, coupling to the sandbag calculator |
| [docs/mcp-server.md](docs/mcp-server.md) | MCP server and OAuth 2.1: own authorization server, DCR and CIMD, scopes, tool set with two callers, bug report tools (admin scope, why not behind `MCP_WRITE_ENABLED`), signing key and operations |
| [docs/lagekarte-austausch.md](docs/lagekarte-austausch.md) | Import and export for lagekarte.info: observed format, coupling markers, `ffnd` block, symbol catalog and its gaps |
| [docs/eigene-kartenebenen.md](docs/eigene-kartenebenen.md) | Own WMS/WMTS map layers per firecall: "Kartenebene" versus "Ebene", permissions and why the Firestore rules check nothing, GetCapabilities via the server, display in the layer control |
| [docs/atemschutz-ablauf.md](docs/atemschutz-ablauf.md) | Who does what — with and without a breathing apparatus staging area: allocation versus mission order, where the clock starts, what goes into the operational diary |
| [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md) | Breathing apparatus staging area: why every deployment of a team is its own row, the six identifiers of the cylinder search and why the barcode column of the Sybos export is not enough on its own, duplicate handling on import, permissions, camera in the Android app, defect generalization, why the filling log lives under the group, filling station as a device type, presets for `verrechnen` and `zweck`, who may change a filling afterwards, print/CSV export/CSV import of the filling log, billing of fillings: tariff choice, permission, cancellation, allocation to a tactical unit |
| [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md) | Breathing apparatus monitoring (operating time control): why its own page and not a tab of the staging area, why the same team collection, pressure checks as an array, computed operating time and its cross-check against FH-06, return pressure = twice the pressure drop on the way in, third marks versus measured consumption, device set from the inventory, devices on the team, warnings on two paths (Cloud Scheduler and FCM plus the open page), payload in the service worker, redeployment and handover back to the staging area, what "Trupp übernehmen" does, tactical unit on the team (`entsendetAn`), the categories ASSP and "nicht zugeordnet", tabs per unit and "meine Einheit" as a device setting, a started retreat ends the warnings, pause with a closed lung demand valve (`pause` on the pressure check, paused time is no breathing time, warnings rest, widget without countdown) and status buttons on the map, pressure history as a chart, seconds in the time fields, push permission on the device, minimum measuring window of the measured consumption, lead time of the alert versus the color threshold of the map, superseded third marks, warnings as a snackbar on the page, mission order as its own dialog, operational diary entries and their marker, monitoring without takeover, control via the voice assistant: team assignment from what was said and asking back only for unusual values |
| [docs/atemschutz-pruefungen.md](docs/atemschutz-pruefungen.md) | Inspections of the breathing apparatus (`/atemschutz/pruefungen`): why Sybos plays no part, open inspection shared by several people (single steps in a transaction, `revision`, optimistic display, closing and reopening), snapshot of check points in the proof, inspection types per group (`groupConfig/atemschutzPruefarten`), when a device is due and why a defect stays open, defect and copied photos in the same batch, role `atemschutzwart`, draft on the device, PDF of one inspection and of a year |
| [docs/gasmessung.md](docs/gasmessung.md) | Gas measurement with the Dräger X-am via Bluetooth: why no value is never 0 and values expire after 15 s, points immediately on a status change, one field per gas and unit, texts and field keys in two copies (TypeScript and Kotlin), why an own Android plugin and a service separate from the Radiacode, pairing and reconnect, what runs where, Open GATT licence, what must not go into the public repo, open points until the first test with a device |
| [docs/gruppen-stammdaten.md](docs/gruppen-stammdaten.md) | Sender, bank details and logo per group: why they live together, why no receipt is created without them, why the logo must not be an SVG, Storage path and signing |
| [docs/logo-und-icons.md](docs/logo-und-icons.md) | Logo and app icons: drafts in `docs/design/` and `npm run icons`, why JPEG instead of a traced SVG, cutting out with soft edges, favicon on a white tile, Android blue versus web white, DEV icons, why the red of the logo is not `secondary` |
| [docs/geraete-lager.md](docs/geraete-lager.md) | Equipment & material: Sybos export with one row per article and storage location, `lagerortKey` as import identity, why `verbrauchsmaterial` is a flag and not the material type, assigning equipment versus consuming material, why `bestandGesamt` is maintained and the minimum stock applies per article, consumption via reconciliation (`reconcileVerbrauch`) through the offline queue and why that is idempotent, reorder mail only when falling below, sent to the defect e-mail, maintained by group admin and Gerätemeister, why breathing apparatus stays separate, why the import never silently overwrites booked stock, sets: why its own collection and single entries with `setZuordnungId`, the set article as its own entry, code rule "set wins", fixed storage location with fallback, batches: split within the storage location instead of its own stock row, FEFO in the client, "Charge prüfen", trimming when lowering, expiry mail, history per article (log kinds in `geraetBuchung`, values as text, assignments via the queue) |
| [docs/bekleidung.md](docs/bekleidung.md) | Clothing management: single items versus quantity per article type, private ownership, wash counter with legacy count and program, Bekleidungswart role and why the Firestore rule reads the user document, writing only via server actions in transactions, batches for quantity articles as their own stock documents (and why not like the equipment), one-time Excel import and the quirks of the file, merging article types (in the preview and afterwards, manufacturer as batch), switching from single to quantity and what is lost, collapsible lists in stock and items, storage instead of a person on import, handing over to another person without a stock booking, remarks on article, item and issue |
| [docs/personal.md](docs/personal.md) | Personnel per group (`groups/{groupId}/person`) and the page `/personal`: why one list for Fahrtenbuch, clothing and breathing apparatus, qualifications `kraftfahrer` (missing → yes) and `atemschutztraeger` (missing → no) and where they filter, who maintains it, why not under `/admin`, user accounts and BlaulichtSMS ID on the personnel entry |
| [docs/rettungskarten.md](docs/rettungskarten.md) | Rescue sheets from the Euro Rescue catalog: why no deep link into the app, the open API of Euro NCAP, cache, mapping registration → variant |
| [docs/objektplaene.md](docs/objektplaene.md) | Documents for risk objects and endangered objects (both kinds together, kind as path, one rule for both), storage under the object instead of in the cluster, sharing with groups (`groups` on the object, metadata `groups` on the file instead of `firestore.get`, permission `risikoobjekte.manage`, objects created by group admins, GIS objects only linked), indexing in the browser on upload, detection of the detector ID `Gruppe/Melder` and its exclusions, normalized boxes via the pdfjs viewport, page text for full-text search and its limit, search by detector or text, viewer (canvas limit, pinch zoom), offline cache per SHA-256, sync with the Drive link on the object (on open, md5 or version, Google documents as PDF export, fixed document ID, pdfjs worker under Node, service account in the Shared Drive), text recognition of scanned plans with Cloud Vision (asynchronous via the bucket, EU endpoint, detectors via character boxes, `ocr` as a one-time attempt), re-reading per plan and for all under Admin Actions, syncing all Drive folders at once, pressing Enter again jumps to the hit again, what is missing |

## Commands

```bash
npm run dev          # Development server (Turbopack)
npm run build        # Production build (Turbopack)
npm run start        # Start production server
npm run lint         # ESLint validation
npm run typecheck    # TypeScript type check (TypeScript 7)
npm run test         # Run Vitest tests once
npm run test:watch   # Run Vitest in watch mode
npm run test:coverage # Run Vitest with coverage report (coverage/)
npm run check        # Run all checks: typecheck, lint, tests, build
npm run clean:cache  # Delete Turbopack caches, see docs/build-und-toolchain.md
npm run test:ios     # Swift tests of the iOS app (Mac with Xcode)
npm run build:ios    # iOS debug build for the simulator
npm run tfvars:dev   # Fetch deploy variables for terraform from the running service
npm run tfvars:prod  # same for prod (see "Deployment")
NO_COLOR=1 npm run test  # Run tests without ANSI colors (easier to parse output)
```

**After completing a feature or bugfix, run the checks individually (not `npm run check`) so the source of any error is easier to spot:**

```bash
npm run typecheck      # TypeScript type check
npx eslint             # Lint
npx vitest run         # Tests
npx next build         # Production build
```

Run them in order and fix errors before moving on to the next step. Only run `npm run check` when you want a single combined pass.

**IMPORTANT: TypeScript errors must NEVER be ignored.** Even if an error seems pre-existing, it must be investigated and fixed before committing. No commit with TSC errors.

The type check runs on **TypeScript 7** while the `typescript` package deliberately stays on 6.x;
the Turbopack cache is never compacted and grows with every build; the Android build
needs **JDK 21**. Reasons and details:
[docs/build-und-toolchain.md](docs/build-und-toolchain.md).

Data import scripts (require `GOOGLE_APPLICATION_CREDENTIALS` env var):

```bash
npm run extract <har-file> <prefix>   # Parse HAR files from Burgenland GIS
npm run import <type> <csv-file>      # Import CSV to Firestore
npm run clusterHydrants               # Generate geohashed clusters
npm run updateClusters                # Update cluster data in Firestore
npm run terrainCalibrate              # Offset grid EVRF2000 → müA, see docs/hoehenmodell.md
npm run terrainImport                 # Build terrain tiles from the BEV ALS DGM and upload them
```

## Git Worktrees

Use `.worktrees/` directory for git worktrees (project-local, hidden).

Set up a worktree with the script, not with a bare `git worktree add`:

```bash
npm run worktree -- <branch>              # e.g. fix/123-short-description
npm run worktree -- <branch> --base main  # other base (default: origin/main)
npm run worktree -- <branch> --no-install # skip npm install
```

[scripts/setupWorktree.mjs](scripts/setupWorktree.mjs) creates `.worktrees/<branch with - instead of />`
(an existing local or remote branch is checked out as is), copies the gitignored local files
from the main checkout — `.env.local`, `.env`, `.envrc` (plus `direnv allow`), `.firebaserc`,
`certificates/` for `npm run dev:https`, the service account files under `config/` and
`capacitor/android/local.properties` — and runs `npm install --ignore-scripts`. Run on an
existing worktree folder, it only copies the files that are still missing. New local files
that every worktree needs go into `LOCAL_FILES` in the script.

## Git Workflow

`next-env.d.ts` is gitignored — Next.js regenerates it on every `dev`/`build` and there's no need to stage or reset it.

**Important:** `gh push` does not exist. Always use `git push` to push.

### Working on GitHub Issues

When work on an issue is requested (e.g. "work on #123", "fix #123"), the flow from the
skill `github-issue-workflow` applies by default — take over the issue, create a worktree,
implement, run the checks, open a PR, remove the worktree — without asking back, unless
something else is explicitly requested.

### Plan and Spec Documents (Superpowers)

All Markdown files under `docs/superpowers/` are **gitignored**
(`.gitignore`: `/docs/superpowers/**/*.md`) and are **not committed**. This applies in particular to:

- `docs/superpowers/plans/` — implementation plans (Superpowers `writing-plans` / `executing-plans`)
- `docs/superpowers/specs/` — design/spec documents (Superpowers `brainstorming`)

New plans and specs therefore always go into `docs/superpowers/plans/` or `docs/superpowers/specs/` —
they stay purely local working documents. They must not be staged or forced with `git add -f`
and are not part of PR change lists.

The older directory `docs/plans/` is still versioned (historical plans/designs).
Do not put new documents there.

### Conventional Commits

All commit messages must follow the [Conventional Commits](https://www.conventionalcommits.org/) format
and are **always in English** — subject and body, never German:

```text
<type>[optional scope]: <description>
```

Types:

- `feat:` — new feature (→ minor release)
- `fix:` — bugfix (→ patch release)
- `chore:` — maintenance, dependencies, CI (no release)
- `docs:` — documentation
- `refactor:` — refactoring without functional change
- `test:` — adding/changing tests
- `perf:` — performance improvement
- `ci:` — CI/CD changes

Breaking changes are marked with `!` after the type or with `BREAKING CHANGE:` in the body (→ major release):

```text
feat!: new auth system replaces the previous login
```

### Pull Requests

PR title in Conventional Commit format and in English (it becomes the commit message on
`main` when squash-merging), description in German, label by commit type,
assignee `r00tat`, `Closes #<issue>` in the body. Template and details:
skill `github-issue-workflow`.

### Releases

Semantic Versioning, tag format `v<major>.<minor>.<patch>`, description in German (it is
read by the users) following the categories from `.github/release.yml`. Flow and template:
[docs/releases.md](docs/releases.md).

## Deployment

Rollouts happen with `tofu apply` via [terraform/](terraform/), **not** with
`gcloud run deploy`; a manual `gcloud run services update-traffic` is not a rollback but
drift. A push to main deploys dev, a release tag deploys prod — PRs are not deployed.
Rolling out a branch, rollback, traffic tags, revision fingerprint and
project base: [docs/deployment.md](docs/deployment.md).

## Testing (TDD)

**For all new features, write tests first before writing implementation code.** Follow test-driven development:

1. Write failing tests that define the expected behavior
2. Run `npm run test` to confirm the tests fail
3. Implement the feature code to make the tests pass
4. Run `npm run test` again to confirm all tests pass

Tests use **Vitest** with `@testing-library/react` and `@testing-library/jest-dom`. Place test files **directly next to** the source file they test using the `*.test.ts` / `*.test.tsx` naming convention (e.g., `utils.ts` → `utils.test.ts` in the same directory). Do **not** use `__tests__/` folders.

## Language

**Everything technical is in English, never German:** code and identifiers (functions,
variables, constants, parameters, types, interfaces, components, hooks, file names of new
modules), comments in code (including JSDoc), test descriptions, scripts, commit messages,
PR titles and the rules in this file and in `.claude/`.

**German stays only where users read it:**

- UI texts in `messages/de.json` (and domain terms stored as data)
- Log and error messages a user has to understand
- The background documentation under `docs/` and `content/docs/`
- PR descriptions and release notes

```ts
// Right:
export function findSimilar(devices: AtemschutzGeraet[], raw: string) { … }
const SCAN_CONFIRMATIONS = 3;

// Wrong:
export function findAehnlich(geraete: AtemschutzGeraet[], raw: string) { … }
const SCAN_BESTAETIGUNGEN = 3;
```

Exceptions:

- **Persisted field names** in Firestore (`inventarNr`, `flaschenNummer`,
  `atemschutzTrupp`) and message keys stay as they are. Renaming them
  is a data migration, not a matter of style.
- **Existing code with German names or comments** is not rewritten in passing. Whoever
  works in it writes new identifiers and comments in English; renaming or translating
  the existing code belongs in its own `refactor:` commit.
- A domain term without a good English equivalent may appear as part of a name
  if the data model already uses it (`truppKey`, `geraetId`).

## Tech Stack

- **Next.js 16** with App Router (not Pages Router)
- **React 19** + **TypeScript**
- **Material-UI (MUI)** for components
- **Leaflet** + **React Leaflet** for maps
- **Firebase**: Firestore (database), Storage (files), Auth, Cloud Messaging
- **NextAuth.js** for session management
- **Serwist** for PWA/service worker

## MUI Guidelines

**Tooltip + disabled button:** MUI Tooltip needs events from its child element. A `disabled` Button/IconButton/Fab fires no events. Therefore a `<span>` wrapper must be placed around the disabled element:

```tsx
// Right:
<Tooltip title="Hilfe">
  <span>
    <IconButton disabled={isLoading}>
      <HelpIcon />
    </IconButton>
  </span>
</Tooltip>

// Wrong (causes an MUI warning):
<Tooltip title="Hilfe">
  <IconButton disabled={isLoading}>
    <HelpIcon />
  </IconButton>
</Tooltip>
```

This applies to all button variants (`Button`, `IconButton`, `Fab`) inside a `Tooltip`.

**Chip (and any `div`) in Typography:** `Typography` renders a block element per
variant — `body1`/`body2` a `<p>`. A `Chip` inside it is a `<div>` in
a `<p>`, i.e. invalid HTML, and React warns at runtime with
"cannot be a descendant of". Therefore set `component="div"`:

```tsx
// Right:
<Typography variant="body2" component="div">
  1,5 bar je 100 m
  <Chip size="small" label="abgeleitet" />
</Typography>

// Wrong (hydration warning):
<Typography variant="body2">
  1,5 bar je 100 m
  <Chip size="small" label="abgeleitet" />
</Typography>
```

## Architecture

### Directory Structure

- `src/app/` - Next.js App Router pages and API routes
- `src/components/` - React components organized by feature (Map/, firebase/, providers/, pages/, FirecallItems/, Kostenersatz/)
- `src/hooks/` - Custom React hooks (34 hooks for Firebase, map editing, positioning, etc.)
- `src/common/` - Shared utilities and type definitions
- `src/server/` - Server-side utilities (Firebase admin, data import/export)
- `src/worker/` - Service worker with FCM integration
- `firebase/` - Firestore rules and indexes (separate dev/prod environments)

### Server Actions vs API Routes

Prefer Next.js Server Actions (`'use server'`) over API route handlers (`src/app/api/`) for data mutations and server-side operations. Server Actions provide better type safety, simpler client integration, and reduce boilerplate compared to manually creating API endpoints.

**All server actions must be protected** with the appropriate auth guard from `src/app/auth.ts`:

- `actionAdminRequired()` — admin-only operations (user management, system config)
- `actionPermissionRequired(groupId, perm)` — a permission within *one* group, e.g. `'gruppe.manage'` (group settings), `'fahrtenbuch.manage'`, `'geraete.manage'`, `'personal.manage'`, `'bekleidung.read'`/`'bekleidung.manage'`, `'kostenersatz.use'`. Always check the permission of the task, never a role. Catalog in `src/common/permissions.ts`; see [docs/berechtigungen.md](docs/berechtigungen.md)
- `actionGroupMemberRequired(groupId)` — any member of the group (or global admin)
- `actionUserRequired()` — any authorized/logged-in user
- `actionUserAuthorizedForFirecall(firecallId)` — user authorized for a specific firecall (member or guest)
- `actionFirecallPermissionRequired(firecallId, perm)` — a permission in the *firecall's* group (e.g. Kostenersatz at an operation); guests never pass

In client components use `useCan(groupId, perm)` / `useCanAny(perm)` from `src/hooks/usePermissions.ts`. Roles and their derived fields on the user document are written **only** through `writeUserRoles()` (`src/server/auth/userRoles.ts`).

If the action belongs to a module a group can switch off, pass the module as the last guard parameter, e.g. `actionPermissionRequired(groupId, 'geraete.manage', 'geraete')`; `src/server/groups/featureCoverage.test.ts` requires a decision for every new action file and API route. See [docs/gruppen-funktionen.md](docs/gruppen-funktionen.md).

Call the guard at the top of every server action before any logic. For API routes (legacy), use `adminRequired(req)` from `src/server/auth/adminRequired.ts` instead.

### Key Patterns

**Context Providers** (in `src/components/providers/`): FirecallProvider, FirecallLayerProvider, MapEditorProvider wrap the app for global state.

**Firebase Integration**:

- Client-side Firebase in `src/components/firebase/firebase.ts`
- Server-side Admin SDK in `src/server/firebase/admin.ts`
- Separate dev (`ffndev`) and prod Firebase projects configured via `NEXT_PUBLIC_FIRESTORE_DB`

**Authentication Flow**: Firebase Auth (client) → Firebase ID token → NextAuth Credentials provider (server verification) → Session with authorization flags (`isAuthorized`, `isAdmin`, `groupRoles`, and `groups` derived from it).

**Map Architecture**: `PositionedMap` → `Map` (Leaflet config) → `Clusters` (marker clustering) + layer components in `components/Map/layers/`.

**Service Worker / PWA** (`@serwist/turbopack`): built from `src/worker/index.ts`, served
through a route handler under `/serwist/sw.js`. Whoever reads a `process.env.*` variable there
adds it to `SERVICE_WORKER_ENV_KEYS` ([serviceWorkerDefine.ts](src/server/serviceWorkerDefine.ts))
— otherwise the registration fails completely. Details:
[docs/service-worker-pwa.md](docs/service-worker-pwa.md).

### Firestore Collections

- `call` - Emergency calls/operations (Einsätze); `readOnly` locks the firecall in the Firestore rules, `archive` is the record of the Drive archiving, both only via server action (see [docs/einsatz-archiv.md](docs/einsatz-archiv.md))
- `item` - Items within firecalls (hydrants, vehicles, personnel)
- `livelocation` - Live locations per firecall (`call/{einsatzId}/livelocation/{uid}_{deviceId}`), **one document per device** (see [docs/live-standort.md](docs/live-standort.md))
- `history` - Event history entries
- `layer` - Item grouping per firecall (**not** map layers)
- `mapLayer` - Own WMS/WMTS map layers per firecall (see [docs/eigene-kartenebenen.md](docs/eigene-kartenebenen.md))
- `user` - User profiles with authorization; group roles in `groupRoles` (source) plus derived `groupPerms`/`permsAny` for the Firestore rules, written only via `writeUserRoles()`; home group `homeGroup` as preselection of the group pages and new firecalls, no permission, written only via `writeHomeGroup()` (see [docs/berechtigungen.md](docs/berechtigungen.md))
- `userSettings` - UI settings per user (`userSettings/{uid}`): language `language` (via server action) and menu favorites `menuFavorites` (ordered list of fixed menu item IDs from `src/components/site/drawerItems.tsx`, written in the browser) and the arrangement of the firecall dashboard `firecallDashboard` (see [docs/einsatz-dashboard.md](docs/einsatz-dashboard.md)). Read and written only by the user themselves and admins
- `widgetDevice` - Registration per app installation for the data widgets of the Android app (`widgetDevice/{installationId}`): `uid`, FCM `token`, chosen firecall `firecallId` (breathing apparatus), groups `groups` from the session (commitments), widget types `widgets`. Only the server reads and writes; registered via `registerWidgetDevice` (see [docs/startbildschirm.md](docs/startbildschirm.md))
- `person` - Personnel per group (`groups/{groupId}/person`): name, contact, BlaulichtSMS ID, user accounts (`userIds`), qualifications `kraftfahrer`/`atemschutztraeger`, reserve status `reserve` (not in the selection lists of firecall, Fahrtenbuch, breathing apparatus and filling log, but still a member), rank per BlaulichtSMS qualification `qualifikationRang` and codes only in the Einsatzkarte `zusatzQualifikationen` (such as TEC, they count in the assignment like BlaulichtSMS qualifications; see [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md)). One list for Fahrtenbuch, clothing and breathing apparatus, maintained on `/personal` (see [docs/personal.md](docs/personal.md))
- `blaulichtSmsIncident` - Lock document per firecall from BlaulichtSMS alarms (`{groupId}_{Hauptalarm}` → `firecallId`), so two simultaneous calls of `POST /api/einsatz` do not create a second firecall; only the server writes (see [docs/blaulicht-sms.md](docs/blaulicht-sms.md))
- `clusters6` - Geohashed hydrant clusters
- `risikoobjekt/{id}/dokument`, `gefahrobjekt/{id}/dokument` - Documents for a risk object or endangered object (file in Storage under `{art}/{id}/`) with page text and detector index; read only by members of the groups in `groups` on the object (and admins), created with `risikoobjekte.manage` in one of these groups, otherwise server actions (see [docs/objektplaene.md](docs/objektplaene.md))
- `bugReport` - In-app bug reports & feature requests (see below)
- `appConfig` - App-wide configuration (among others document `bugReport` with recipient e-mails, `permissionsMigration` with the state of the role migration)
- `atemschutzGeraet` - Breathing apparatus equipment per group (`groups/{groupId}/atemschutzGeraet`, see [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md))
- `atemschutzFuellung` - Filling log per group (`groups/{groupId}/atemschutzFuellung`), with `firecallId` as the firecall link and `zweck` as the occasion. Changed/deleted only by the person who recorded it (Firestore rule) or the group admin (server action), never after billing
- `atemschutzPruefung` - Inspections of the breathing apparatus per group (`groups/{groupId}/atemschutzPruefung`), read by every member, written only by server actions: every member works on an open one (`status: 'open'`), starting and closing need `atemschutz.pruefen`, soft delete via `deleted`; inspection types in `groupConfig/atemschutzPruefarten` (see [docs/atemschutz-pruefungen.md](docs/atemschutz-pruefungen.md))
- `atemschutzRechnung`, `atemschutzEmpfaenger`, `atemschutzConfig` - Billing of cylinder fillings per group, read only with `kostenersatz.use` in the group; **without** sender and bank details, those live in `groupConfig` (see [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md))
- `groups` - Groups; `disabledFeatures` lists the modules the group has switched off (missing = all on), written only via `setGroupFeatureAction` (see [docs/gruppen-funktionen.md](docs/gruppen-funktionen.md))
- `groupConfig` - Master data of a group: sender, bank details and logo (`groups/{groupId}/groupConfig/stammdaten`). Read by Kostenersatz **and** breathing apparatus billing (see [docs/gruppen-stammdaten.md](docs/gruppen-stammdaten.md)); also the crew functions including codes and colors (`groups/{groupId}/groupConfig/crewFunktionen`, see [docs/monitor-einbindung.md](docs/monitor-einbindung.md), "Funktionen der Besatzung") and the assignment rules for the assignment suggestion (`groups/{groupId}/groupConfig/einteilung`, written only by a server action with `personal.manage`, see [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md))
- `kostenersatzConfig` - Mail templates of the Kostenersatz per group (`groups/{groupId}/kostenersatzConfig/email`), read only with `kostenersatz.use` in the group. The calculations on the firecall (`call/{id}/kostenersatz`) require `kostenersatz.use` in the firecall's group, guests never (see [docs/berechtigungen.md](docs/berechtigungen.md))
- `atemschutzTrupp` - Deployments of the breathing apparatus teams per firecall (`call/{firecallId}/atemschutzTrupp`). Carries **both**: the logistics of the staging area and the fields of the breathing apparatus monitoring (`abfragen`, `ueberwachungUids`, `ueberwachungSeit`/`ueberwachungBis` as the period of the time control, `warnungen`, device set) — a team is a team (see [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md))
- `atemschutzAusgabe` - Issue of equipment at the staging area per firecall
- `geraet` - Equipment and stock articles per group (`groups/{groupId}/geraet`, ID = Sybos `ID`), with flag `verbrauchsmaterial`, `mindestbestand` and maintained `bestandGesamt`. Breathing apparatus does **not** live here (see [docs/geraete-lager.md](docs/geraete-lager.md))
- `geraetBestand` - Stock per article and storage location (`groups/{groupId}/geraetBestand`, import identity via `lagerortKey`), with batch split `chargen`
- `geraetBuchung` - Log of every quantity change **and** every change to master data, batches, storage locations, sets and equipment assignments per group (`groups/{groupId}/geraetBuchung`, history, see [docs/geraete-lager.md](docs/geraete-lager.md)). `geraet`, `geraetBestand` and `geraetBuchung` are written only by server actions
- `geraetSet` - Sets for equipment and material per group (`groups/{groupId}/geraetSet`): name, codes, contents, optionally bound to a Sybos set article. Written only by server actions; at a firecall they produce single entries in `geraetEinsatz` with `setZuordnungId` (see [docs/geraete-lager.md](docs/geraete-lager.md), section "Sets")
- `geraetEinsatz` - Assignment and consumption of equipment/material at a firecall (`call/{firecallId}/geraetEinsatz`), written locally; `syncGeraetVerbrauch` reconciles the booking
- `bekleidungArtikel`, `bekleidungStueck`, `bekleidungBestand`, `bekleidungAusgabe`, `bekleidungWaesche` - Clothing management per group (`groups/{groupId}/…`): article types, single items, quantity stock per size and batch, issue history, wash cycles. Read only with the permission `bekleidung.read` in the group (Bekleidungswart, group admin) or as admin; written only by server actions (see [docs/bekleidung.md](docs/bekleidung.md))
- `monitorLink` - Monitor links for the BlaulichtSMS dashboard (`monitorLink/{token}`), token = document ID; only server actions read and write (see [docs/monitor-einbindung.md](docs/monitor-einbindung.md))
- `groupInvitation` - Invitations into a group by mail address or link (`groupInvitation/{token}`), token = document ID; only server actions read and write (see [docs/berechtigungen.md](docs/berechtigungen.md), "Einladungen")
- `firecallArchive`, `firecallArchiveConfig` - Archive record per firecall (stays after deletion) and archive folder per group; only server actions (see [docs/einsatz-archiv.md](docs/einsatz-archiv.md))
- `oauthClients`, `oauthAuthCodes`, `oauthRefreshTokens`, `oauthConsents` - OAuth authorization server of the MCP access, purely server-side (see [docs/mcp-server.md](docs/mcp-server.md))

## Bug Reports / Feedback

In-app bug reports and feature requests land in the Firestore collection `bugReport`
([src/components/bugReport/](src/components/bugReport/)), managed under `/admin/bug-reports`.
**Production reports live in the default database `(default)` of the prod project**, not in
`ffndev`. The reporter sees their reports under `/meine-meldungen` (only status, resolution
`resolution` and comments with `visibility: 'reporter'`). Firestore access only via
`src/server/bugReport/bugReportService.ts`. Querying via the Firebase MCP or the own
MCP server (scopes `bugreport:read`/`bugreport:write`), editing, history and
screenshot capture: [docs/bug-reports.md](docs/bug-reports.md).

## German Terminology

Key domain terms used throughout the codebase:

- **Einsatz/Firecall** - Emergency operation
- **Einsatztagebuch** - Operational diary
- **Geschäftsbuch** - Business logbook
- **Fahrzeuge** - Vehicles
- **Schadstoff** - Hazardous materials
- **Lageführung** - Situation management
- **Hydranten** - Fire hydrants
- **Kostenersatz** - Cost recovery (billing for fire department services per tariff ordinance)
- **Atemschutzsammelplatz (ASSP)** - Breathing apparatus staging area
- **Füllprotokoll** - Cylinder filling log
- **Atemschutztrupp** - Breathing apparatus team (usually three)

## Environment Configuration

Required environment variables (see `.env.local`):

- Firebase config (`NEXT_PUBLIC_FIREBASE_*`)
- `NEXT_PUBLIC_FIRESTORE_DB` - `ffndev` for dev, empty/default for prod
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`
- `PASSKEY_ALLOWED_ORIGINS` (optional) — comma-separated allow list of permitted
  origins; without it `NEXTAUTH_URL` plus localhost apply. See
  [docs/auth-und-origins.md](docs/auth-und-origins.md).
- `CRON_INVOKER_EMAILS` — allow list of the service account addresses that may
  call schedule-driven endpoints (including the calls from Cloud
  Tasks). **Required:** without the variable `cronRequired` rejects every call
  (fail closed). See [docs/auth-und-origins.md](docs/auth-und-origins.md).
- `ATEMSCHUTZ_TASKS_QUEUE`, `ATEMSCHUTZ_TASKS_INVOKER` (optional) — queue path
  and OIDC account for the appointments of the breathing apparatus warnings. Without them nothing
  is scheduled and the network schedule remains; the normal case locally. See
  [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md).
- `CRON_OIDC_AUDIENCE` (optional) — expected audience of the OIDC token. Without
  it `getBaseUrl()` applies. Needed when Cloud Scheduler points to the
  `run.app` URL while the app runs under the custom domain.
- `MCP_OAUTH_SIGNING_KEY` — RSA private key (PKCS#8 PEM) of the
  OAuth authorization server. In the cloud from Secret Manager, locally as an
  environment variable. See [docs/mcp-server.md](docs/mcp-server.md).
- `MCP_WRITE_ENABLED` — enables the writing MCP tools for firecall data. On in
  dev and prod; `"false"` serves as an emergency stop. The bug report tools (admins only) do not depend on it.
- `GEMINI_LIVE_API_KEY` (optional) — API key of the Gemini Developer API from which
  the server action mints the short-lived tokens of the live session. **Not** the
  public browser key, but a separate key restricted exclusively to
  `generativelanguage.googleapis.com`, which Terraform
  creates and writes into Secret Manager itself. Without it the
  voice assistant falls back to the single call — the normal case locally. See
  [docs/ai-sprachassistent.md](docs/ai-sprachassistent.md) and
  [docs/api-keys.md](docs/api-keys.md).
- `NEXT_PUBLIC_FIREBASE_AUTH_PROXY` (optional) — `true` runs the
  Firebase auth handler under the own domain instead of on
  `firebaseapp.com`; needed for the Google login in WebKit browsers. Switchable per device
  with `?authProxy=1`. **Every origin needs a
  redirect URI entry on the OAuth client for this.** See
  [docs/auth-und-origins.md](docs/auth-und-origins.md).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
