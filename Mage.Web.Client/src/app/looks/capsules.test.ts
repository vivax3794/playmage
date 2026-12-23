import { describe, expect, it } from 'vitest';
import { CAPSULE_ITEMS, capsuleItems } from './capsules';

describe('capsuleItems', () => {
  it('turns a set into its items and its sleeve', () => {
    const items = capsuleItems([{
      id: 'machine',
      kind: 'cardstyle',
      sets: [{
        id: 'tides',
        name: 'Tides',
        es: 'Mareas',
        capsule: '#2c4a8c',
        items: [
          { id: 'tides-bolt', card: 'Lightning Bolt', treatment: 'm15', finish: 'gilded', layers: { fx: true } },
          { id: 'tides-mat', kind: 'playmat', name: 'Tide Mat', dye: '#102030', rarity: 'epic' },
        ],
      }],
    }]);
    expect(items).toEqual([
      expect.objectContaining({ kind: 'cardstyle', id: 'tides-bolt', name: 'Lightning Bolt', es: 'Lightning Bolt', card: 'Lightning Bolt', rarity: 'rare', color: '#2c4a8c', treatment: 'm15', finish: 'gilded', layers: { fx: true }, series: 'tides' }),
      expect.objectContaining({ kind: 'playmat', id: 'tides-mat', name: 'Tide Mat', dye: '#102030', rarity: 'epic', series: 'tides' }),
      { kind: 'sleeve', id: 'set-tides', name: 'Tides', es: 'Mareas', rarity: 'mythic', color: '#2c4a8c', series: 'tides' },
    ]);
    expect(items[1]).not.toHaveProperty('card');
  });

  it('has every bundled machine', () => {
    expect(CAPSULE_ITEMS.filter((item) => item.kind === 'cardstyle')).toHaveLength(250);
    expect(CAPSULE_ITEMS.filter((item) => item.kind === 'sleeve')).toHaveLength(60);
    expect(new Set(CAPSULE_ITEMS.map((item) => `${item.kind}:${item.id}`)).size).toBe(CAPSULE_ITEMS.length);
  });
});
