import { describe, expect, it } from 'vitest';
import { FirecallItem } from '../firebase/firestore';
import { collectDiaryContacts } from './diaryContacts';

describe('collectDiaryContacts', () => {
  it('lists roles, recent contacts, units and vehicles without repeating one', () => {
    const items = [
      { type: 'vehicle', name: 'TLF', fw: 'Neusiedl am See' },
      { type: 'vehicle', name: 'RLF', fw: 'Weiden am See' },
      { type: 'tacticalUnit', name: '1. Zug' },
      { type: 'marker', name: 'Brandherd' },
      { type: 'diary', name: 'a', datum: '2026-12-30T10:00:00Z', von: 'Polizei', an: 'LSZ' },
      { type: 'diary', name: 'b', datum: '2026-12-30T11:00:00Z', von: 'tlf', an: 'Bürgermeister' },
    ] as FirecallItem[];
    expect(
      collectDiaryContacts(items, ['Einsatzleiter', 'LSZ'], 'Neusiedl am See'),
    ).toEqual([
      'Einsatzleiter',
      'LSZ',
      'Bürgermeister',
      'tlf',
      'Polizei',
      '1. Zug',
      'RLF Weiden am See',
    ]);
  });
});
