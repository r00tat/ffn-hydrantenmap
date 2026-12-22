'use client';

import { mdiBiohazard } from '@mdi/js';
import Icon from '@mdi/react';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import AirIcon from '@mui/icons-material/Air';
import ApartmentIcon from '@mui/icons-material/Apartment';
import ApiIcon from '@mui/icons-material/Api';
import BadgeIcon from '@mui/icons-material/Badge';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import FireTruckIcon from '@mui/icons-material/FireTruck';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import BiotechIcon from '@mui/icons-material/Biotech';
import BugReportIcon from '@mui/icons-material/BugReport';
import BuildIcon from '@mui/icons-material/Build';
import CarCrashIcon from '@mui/icons-material/CarCrash';
import ChatIcon from '@mui/icons-material/Chat';
import CheckroomIcon from '@mui/icons-material/Checkroom';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DeleteIcon from '@mui/icons-material/Delete';
import DescriptionIcon from '@mui/icons-material/Description';
import FeedbackIcon from '@mui/icons-material/Feedback';
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar';
import EditRoadIcon from '@mui/icons-material/EditRoad';
import FolderSharedIcon from '@mui/icons-material/FolderShared';
import FoundationIcon from '@mui/icons-material/Foundation';
import FloodIcon from '@mui/icons-material/Flood';
import GroupIcon from '@mui/icons-material/Group';
import GroupsIcon from '@mui/icons-material/Groups';
import HandymanIcon from '@mui/icons-material/Handyman';
import HelpCenterIcon from '@mui/icons-material/HelpCenter';
import HelpOutlineIcon from '@mui/icons-material/HelpOutlined';
import HistoryIcon from '@mui/icons-material/History';
import HubIcon from '@mui/icons-material/Hub';
import InfoIcon from '@mui/icons-material/Info';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import LayersIcon from '@mui/icons-material/Layers';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import LoginIcon from '@mui/icons-material/Login';
import MapIcon from '@mui/icons-material/Map';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import UserIcon from '@mui/icons-material/Person';
import PinIcon from '@mui/icons-material/Pin';
import PlaceIcon from '@mui/icons-material/Place';
import PrintIcon from '@mui/icons-material/Print';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import PropaneTankIcon from '@mui/icons-material/PropaneTank';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import GasMeterIcon from '@mui/icons-material/GasMeter';
import SensorsIcon from '@mui/icons-material/Sensors';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import SmsIcon from '@mui/icons-material/Sms';
import StorageIcon from '@mui/icons-material/Storage';
import TimerIcon from '@mui/icons-material/Timer';
import TvIcon from '@mui/icons-material/Tv';
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts';
import WarningIcon from '@mui/icons-material/Warning';
import WaterDropIcon from '@mui/icons-material/WaterDrop';
import WavesIcon from '@mui/icons-material/Waves';
import { useTranslations } from 'next-intl';
import React, { useCallback } from 'react';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useFirecall } from '../../hooks/useFirecall';
import { selectDefaultGroupId } from '../../common/homeGroup';
import { can, memberGroupIds } from '../../common/permissions';
import { useRouteEnabled } from '../../hooks/useFeature';
import { useCan, useCanAny } from '../../hooks/usePermissions';
import { useBugReport } from '../bugReport/BugReportProvider';

/** Ein anklickbarer Menüpunkt — Link oder Aktion. */
export interface DrawerLink {
  /**
   * Feste Kennung des Menüpunkts. Wird als Menü-Favorit gespeichert
   * (`userSettings/{uid}.menuFavorites`) — nie umbenennen.
   */
  id: string;
  text: string;
  icon: React.ReactNode;
  href: string;
  admin?: boolean;
  /**
   * Sichtbar mit `fahrtenbuch.manage` in irgendeiner Gruppe. Nicht über
   * `admin` abbildbar, weil dieses Flag ein Dutzend anderer Einträge steuert.
   */
  fahrtenbuchAdmin?: boolean;
  /** Sichtbar mit `personal.manage` in irgendeiner Gruppe. */
  personalAdmin?: boolean;
  /**
   * Sichtbar mit `gruppe.manage` oder `kostenersatz.use` in irgendeiner
   * Gruppe — Letzteres für den Reiter „Verrechnung" der Atemschutz-Verwaltung.
   */
  atemschutzAdmin?: boolean;
  /** Sichtbar mit `bekleidung.read` in irgendeiner Gruppe. */
  bekleidung?: boolean;
  /** Sichtbar mit `kennzeichen.query` in irgendeiner Gruppe. */
  kennzeichen?: boolean;
  /**
   * Sichtbar mit `kostenersatz.use` in der Gruppe des geladenen Einsatzes —
   * die Berechnungen hängen am Einsatz, und nur dessen Gruppe zählt.
   */
  kostenersatz?: boolean;
  signedInOnly?: boolean;
  /** When set, the link points to /einsatz/[firecallId]/[einsatzSection] */
  einsatzSection?: string;
  /** Seite ohne Einsatz-ID für das Schnellstart-Widget, siehe `launchPathFor`. */
  launchPath?: string;
  /** When set, render as a non-link clickable that invokes this handler. */
  onClick?: () => void;
}

/**
 * Eine Gruppe ist ein reiner Aufklapper ohne eigenes Ziel. Die Übersichtsseiten
 * mancher Gruppen (etwa /schadstoff) bleiben über die URL erreichbar.
 */
export interface DrawerGroup {
  id: string;
  text: string;
  icon: React.ReactNode;
  children: DrawerLink[];
}

/**
 * Alle Menüpunkte samt Sichtbarkeitsprüfung. Von Menü und Profilseite
 * (Menü-Favoriten) gemeinsam genutzt.
 */
export function useDrawerItems(): {
  directItems: DrawerLink[];
  groups: DrawerGroup[];
  isVisible: (item: DrawerLink) => boolean;
} {
  const { isAdmin, isSignedIn, groupRoles, homeGroup } = useFirebaseLogin();
  // Menüpunkte öffnen nur die Oberfläche; die Entscheidung treffen Server
  // Actions und Firestore-Regeln.
  const canFahrtenbuchAdmin = useCanAny('fahrtenbuch.manage');
  const canPersonalAdmin = useCanAny('personal.manage');
  const canGroupAdmin = useCanAny('gruppe.manage');
  const canBillAnyGroup = useCanAny('kostenersatz.use');
  const canInspectAnyGroup = useCanAny('atemschutz.pruefen');
  const canBekleidung = useCanAny('bekleidung.read');
  const canKennzeichen = useCanAny('kennzeichen.query');
  const { id: firecallId, group: firecallGroupId } = useFirecall();
  const canKostenersatz = useCan(firecallGroupId, 'kostenersatz.use');
  const isRouteEnabled = useRouteEnabled();
  const hasFirecall = !!firecallId && firecallId !== 'unknown';
  // „Mitglieder und Rollen" liegt je Gruppe; der Eintrag führt in die erste
  // eigene Gruppe mit `rollen.assign`, dort schaltet die Seite selbst um. Ein
  // Admin ohne Mitgliedschaft erreicht die Ansicht über „Gruppen".
  const rolesGroupId = memberGroupIds({ groupRoles }).find((groupId) =>
    can({ isAdmin, groupRoles }, groupId, 'rollen.assign'),
  );
  // Die Monitor-Links liegen je Gruppe (docs/monitor-einbindung.md); der
  // Eintrag führt in die Heimatgruppe, sonst in die erste Gruppe mit
  // `gruppe.manage`. Weitere Gruppen erreicht man über die Gruppenseite.
  const monitorGroupId = selectDefaultGroupId({
    groupIds: memberGroupIds({ groupRoles }).filter((groupId) =>
      can({ isAdmin, groupRoles }, groupId, 'gruppe.manage'),
    ),
    homeGroup,
  });
  const t = useTranslations('drawer');
  const tGeraete = useTranslations('geraete');
  const tGeraetEinsatz = useTranslations('geraetEinsatz');
  const tBekleidung = useTranslations('bekleidung');
  const bugReport = useBugReport();

  /** Immer ohne Aufklappen erreichbar. */
  const directItems: DrawerLink[] = [
    {
      id: 'map',
      text: t('map'),
      icon: <MapIcon />,
      href: '/',
      einsatzSection: '',
    },
    {
      id: 'details',
      text: t('details'),
      icon: <InfoIcon />,
      href: '/',
      einsatzSection: 'details',
      launchPath: '/details',
    },
    {
      id: 'firecalls',
      text: t('firecalls'),
      icon: <LocalFireDepartmentIcon />,
      // Bewusst ohne `einsatzSection`: Die Liste ist keine Seite eines
      // Einsatzes, die Adresse bleibt `/einsaetze` statt `/einsatz/<id>/einsaetze`.
      // Dafür lädt die Wahl eines Einsatzes die Seite normal.
      href: '/einsaetze',
    },
  ];

  // Reihenfolge der Gruppen: erst was im Einsatz gebraucht wird (Lage,
  // Dokumentation, Atemschutz), dann die Arbeit zwischen den Einsätzen
  // (Fahrzeuge & Ausrüstung), Nachschlagen (Werkzeuge, Schadstoff), Verwaltung
  // der eigenen Feuerwehr, globale Administration und zuletzt das eigene Konto.
  const groups: DrawerGroup[] = [
    {
      id: 'groupSituation',
      text: t('groupSituation'),
      icon: <MyLocationIcon />,
      children: [
        {
          id: 'layers',
          text: t('layers'),
          icon: <LayersIcon />,
          href: '/ebenen',
          einsatzSection: 'ebenen',
        },
        {
          id: 'units',
          text: t('units'),
          icon: <DirectionsCarIcon />,
          href: '/einsatzmittel',
          einsatzSection: 'einsatzmittel',
        },
        {
          // Fahrzeugeinteilung am Tablet in der Halle; der Monitor im
          // BlaulichtSMS-Dashboard zeigt sie an (docs/monitor-einbindung.md).
          id: 'einteilung',
          text: t('einteilung'),
          icon: <AssignmentIndIcon />,
          href: '/einteilung',
          einsatzSection: 'einteilung',
        },
        {
          id: 'locations',
          text: t('locations'),
          icon: <PlaceIcon />,
          href: '/einsatzorte',
          einsatzSection: 'einsatzorte',
        },
        {
          // Neben der Karte und nicht darin: Die Frage „Leitung legen oder
          // pendeln?" kommt vor dem Zeichnen. Die Seite bringt ihre eigene
          // schmale Karte mit.
          id: 'loeschwasserversorgung',
          text: t('loeschwasserversorgung'),
          icon: <WaterDropIcon />,
          href: '/loeschwasserversorgung',
          einsatzSection: 'loeschwasserversorgung',
        },
        {
          // Vor dem Dammbau: Die überflutete Fläche sagt erst, wo überhaupt
          // ein Damm gebraucht wird.
          id: 'hochwasser',
          text: t('hochwasser'),
          icon: <FloodIcon />,
          href: '/hochwasser',
          einsatzSection: 'hochwasser',
        },
        {
          // Wie die Löschwasserversorgung neben der Karte: „Reichen Säcke und
          // Kräfte für diese Strecke?" kommt vor dem Zeichnen der Dammlinie.
          id: 'dammbau',
          text: t('dammbau'),
          icon: <FoundationIcon />,
          href: '/dammbau',
          einsatzSection: 'dammbau',
        },
      ],
    },
    {
      id: 'groupOperationDocs',
      text: t('groupOperationDocs'),
      icon: <DescriptionIcon />,
      children: [
        {
          id: 'diary',
          text: t('diary'),
          icon: <LibraryBooksIcon />,
          href: '/tagebuch',
          einsatzSection: 'tagebuch',
        },
        {
          id: 'geschaeftsbuch',
          text: t('geschaeftsbuch'),
          icon: <MenuBookIcon />,
          href: '/geschaeftsbuch',
          einsatzSection: 'geschaeftsbuch',
        },
        {
          id: 'chat',
          text: t('chat'),
          icon: <ChatIcon />,
          href: '/chat',
          einsatzSection: 'chat',
        },
        {
          id: 'kostenersatz',
          text: t('kostenersatz'),
          icon: <ReceiptLongIcon />,
          href: '/kostenersatz',
          einsatzSection: 'kostenersatz',
          kostenersatz: true,
        },
        {
          // Neben dem Kostenersatz: Was im Einsatz verwendet und verbraucht
          // wurde, gehört zur Dokumentation des Einsatzes. Ohne Einsatz führt
          // der Punkt zur Einsatzwahl — der Lagerbestand hat einen eigenen
          // Punkt unter „Fahrzeuge".
          id: 'geraetEinsatz',
          text: tGeraetEinsatz('menuTitle'),
          icon: <Inventory2Icon />,
          href: '/einsaetze',
          einsatzSection: 'geraete',
          launchPath: '/einsatz-geraete',
        },
        {
          id: 'print',
          text: t('print'),
          icon: <PrintIcon />,
          href: '/print',
          einsatzSection: 'print',
        },
        {
          // Neben „Drucken": dieselbe Gesamtsicht auf den Einsatz, aber als
          // Felder zum Abschreiben in die Einsatzdokumentation von Sybos.
          id: 'sybos',
          text: t('sybos'),
          icon: <AssignmentTurnedInIcon />,
          href: '/sybos',
          einsatzSection: 'sybos',
        },
      ],
    },
    {
      // Alle Atemschutz-Seiten unter einem Punkt — Einsatz, Gerätearbeit und
      // Verwaltung. Wer mit Atemschutz zu tun hat, sucht sie zusammen.
      id: 'groupAtemschutz',
      text: t('groupAtemschutz'),
      icon: <AirIcon />,
      children: [
        {
          // Vor dem Sammelplatz, weil die Zeitkontrolle vor ihm da ist: Sie
          // beginnt mit dem ersten Atemschutztrupp, der Sammelplatz erst bei
          // umfangreicheren Einsätzen (FH-06 5.3.3/5.3.4).
          id: 'atemschutzueberwachung',
          text: t('atemschutzueberwachung'),
          icon: <TimerIcon />,
          href: '/atemschutzueberwachung',
          einsatzSection: 'atemschutzueberwachung',
        },
        {
          id: 'atemschutz',
          text: t('atemschutz'),
          icon: <AirIcon />,
          href: '/atemschutz',
          einsatzSection: 'atemschutz',
        },
        {
          // Das Füllprotokoll ist Gerätearbeit und hängt an keinem Einsatz.
          // Bewusst ohne `einsatzSection` — sonst leitete `resolveHref` bei
          // aktivem Einsatz auf die Einsatzseite um.
          id: 'fuellprotokoll',
          text: t('fuellprotokoll'),
          icon: <PropaneTankIcon />,
          href: '/atemschutz/fuellprotokoll',
        },
        {
          // Like the filling log: device work without a firecall.
          id: 'atemschutzPruefungen',
          text: t('atemschutzPruefungen'),
          icon: <FactCheckIcon />,
          href: '/atemschutz/pruefungen',
        },
        {
          id: 'adminAtemschutz',
          text: t('adminAtemschutz'),
          icon: <BuildIcon />,
          href: '/admin/atemschutz',
          atemschutzAdmin: true,
        },
      ],
    },
    {
      id: 'groupVehicles',
      text: t('groupVehicles'),
      icon: <LocalShippingIcon />,
      children: [
        {
          // Ohne `einsatzSection`: das Fahrtenbuch ist keine Einsatz-Ansicht, es
          // wird auch ohne laufenden Einsatz geführt. Der Weg in die
          // Einsatz-Sammelerfassung führt über den Button auf der
          // Fahrtenbuch-Seite.
          id: 'fahrtenbuch',
          text: t('fahrtenbuch'),
          icon: <EditRoadIcon />,
          href: '/fahrtenbuch',
        },
        {
          // Eigener Menüpunkt und nicht nur ein Button im Fahrtenbuch: Die
          // Mängelliste ist die Arbeitsliste des Fahrzeugverantwortlichen und
          // wird unabhängig vom Erfassen einer Fahrt geöffnet.
          id: 'maengel',
          text: t('maengel'),
          icon: <BuildIcon />,
          href: '/fahrtenbuch/maengel',
        },
        {
          // Neben dem Füllprotokoll: Lager und Bestand sind Gerätearbeit wie
          // dieses und hängen an keinem Einsatz. Für alle Gruppenmitglieder —
          // lesen dürfen alle, pflegen nur Gruppen-Admin und Gerätemeister.
          // Bewusst ohne `einsatzSection`: Die Zuordnung im Einsatz ist ein
          // eigener Abschnitt der Einsatzseite.
          id: 'geraete',
          text: tGeraete('title'),
          icon: <Inventory2Icon />,
          href: '/geraete',
        },
        {
          // Neben den Geräten: Bekleidung ist ebenfalls Lagerarbeit ohne
          // Einsatzbezug. Nur für Bekleidungswart, Gruppen-Admin und Admin —
          // anders als die Geräte lesen einfache Mitglieder hier nichts.
          id: 'bekleidung',
          text: tBekleidung('title'),
          icon: <CheckroomIcon />,
          href: '/bekleidung',
          bekleidung: true,
        },
      ],
    },
    {
      id: 'groupTools',
      text: t('groupTools'),
      icon: <HandymanIcon />,
      children: [
        {
          id: 'blaulichtSms',
          text: t('blaulichtSms'),
          icon: <SmsIcon />,
          href: '/blaulicht-sms',
        },
        {
          id: 'kennzeichen',
          text: t('kennzeichen'),
          icon: <PinIcon />,
          href: '/kennzeichen',
          kennzeichen: true,
        },
        {
          // Eigener Menüpunkt: die Rettungskarte wird auch ohne vorherige
          // Kennzeichenabfrage gebraucht, etwa wenn nur das Fahrzeug vor
          // Augen ist.
          id: 'rettungskarten',
          text: t('rettungskarten'),
          icon: <CarCrashIcon />,
          href: '/rettungskarten',
        },
        {
          // Die Pläne eines Objekts auch ohne Suche auf der Karte — zur
          // Vorbereitung und für Objekte außerhalb des Kartenausschnitts.
          id: 'risikoobjekte',
          text: t('risikoobjekte'),
          icon: <ApartmentIcon />,
          href: '/risikoobjekte',
        },
        { id: 'ai', text: t('ai'), icon: <AutoAwesomeIcon />, href: '/ai' },
      ],
    },
    {
      id: 'hazmat',
      text: t('hazmat'),
      icon: <Icon path={mdiBiohazard} size={1} />,
      children: [
        {
          // Schadstoffdatenbank ist einsatzunabhängig — immer globaler Link.
          // Die einsatz-skopierte URL bleibt direkt erreichbar.
          id: 'hazmatDatabase',
          text: t('hazmatDatabase'),
          icon: <BiotechIcon />,
          href: '/schadstoff/datenbank',
        },
        {
          // Strahlenschutzberechnung ist einsatzunabhängig — immer globaler Link.
          // Die einsatz-skopierte URL bleibt direkt erreichbar.
          id: 'radiationCalculator',
          text: t('radiationCalculator'),
          icon: <WarningIcon />,
          href: '/schadstoff/strahlenschutz',
        },
        {
          id: 'radiationMeasurement',
          text: t('radiationMeasurement'),
          icon: <SensorsIcon />,
          href: '/schadstoff/dosimetrie',
          einsatzSection: 'schadstoff/dosimetrie',
        },
        {
          id: 'gasMeasurement',
          text: t('gasMeasurement'),
          icon: <GasMeterIcon />,
          href: '/schadstoff/gasmessung',
          einsatzSection: 'schadstoff/gasmessung',
        },
        {
          id: 'nuclideIdentification',
          text: t('nuclideIdentification'),
          icon: <ShowChartIcon />,
          href: '/schadstoff/energiespektrum',
          einsatzSection: 'schadstoff/energiespektrum',
        },
      ],
    },
    {
      // Aufgaben der Gruppen-Admins und Fachrollen je Feuerwehr. Getrennt von
      // „Administration", die nur globale Admins sieht.
      id: 'groupManagement',
      text: t('groupManagement'),
      icon: <GroupsIcon />,
      children: [
        ...(rolesGroupId
          ? [
              {
                id: 'memberRoles',
                text: t('memberRoles'),
                icon: <ManageAccountsIcon />,
                href: `/groups/${rolesGroupId}`,
              },
            ]
          : []),
        // Eigenes Recht statt der Fahrtenbuch-Verwaltung: Die Seite prüft
        // `personal.manage` (siehe docs/personal.md).
        {
          id: 'personal',
          text: t('personal'),
          icon: <BadgeIcon />,
          href: '/personal',
          personalAdmin: true,
        },
        // Eigener Menüpunkt, obwohl Teil der Einteilungsregeln: gesucht wird
        // sie bei einer Alarmstufe, nicht beim Personalstand.
        {
          id: 'ausrueckeordnung',
          text: t('ausrueckeordnung'),
          icon: <FireTruckIcon />,
          href: '/ausrueckeordnung',
          personalAdmin: true,
        },
        ...(monitorGroupId
          ? [
              {
                id: 'monitorLinks',
                text: t('monitorLinks'),
                icon: <TvIcon />,
                href: `/groups/${monitorGroupId}/monitor`,
              },
            ]
          : []),
        {
          id: 'adminFahrtenbuch',
          text: t('adminFahrtenbuch'),
          icon: <EditRoadIcon />,
          href: '/admin/fahrtenbuch',
          fahrtenbuchAdmin: true,
        },
      ],
    },
    {
      id: 'admin',
      text: t('admin'),
      icon: <AdminPanelSettingsIcon />,
      children: [
        {
          id: 'users',
          text: t('users'),
          icon: <UserIcon />,
          href: '/users',
          admin: true,
        },
        {
          id: 'groups',
          text: t('groups'),
          icon: <GroupIcon />,
          href: '/groups',
          admin: true,
        },
        {
          id: 'adminPermissions',
          text: t('adminPermissions'),
          icon: <AdminPanelSettingsIcon />,
          href: '/admin/berechtigungen',
          admin: true,
        },
        {
          id: 'adminMcp',
          text: t('adminMcp'),
          icon: <HubIcon />,
          href: '/admin/mcp',
          admin: true,
        },
        {
          id: 'auditLog',
          text: t('auditLog'),
          icon: <HistoryIcon />,
          href: '/auditlog',
          admin: true,
        },
        {
          id: 'adminKostenersatz',
          text: t('adminKostenersatz'),
          icon: <ReceiptLongIcon />,
          href: '/admin/kostenersatz',
          admin: true,
        },
        {
          id: 'adminDrive',
          text: t('adminDrive'),
          icon: <FolderSharedIcon />,
          href: '/admin/drive',
          admin: true,
        },
        {
          id: 'pegelstaende',
          text: t('pegelstaende'),
          icon: <WavesIcon />,
          href: '/admin/pegelstaende',
          admin: true,
        },
        {
          id: 'gisDataPipeline',
          text: t('gisDataPipeline'),
          icon: <StorageIcon />,
          href: '/admin/gis-data',
          admin: true,
        },
        {
          id: 'hydrantClusters',
          text: t('hydrantClusters'),
          icon: <HubIcon />,
          href: '/admin/hydrant-clusters',
          admin: true,
        },
        {
          id: 'hydrantCsvImport',
          text: t('hydrantCsvImport'),
          icon: <CloudUploadIcon />,
          href: '/admin/hydranten-csv-import',
          admin: true,
        },
        {
          id: 'deletedItems',
          text: t('deletedItems'),
          icon: <DeleteIcon />,
          href: '/admin/deleted-items',
          admin: true,
        },
        {
          id: 'bugReports',
          text: t('bugReports'),
          icon: <BugReportIcon />,
          href: '/admin/bug-reports',
          admin: true,
        },
        {
          id: 'adminActions',
          text: t('adminActions'),
          icon: <BuildIcon />,
          href: '/admin/actions',
          admin: true,
        },
      ],
    },
    {
      id: 'groupHelpAccount',
      text: t('groupHelpAccount'),
      icon: <HelpCenterIcon />,
      children: [
        {
          id: 'documentation',
          text: t('documentation'),
          icon: <HelpOutlineIcon />,
          href: '/docs',
        },
        {
          id: 'feedbackBugReport',
          text: t('feedbackBugReport'),
          icon: <BugReportIcon />,
          href: '#',
          onClick: () => bugReport.open(),
        },
        {
          // Die eigenen Bug-Reports samt Bearbeitungsstand.
          id: 'myBugReports',
          text: t('myBugReports'),
          icon: <FeedbackIcon />,
          href: '/meine-meldungen',
          signedInOnly: true,
        },
        {
          id: 'profile',
          text: t('profile'),
          icon: <AccountCircleIcon />,
          href: '/profile',
          signedInOnly: true,
        },
        // Tokens und verbundene Anwendungen gehören zum eigenen Konto und
        // sind kein Admin-Recht — deshalb hier und nicht unter „Administration".
        { id: 'tokens', text: t('tokens'), icon: <ApiIcon />, href: '/tokens' },
        // Jeder autorisierte Benutzer kann eigene Anwendungen verbinden und
        // muss sie auch wieder loswerden.
        {
          id: 'connectedApps',
          text: t('connectedApps'),
          icon: <SmartToyIcon />,
          href: '/verbundene-anwendungen',
          signedInOnly: true,
        },
        {
          // Gilt je Gerät (localStorage), deshalb neben dem Profil und nicht
          // darin — das Profil liegt am Benutzer.
          id: 'hotkeys',
          text: t('hotkeys'),
          icon: <KeyboardIcon />,
          href: '/tastenkuerzel',
        },
        { id: 'about', text: t('about'), icon: <InfoIcon />, href: '/about' },
        { id: 'login', text: t('login'), icon: <LoginIcon />, href: '/login' },
      ],
    },
  ];

  const isVisible = useCallback(
    (item: DrawerLink) =>
      // The module follows from the address, so no item can forget it.
      isRouteEnabled(
        hasFirecall && item.einsatzSection
          ? `/einsatz/${firecallId}/${item.einsatzSection}`
          : (item.launchPath ?? item.href),
      ) &&
      (isAdmin || !item.admin) &&
      (!item.fahrtenbuchAdmin || canFahrtenbuchAdmin) &&
      (!item.personalAdmin || canPersonalAdmin) &&
      (!item.atemschutzAdmin || canGroupAdmin || canBillAnyGroup || canInspectAnyGroup) &&
      (!item.bekleidung || canBekleidung) &&
      (!item.kennzeichen || canKennzeichen) &&
      (!item.kostenersatz || canKostenersatz) &&
      (isSignedIn || !item.signedInOnly),
    [
      isRouteEnabled,
      hasFirecall,
      firecallId,
      isAdmin,
      isSignedIn,
      canFahrtenbuchAdmin,
      canPersonalAdmin,
      canGroupAdmin,
      canBillAnyGroup,
      canInspectAnyGroup,
      canBekleidung,
      canKennzeichen,
      canKostenersatz,
    ],
  );

  return { directItems, groups, isVisible };
}

/**
 * Die Punkte, die Favorit werden können: alle Punkte der Gruppen. Karte,
 * Details und Einsätze stehen ohnehin oben und bekommen keinen Stern.
 */
export function favoritableItemsById(
  groups: DrawerGroup[],
): Map<string, DrawerLink> {
  return new Map(
    groups.flatMap((group) =>
      group.children.map((child) => [child.id, child] as const),
    ),
  );
}
