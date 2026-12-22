import type { InspectionType } from '../common/atemschutzInspection';

/** Small fixed set, so that tests do not depend on the shipped defaults. */
export const TEST_INSPECTION_TYPES: InspectionType[] = [
  {
    id: 'monat',
    name: 'Monatsprüfung',
    intervalMonths: 1,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal', unit: 'bar' },
        { id: 'lungenautomat', label: 'Lungenautomat' },
      ],
      maske: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'dichtheit', label: 'Dichtheit' },
        { id: 'ausatemventil', label: 'Ausatemventil' },
        { id: 'sauberkeit', label: 'Sauberkeit' },
      ],
      flasche: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'fuelldruck', label: 'Fülldruck', unit: 'bar' },
        { id: 'ventil', label: 'Ventil' },
      ],
    },
  },
  {
    id: 'jahr',
    name: 'Jahresprüfung',
    intervalMonths: 12,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit', unit: 'bar' },
        { id: 'mitteldruck', label: 'Mitteldruck', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal', unit: 'bar' },
        { id: 'lungenautomat', label: 'Lungenautomat' },
        { id: 'bebaenderung', label: 'Bebänderung' },
      ],
      maske: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'dichtheit', label: 'Dichtheit', unit: 'mbar' },
        { id: 'ausatemventil', label: 'Ausatemventil' },
        { id: 'sprechmembran', label: 'Sprechmembran' },
        { id: 'sauberkeit', label: 'Sauberkeit' },
      ],
      flasche: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'fuelldruck', label: 'Fülldruck', unit: 'bar' },
        { id: 'ventil', label: 'Ventil' },
        { id: 'gewinde', label: 'Gewinde' },
      ],
    },
  },
  {
    id: 'flaschendruck',
    name: 'Flaschen-Druckprüfung',
    intervalMonths: 60,
    active: true,
    checks: { flasche: [{ id: 'druckpruefung', label: 'Druckprüfung bestanden' }] },
  },
];
