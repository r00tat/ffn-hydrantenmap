import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALWAYS_ON_ROUTES,
  FEATURE_ROUTES,
  isRouteEnabled,
  matchRoute,
  routeFeature,
} from './featureRoutes';
import { FEATURE_IDS, type FeatureGroup } from './features';

const APP_DIR = path.join(process.cwd(), 'src/app');

function pages(): string[] {
  return readdirSync(APP_DIR, { recursive: true, encoding: 'utf8' })
    .filter((f) => path.basename(f) === 'page.tsx')
    .map((f) => {
      const dir = path.dirname(f);
      return dir === '.' ? '/' : `/${dir.split(path.sep).join('/')}`;
    });
}

describe('route catalog', () => {
  it('has a decision for every page', () => {
    const routes = [...Object.keys(FEATURE_ROUTES), ...Object.keys(ALWAYS_ON_ROUTES)];
    const undecided = pages().filter((p) => !p.startsWith('/einsatz/') && !matchRoute(p, routes));
    expect(undecided).toEqual([]);
  });

  it('has a decision for every route of a firecall', () => {
    const own = pages()
      .filter((p) => p.startsWith('/einsatz/[firecallId]/') && !p.includes('[section]'))
      .map((p) => p.replace('[firecallId]', 'abc'));
    expect(own.length).toBeGreaterThan(0);
    for (const page of own) expect(routeFeature(page).features, page).not.toEqual([]);
  });

  it('gives every module at least one page', () => {
    const used = new Set(Object.values(FEATURE_ROUTES).flat());
    expect(FEATURE_IDS.filter((id) => !used.has(id))).toEqual([]);
  });
});

describe('routeFeature', () => {
  it('matches whole segments only', () => {
    expect(routeFeature('/einsaetze').features).toEqual([]);
    expect(routeFeature('/atemschutz/fuellprotokoll').features).toEqual(['atemschutz']);
    expect(routeFeature('/einsatz-geraete')).toEqual({ features: ['geraete'], inFirecall: false });
  });

  it('prefers the longest match', () => {
    expect(routeFeature('/fahrtenbuch/maengel').features).toEqual(['fahrtenbuch', 'atemschutz']);
    expect(routeFeature('/fahrtenbuch/teilen/tok').features).toEqual([]);
    expect(routeFeature('/admin/atemschutz').features).toEqual(['atemschutz']);
    expect(routeFeature('/admin/fahrtenbuch').features).toEqual([]);
  });

  it('reads the group from a vehicle page', () => {
    expect(routeFeature('/fahrtenbuch/ffnd/v1').groupId).toBe('ffnd');
    expect(routeFeature('/fahrtenbuch/%E0%A4%A/v1').groupId).toBe('%E0%A4%A');
    expect(routeFeature('/fahrtenbuch/statistik').groupId).toBeUndefined();
  });

  it('uses the firecall for its sections and routes', () => {
    expect(routeFeature('/einsatz/abc')).toEqual({ features: [], inFirecall: true });
    expect(routeFeature('/einsatz/abc/dammbau').features).toEqual(['hochwasser']);
    expect(routeFeature('/einsatz/abc/kostenersatz/neu').features).toEqual(['kostenersatz']);
    expect(routeFeature('/einsatz/abc/toString').features).toEqual([]);
  });
});

describe('isRouteEnabled', () => {
  const off = {
    id: 'off',
    parentId: 'district',
    disabledFeatures: ['fahrtenbuch', 'chat', 'schadstoff'],
  };
  const district = { id: 'district' };
  const enabled = (path: string, firecallGroup?: FeatureGroup, groups: FeatureGroup[] = []) =>
    isRouteEnabled(routeFeature(path), { firecallGroup, groups });

  it('asks the firecall group inside a firecall', () => {
    expect(enabled('/einsatz/fc/chat', off, [district])).toBe(false);
    expect(enabled('/einsatz/fc/chat', district, [off])).toBe(true);
    expect(enabled('/einsatz/fc/chat', undefined, [off])).toBe(true);
  });

  it('accepts any own group for a page with a group selection', () => {
    expect(enabled('/fahrtenbuch', off, [off, district])).toBe(true);
    expect(enabled('/fahrtenbuch', undefined, [off])).toBe(false);
    expect(enabled('/fahrtenbuch/off/v1', undefined, [off, district])).toBe(false);
    const noAtemschutz = { id: 'ffa', disabledFeatures: ['atemschutz'] };
    expect(enabled('/atemschutz/pruefungen/ffa/p1', undefined, [noAtemschutz, district])).toBe(false);
    expect(enabled('/atemschutz/pruefungen', undefined, [noAtemschutz, district])).toBe(true);
  });

  it('asks the lowest own groups for a tool', () => {
    expect(enabled('/schadstoff', undefined, [off, district])).toBe(false);
    expect(enabled('/schadstoff', undefined, [district])).toBe(true);
  });

  it('never closes the core pages', () => {
    expect(enabled('/tagebuch', off, [off])).toBe(true);
  });
});
