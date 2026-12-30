import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_TEMPLATES,
  DASHBOARD_TEMPLATE_IDS,
  WIDGET_IDS,
  WIDGET_SIZES,
  addWidget,
  largestSize,
  moveWidget,
  normalizeDashboard,
  removeWidget,
  reorderWidgets,
  resizeWidget,
  toStoredDashboard,
} from './firecallDashboard';

const layout = [
  { id: 'times', size: 'S' as const },
  { id: 'futureWidget', size: 'M' as const },
  { id: 'diary', size: 'M' as const },
  { id: 'crew', size: 'S' as const },
];

describe('templates', () => {
  it('only use known widgets in supported sizes, each once', () => {
    for (const id of DASHBOARD_TEMPLATE_IDS) {
      const widgets = DASHBOARD_TEMPLATES[id];
      expect(new Set(widgets.map((w) => w.id)).size).toBe(widgets.length);
      for (const w of widgets) {
        expect(WIDGET_IDS).toContain(w.id);
        expect(WIDGET_SIZES[w.id as keyof typeof WIDGET_SIZES]).toContain(w.size);
      }
    }
  });
});

describe('normalizeDashboard', () => {
  it('falls back to the standard template', () => {
    for (const value of [undefined, null, 'x', {}, { template: 'gone' }]) {
      expect(normalizeDashboard(value)).toEqual({
        template: 'standard',
        widgets: DASHBOARD_TEMPLATES.standard,
        customized: false,
      });
    }
  });

  it('follows the template while nothing was customized', () => {
    expect(normalizeDashboard({ template: 'scba' })).toEqual({
      template: 'scba',
      widgets: DASHBOARD_TEMPLATES.scba,
      customized: false,
    });
  });

  it('drops garbage and duplicates, repairs sizes and keeps unknown widgets', () => {
    const result = normalizeDashboard({
      template: 'standard',
      widgets: [
        { id: 'times', size: 'L' },
        { id: 'times', size: 'M' },
        { id: 'futureWidget', size: 'M' },
        { id: 'diary' },
        { size: 'M' },
        null,
        'crew',
      ],
    });
    expect(result.customized).toBe(true);
    expect(result.widgets).toEqual([
      { id: 'times', size: 'S' },
      { id: 'futureWidget', size: 'M' },
      { id: 'diary', size: 'S' },
    ]);
  });

  it('accepts an empty dashboard', () => {
    expect(normalizeDashboard({ template: 'standard', widgets: [] }).widgets).toEqual([]);
  });
});

describe('toStoredDashboard', () => {
  it('stores only the template while the layout equals it', () => {
    expect(toStoredDashboard('scba', DASHBOARD_TEMPLATES.scba)).toEqual({ template: 'scba' });
  });
  it('stores the widgets once they differ', () => {
    expect(toStoredDashboard('scba', layout)).toEqual({ template: 'scba', widgets: layout });
  });
});

describe('editing', () => {
  const shown = ['times', 'diary', 'crew'];

  it('moves past hidden widgets', () => {
    expect(moveWidget(layout, 'diary', -1, shown).map((w) => w.id)).toEqual([
      'diary',
      'futureWidget',
      'times',
      'crew',
    ]);
    expect(moveWidget(layout, 'times', -1, shown)).toBe(layout);
  });

  it('takes over a dragged order and keeps hidden widgets in place', () => {
    expect(reorderWidgets(layout, ['crew', 'times', 'diary']).map((w) => w.id)).toEqual([
      'crew',
      'futureWidget',
      'times',
      'diary',
    ]);
  });

  it('changes a size only to a supported one', () => {
    expect(resizeWidget(layout, 'diary', 'L')[2]).toEqual({ id: 'diary', size: 'L' });
    expect(resizeWidget(layout, 'times', 'L')).toBe(layout);
  });

  it('adds at the end once and removes', () => {
    const added = addWidget(layout, 'files');
    expect(added.at(-1)).toEqual({ id: 'files', size: 'S' });
    expect(addWidget(added, 'files')).toBe(added);
    expect(removeWidget(added, 'files')).toEqual(layout);
  });

  it('knows the largest size', () => {
    expect(largestSize('times')).toBe('M');
    expect(largestSize('diary')).toBe('L');
  });
});
