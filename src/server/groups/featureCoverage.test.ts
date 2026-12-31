import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureId } from '../../common/features';

/**
 * Every server action file and API route is either guarded by a module or
 * listed as always on with a reason. A new file fails here until someone
 * decides which group switch it belongs to (docs/gruppen-funktionen.md).
 */
const GUARDED: Record<string, FeatureId> = {
  'src/app/actions/aiLiveToken.ts': 'ki',
  'src/app/api/chat/route.ts': 'chat',
  'src/app/api/hazmat/route.ts': 'schadstoff',
  'src/app/api/rettungskarten/bild/[variantId]/route.ts': 'rettungskarten',
  'src/app/api/wear/assistant/route.ts': 'ki',
  'src/app/groups/einteilungRulesActions.ts': 'einteilung',
  'src/app/kennzeichen/queryActions.ts': 'kennzeichen',
  'src/app/rettungskarten/rescueActions.ts': 'rettungskarten',
  'src/components/Atemschutz/atemschutzActions.ts': 'atemschutz',
  'src/components/Atemschutz/fuellprotokollActions.ts': 'atemschutz',
  'src/components/Atemschutz/inspectionActions.ts': 'atemschutz',
  'src/components/Atemschutz/rechnungActions.ts': 'atemschutz',
  'src/components/Bekleidung/bekleidungActions.ts': 'bekleidung',
  'src/components/Fahrtenbuch/fahrtenbuchActions.ts': 'fahrtenbuch',
  'src/components/Fahrtenbuch/fahrtenbuchExportActions.ts': 'fahrtenbuch',
  'src/components/Fahrtenbuch/mangelActions.ts': 'fahrtenbuch',
  'src/components/Fahrtenbuch/shareLinkActions.ts': 'fahrtenbuch',
  'src/components/Fahrtenbuch/weeklyReportAdminActions.ts': 'fahrtenbuch',
  'src/components/Geraete/geraeteActions.ts': 'geraete',
  'src/components/homeScreen/zusagenWidgetActions.ts': 'einteilung',
  'src/components/Kostenersatz/kostenersatzEmailAction.ts': 'kostenersatz',
  'src/components/Kostenersatz/updateRecipientAction.ts': 'kostenersatz',
  'src/components/Objektplan/objektplanActions.ts': 'risikoobjekte',
  'src/components/Objektplan/risikoobjektActions.ts': 'risikoobjekte',
};

/** The check sits in a module the route calls. */
const GUARDED_ELSEWHERE: Record<string, [string, FeatureId]> = {
  'src/app/api/kostenersatz/pdf/route.ts': [
    'src/app/api/kostenersatz/pdf/kostenersatzPdfAccess.ts',
    'kostenersatz',
  ],
  'src/app/api/fahrtenbuch/weekly-report/route.ts': [
    'src/components/Fahrtenbuch/sendWeeklyReports.ts',
    'fahrtenbuch',
  ],
  'src/app/api/geraete/ablauf-report/route.ts': [
    'src/components/Geraete/sendAblaufReports.ts',
    'geraete',
  ],
  'src/app/api/mcp/route.ts': ['src/server/mcp/readTools.ts', 'geschaeftsbuch'],
  'src/app/api/widgets/zusagen-tick/route.ts': ['src/server/widgets/zusagenTicks.ts', 'einteilung'],
};

const ACCOUNT = 'account and sign-in';
const ADMIN = 'administration by global admins';
const CORE = 'firecall core or map';
const GROUP = 'group administration, master data of several modules';

const ALWAYS_ON: Record<string, string> = {
  'src/app/actions/account.ts': ACCOUNT,
  'src/app/actions/auth.ts': ACCOUNT,
  'src/app/actions/firecallShareLinks.ts': CORE,
  'src/app/actions/homeGroup.ts': ACCOUNT,
  'src/app/actions/mapCapabilities.ts': CORE,
  'src/app/actions/monitorLinks.ts': GROUP,
  'src/app/actions/monitorSession.ts': CORE,
  'src/app/actions/passkey.ts': ACCOUNT,
  'src/app/actions/userSettings.ts': ACCOUNT,
  'src/app/admin/ClusterItemAdminAction.ts': ADMIN,
  'src/app/admin/PegelstandAdminAction.ts': ADMIN,
  'src/app/admin/adminActions.ts': ADMIN,
  'src/app/admin/berechtigungen/actions.ts': ADMIN,
  'src/app/admin/bug-reports/bugReportAdminActions.ts': ADMIN,
  'src/app/admin/hydrantenCsvImportAction.ts': ADMIN,
  'src/app/admin/mcp/actions.ts': ADMIN,
  'src/app/api/admin-notifications/route.ts': ADMIN,
  'src/app/api/admin/extract-import/route.ts': ADMIN,
  'src/app/api/admin/update-clusters/route.ts': ADMIN,
  'src/app/api/appcheck/route.ts': ACCOUNT,
  'src/app/api/atemschutz/ueberwachung-check/route.ts': 'warnings for running teams never stop',
  'src/app/api/auth/[...nextauth]/route.ts': ACCOUNT,
  'src/app/api/einsatz/[firecallId]/bericht/route.ts': 'reports contain what was recorded',
  'src/app/api/einsatz/[firecallId]/drive/[fileId]/download/route.ts': CORE,
  'src/app/api/einsatz/[firecallId]/drive/[fileId]/thumbnail/route.ts': CORE,
  'src/app/api/einsatz/route.ts': CORE,
  'src/app/api/geojson/route.ts': CORE,
  'src/app/api/hello/route.ts': 'no data',
  'src/app/api/hydranten/route.ts': CORE,
  'src/app/api/oauth/authorize/route.ts': ACCOUNT,
  'src/app/api/oauth/register/route.ts': ACCOUNT,
  'src/app/api/oauth/revoke/route.ts': ACCOUNT,
  'src/app/api/oauth/token/route.ts': ACCOUNT,
  'src/app/api/ping/route.ts': 'no data',
  'src/app/api/places/route.ts': CORE,
  'src/app/api/tts/route.ts': 'reads a given text aloud, touches no group data',
  'src/app/api/users/[uid]/messaging/route.ts': ACCOUNT,
  'src/app/api/users/[uid]/route.ts': ADMIN,
  'src/app/api/users/route.ts': ADMIN,
  'src/app/api/wear/teams/route.ts': 'running teams must stay visible',
  'src/app/api/wear/trupp/route.ts': 'running teams must be brought to an end',
  'src/app/blaulicht-sms/actions.ts': 'alarms are the source of firecalls',
  'src/app/blaulicht-sms/credentialsActions.ts': GROUP,
  'src/app/blaulicht-sms/crewQualificationsAction.ts': CORE,
  'src/app/firebaseAuth.ts': ACCOUNT,
  'src/app/groups/GroupAction.ts': GROUP,
  'src/app/groups/crewFunktionenActions.ts': GROUP,
  'src/app/groups/featureActions.ts': 'the switch itself',
  'src/app/groups/invitationActions.ts': GROUP,
  'src/app/groups/memberRolesActions.ts': GROUP,
  'src/app/groups/serviceAreaActions.ts': GROUP,
  'src/app/groups/stammdatenActions.ts': GROUP,
  'src/app/kennzeichen/configActions.ts': ADMIN,
  'src/app/meine-meldungen/myBugReportsActions.ts': ACCOUNT,
  'src/app/oauth/consent/actions.ts': ACCOUNT,
  'src/app/users/action.ts': ADMIN,
  'src/app/verbundene-anwendungen/actions.ts': ACCOUNT,
  'src/components/Atemschutz/ueberwachungTaskAction.ts': 'warnings for running teams never stop',
  'src/components/Einsatzorte/emailImportAction.ts': CORE,
  'src/components/Fahrtenbuch/stammdatenActions.ts': GROUP,
  'src/components/FirecallItems/elements/connection/foerderung/elevationAction.ts': CORE,
  'src/components/FirecallItems/elements/connection/streetRoutingAction.ts': CORE,
  'src/components/Map/layers/PegelstandAction.ts': CORE,
  'src/components/Map/layers/PowerOutageAction.ts': CORE,
  'src/components/Map/layers/RoadEventsAction.ts': CORE,
  'src/components/archive/archiveActions.ts': CORE,
  'src/components/bugReport/submitBugReportAction.ts': ACCOUNT,
  'src/components/drive/driveConfigActions.ts': CORE,
  'src/components/drive/driveFileActions.ts': CORE,
  'src/components/firebase/lagekarteGisAction.ts': CORE,
  'src/components/homeScreen/widgetDeviceActions.ts': 'registration of a device',
};

const entryPoints = [
  ...globSync('src/**/*.ts').filter(
    (file) => !file.includes('.test.') && /^['"]use server['"]/.test(readFileSync(file, 'utf8')),
  ),
  ...globSync('src/app/api/**/route.{ts,tsx}'),
];

describe('module of every server entry point', () => {
  it('assigns each server action file and API route exactly once', () => {
    const listed = [
      ...Object.keys(GUARDED),
      ...Object.keys(GUARDED_ELSEWHERE),
      ...Object.keys(ALWAYS_ON),
    ];
    expect([...listed].sort()).toEqual([...new Set(entryPoints)].sort());
  });

  it.each([
    ...Object.entries(GUARDED),
    ...Object.values(GUARDED_ELSEWHERE),
  ])('%s checks the module %s', (file, feature) => {
    const code = readFileSync(file, 'utf8');
    expect(code).toMatch(
      new RegExp(
        `(Required|assertGroupFeature|groupHasFeature|GroupHasFeature|ToolFeature|toolIsEnabled|isFeatureEnabled)\\([^;]*'${feature}'`,
      ),
    );
  });
});
