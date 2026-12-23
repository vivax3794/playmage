import { describe, expect, test } from 'vitest';
import { clothOf, clothStyle, DEFAULT_CLOTH, MAT_CLOTHS, matArtOf, theirClothOf } from './playmats';

describe('playmat cloths', () => {
  test('the default cloth is the app mat', () => {
    expect(DEFAULT_CLOTH.id).toBe('green');
    expect(clothOf('nope')).toBe(DEFAULT_CLOTH);
    expect(clothOf(null)).toBe(DEFAULT_CLOTH);
  });

  test('every cloth sets all seven shades and the dye', () => {
    for (const cloth of MAT_CLOTHS) {
      const style = clothStyle(cloth) as Record<string, string>;
      expect(Object.keys(style).sort()).toEqual(['--mat-400', '--mat-500', '--mat-600', '--mat-700', '--mat-800', '--mat-900', '--mat-950', '--print-dye']);
    }
  });

  test('ids are unique', () => {
    expect(new Set(MAT_CLOTHS.map((cloth) => cloth.id)).size).toBe(MAT_CLOTHS.length);
  });
});

describe("the opponents' half", () => {
  const green = clothOf('green');

  test('the same cloth draws no second half; your own cloth by id counts as the same', () => {
    expect(theirClothOf('same', green)).toBeNull();
    expect(theirClothOf('green', green)).toBeNull();
    expect(theirClothOf('gone', green)).toBeNull();
  });

  test('a shade keeps the dye and darkens every shade', () => {
    const shade = theirClothOf('shade', green)!;
    expect(shade.dye).toBe(green.dye);
    expect(shade.shades[0]).toBe('#050807');
    shade.shades.forEach((hex, index) => expect(Number.parseInt(hex.slice(1), 16)).toBeLessThan(Number.parseInt(green.shades[index].slice(1), 16)));
  });

  test('another cloth is used as it is', () => {
    expect(theirClothOf('navy', green)?.id).toBe('navy');
  });
});

describe('the table art', () => {
  const cover = { name: 'Forest', setCode: 'M21', cardNumber: '274' };
  const card = { name: 'Island', setCode: 'M21', cardNumber: '264' };
  const painted = { ...clothOf('green'), id: 'sand', hasPainting: true };

  test('a painting needs a painted cloth, and falls back to the cover', () => {
    expect(matArtOf('painting', painted, cover, card)).toEqual({ painting: 'sand', card: cover });
    expect(matArtOf('painting', clothOf('green'), cover, card)).toEqual({ card: cover });
  });

  test('a chosen card waits for a card, then wins', () => {
    expect(matArtOf('card', painted, cover, null)).toEqual({ card: cover });
    expect(matArtOf('card', painted, cover, card)).toEqual({ card });
  });

  test('none, or no cover yet, prints nothing', () => {
    expect(matArtOf('none', painted, cover, card)).toBeNull();
    expect(matArtOf('deck', painted, null, card)).toBeNull();
  });
});
