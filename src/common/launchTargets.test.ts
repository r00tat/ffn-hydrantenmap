import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLaunchAction } from './launchAction';
import { LAUNCH_TARGETS } from './launchTargets';

const ANDROID_MAIN = path.resolve(__dirname, '../../capacitor/android/app/src/main');

/** `[id, path]` je Shortcut mit Startpfad, in Dateireihenfolge. */
function shortcutsXmlTargets(): [string, string][] {
  const xml = readFileSync(path.join(ANDROID_MAIN, 'res/xml/shortcuts.xml'), 'utf8');
  const blocks = xml.match(/<shortcut\b[\s\S]*?<\/shortcut>/g) ?? [];
  return blocks.flatMap((block): [string, string][] => {
    const id = block.match(/android:shortcutId="([^"]+)"/)?.[1];
    const startPath = block.match(
      /android:name="at\.ffnd\.einsatzkarte\.START_PATH"\s+android:value="([^"]+)"/,
    )?.[1];
    return id && startPath ? [[id, startPath.replace(/&amp;/g, '&')]] : [];
  });
}

/** `[id, path]` aus `LaunchTarget.kt`, in Dateireihenfolge. */
function kotlinTargets(): [string, string][] {
  const source = readFileSync(
    path.join(ANDROID_MAIN, 'java/at/ffnd/einsatzkarte/homescreen/LaunchTarget.kt'),
    'utf8',
  );
  return [...source.matchAll(/LaunchTarget\(\s*id = "([^"]+)",[\s\S]*?path = "([^"]+)"/g)].map(
    (m): [string, string] => [m[1], m[2]],
  );
}

/** `[id, path]` from the iOS `LaunchCatalog.swift`, in file order. */
function swiftTargets(): [string, string][] {
  const source = readFileSync(
    path.resolve(
      __dirname,
      '../../capacitor/ios/EinsatzkarteKit/Sources/HomeScreenKit/LaunchCatalog.swift',
    ),
    'utf8',
  );
  return [...source.matchAll(/LaunchMenuItem\(\s*id: "([^"]+)",[\s\S]*?path: "([^"]+)"/g)].map(
    (m): [string, string] => [m[1], m[2]],
  );
}

/** `[title, path]` of the quick actions in the iOS `Info.plist`. */
function iosQuickActions(): [string, string][] {
  const plist = readFileSync(
    path.resolve(__dirname, '../../capacitor/ios/App/App/Info.plist'),
    'utf8',
  );
  return [
    ...plist.matchAll(
      /<key>UIApplicationShortcutItemTitle<\/key>\s*<string>([^<]+)<\/string>[\s\S]*?<key>path<\/key>\s*<string>([^<]+)<\/string>/g,
    ),
  ].map((m): [string, string] => [m[1], m[2]]);
}

describe('LAUNCH_TARGETS', () => {
  const expected = LAUNCH_TARGETS.map((t): [string, string] => [t.id, t.path]);

  it('stimmt mit den App-Shortcuts der Android-App überein', () => {
    expect(shortcutsXmlTargets()).toEqual(expected);
  });

  it('stimmt mit den Zielen des Schnellstart-Widgets überein', () => {
    expect(kotlinTargets()).toEqual(expected);
  });

  it('matches the targets of the iOS app', () => {
    expect(swiftTargets()).toEqual(expected);
  });

  it('offers the first four as quick actions on iOS, which shows no more', () => {
    expect(iosQuickActions()).toEqual(
      LAUNCH_TARGETS.slice(0, 4).map((t) => [t.shortName, t.path]),
    );
  });

  it('nennt nur Startaktionen, die die App kennt', () => {
    for (const target of LAUNCH_TARGETS) {
      const query = target.path.split('?')[1];
      if (query) expect(parseLaunchAction(`?${query}`)).toBeDefined();
    }
  });

  it('zeigt die Einstellungen unter den ersten vier App-Shortcuts', () => {
    // Launcher zeigen beim langen Tippen meist nur vier Einträge; die
    // Einstellungen sind der einzige Weg zur Server-URL.
    const xml = readFileSync(path.join(ANDROID_MAIN, 'res/xml/shortcuts.xml'), 'utf8');
    const ids = [...xml.matchAll(/android:shortcutId="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.slice(0, 4)).toContain('settings');
  });

  it('hat eindeutige Kennungen', () => {
    const ids = LAUNCH_TARGETS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
