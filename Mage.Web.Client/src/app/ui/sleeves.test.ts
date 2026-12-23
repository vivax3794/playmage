import { describe, expect, test } from 'vitest';
import { CLASSIC_BACK, DEFAULT_SLEEVE, RANDOM_SLEEVE, allSleeves, sameSleeve, sleeveBack, sleeveOf, wornSleeve } from './sleeves';

describe('sleeves', () => {
  test('one list holds the dyes, the painted designs, the classic back and the catalog sleeves', () => {
    const all = allSleeves();
    expect(all).toContain('#20302b');
    expect(all).toContain('back-orrery');
    expect(all).toContain('classic');
    expect(all).toContain('set-ukiyo-tides');
    expect(new Set(all).size).toBe(all.length);
  });

  test("a sleeve's back: painted ones need painted art, the classic back and plain dyes don't", () => {
    expect(sleeveBack('back-orrery', true)).toBe('/card-back/orrery.webp');
    expect(sleeveBack('back-orrery', false)).toBeNull();
    expect(sleeveBack('set-ukiyo-tides', true)).toBe('/career-art/sleeve/set-ukiyo-tides.webp');
    expect(sleeveBack('classic', false)).toBe(CLASSIC_BACK);
    expect(sleeveBack('#1f2a44', true)).toBeNull();
    expect(sleeveOf('#1F2A44').color).toBe('#1f2a44');
  });

  test('a deck that stored a catalog sleeve by its dye still wears that sleeve', () => {
    expect(sleeveOf('#2c4a8c')).toEqual(sleeveOf('set-ukiyo-tides'));
  });

  test('unknown ids wear the default, and random picks a steady sleeve per seed', () => {
    expect(sleeveOf('gone')).toEqual(sleeveOf(DEFAULT_SLEEVE));
    expect(sleeveOf(undefined)).toEqual(sleeveOf(DEFAULT_SLEEVE));
    const picked = wornSleeve(RANDOM_SLEEVE, 'game-1|deck');
    expect(allSleeves()).toContain(picked);
    expect(wornSleeve(RANDOM_SLEEVE, 'game-1|deck')).toBe(picked);
    expect(wornSleeve('#20302b', 'game-1|deck')).toBe('#20302b');
  });

  test('sleeves look the same when dye and back match', () => {
    expect(sameSleeve('#2c4a8c', 'set-ukiyo-tides')).toBe(true);
    expect(sameSleeve('back-orrery', 'back-lantern')).toBe(false);
  });
});
