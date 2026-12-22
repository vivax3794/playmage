import { describe, expect, it } from 'vitest';
import type { CardView, PermanentView } from '../../protocol/generated/views';
import type { ScenarioCaptures } from '../headless/scenarioRunner';
import battleCaptures from '../../app/dev/captures/battle.json';
import { cardChanges, changedFrom, printedBase } from './cardChanges';

/** Invasion of Zendikar as the Java server sent it (core/headless/boardScenarios.ts). */
const battle = battleCaptures as unknown as ScenarioCaptures;

const NIGHTHAWK = {
  name: 'Vampire Nighthawk',
  cardTypes: ['CREATURE'],
  subTypes: ['VAMPIRE', 'SHAMAN'],
  power: '2',
  toughness: '3',
  rules: ['Flying', 'Deathtouch <i>(Any amount of damage this deals to a creature is enough to destroy it.)</i>', 'Lifelink'],
} as unknown as CardView;

describe('cardChanges', () => {
  it('marks what a Frog lost: its abilities, its subtypes and its size', () => {
    const frog = { ...NIGHTHAWK, subTypes: ['FROG'], power: '1', toughness: '1', rules: [] } as unknown as CardView;
    const changes = cardChanges(frog, NIGHTHAWK);
    expect(changes.lines.map((line) => [line.text.split(' ')[0], line.change])).toEqual([['Flying', 'lost'], ['Deathtouch', 'lost'], ['Lifelink', 'lost']]);
    expect(changes.types.right).toEqual([{ text: 'Vampire', change: 'lost' }, { text: 'Shaman', change: 'lost' }, { text: 'Frog', change: 'gained' }]);
    expect(changes.types.left).toEqual([{ text: 'Creature', change: 'same' }]);
    expect([changes.power, changes.toughness]).toEqual(['down', 'down']);
  });

  it('keeps printed lines in place and marks granted ones where they appear', () => {
    const geared = { ...NIGHTHAWK, power: '4', rules: ['Flying', 'Deathtouch', 'Lifelink', 'Trample', 'Equipped creature gets +2/+0.'] } as unknown as CardView;
    const changes = cardChanges(geared, NIGHTHAWK);
    expect(changes.lines.map((line) => line.change)).toEqual(['same', 'same', 'same', 'gained', 'gained']);
    expect(changes.power).toBe('up');
    expect(changes.toughness).toBeNull();
  });

  it('marks types an animated land gained', () => {
    const forest = { name: 'Forest', cardTypes: ['LAND'], superTypes: ['BASIC'], subTypes: ['FOREST'], rules: ['({T}: Add {G}.)'] } as unknown as CardView;
    const animated = { ...forest, cardTypes: ['LAND', 'CREATURE'], subTypes: ['FOREST', 'ELEMENTAL'], power: '3', toughness: '3', rules: ['({T}: Add {G}.)', 'Haste'] } as unknown as CardView;
    const changes = cardChanges(animated, forest);
    expect(changes.types.left.map((word) => `${word.text}:${word.change}`)).toEqual(['Basic:same', 'Land:same', 'Creature:gained']);
    expect(changes.types.right.map((word) => `${word.text}:${word.change}`)).toEqual(['Forest:same', 'Elemental:gained']);
    expect(changes.lines).toEqual([{ text: 'Haste', change: 'gained' }]);
  });

  it('leaves the hints the server appends out of the rules', () => {
    const goaded = { ...NIGHTHAWK, rules: [...(NIGHTHAWK.rules ?? []), '<br/><hintstart/>ICON_REQUIREGoaded by Bob (must attack)'] } as unknown as CardView;
    expect(cardChanges(goaded, NIGHTHAWK).lines.every((line) => line.change === 'same')).toBe(true);
  });

  it('leaves the rules unmarked against a printing without rules', () => {
    const changes = cardChanges(NIGHTHAWK, { ...NIGHTHAWK, rules: undefined } as CardView);
    expect(changes.lines.every((line) => line.change === 'same')).toBe(true);
  });

  it('compares a copy, or a face-down card, with nothing', () => {
    const clone = { ...NIGHTHAWK, copy: true, original: { name: 'Clone' } } as unknown as PermanentView;
    expect(printedBase(clone)).toBeNull();
    expect(printedBase({ ...NIGHTHAWK, original: NIGHTHAWK } as PermanentView)).toBe(NIGHTHAWK);
    expect(printedBase(NIGHTHAWK as PermanentView, NIGHTHAWK)).toBe(NIGHTHAWK);
  });
});

describe('changedFrom', () => {
  const GARRUK = {
    name: 'Garruk Wildspeaker',
    cardTypes: ['PLANESWALKER'],
    superTypes: ['LEGENDARY'],
    subTypes: ['GARRUK'],
    loyalty: '3',
    rules: ['+1: Untap two target lands.', '&minus;1: Create a 3/3 green Beast creature token.'],
  } as unknown as CardView;

  it('gives nothing for a permanent as printed, so the zoom shows its own picture', () => {
    expect(changedFrom({ ...NIGHTHAWK, original: NIGHTHAWK } as PermanentView)).toBeNull();
    expect(changedFrom(NIGHTHAWK as PermanentView, NIGHTHAWK)).toBeNull();
  });

  it('gives nothing when there is no printing to compare with', () => {
    expect(changedFrom(NIGHTHAWK as PermanentView)).toBeNull();
    expect(changedFrom(NIGHTHAWK as PermanentView, null)).toBeNull();
  });

  it('leaves a planeswalker whose loyalty moved as printed', () => {
    expect(changedFrom({ ...GARRUK, loyalty: '5', counters: [{ name: 'loyalty', count: 5 }] } as unknown as PermanentView, GARRUK)).toBeNull();
  });

  it('leaves a battle as printed when the server says who protects it', () => {
    const resolved = battle.captures.at(-1)!.view;
    const siege = resolved.players!.flatMap((player) => Object.values(player.battlefield ?? {}))
      .find((permanent) => (permanent.cardTypes ?? []).includes('BATTLE'))!;
    expect(siege.rules!.some((line) => line.startsWith('Protected by'))).toBe(true);
    expect(changedFrom(siege)).toBeNull();
  });

  it('gives the printing of a changed permanent', () => {
    const frog = { ...NIGHTHAWK, subTypes: ['FROG'], power: '1', toughness: '1', rules: [] } as unknown as PermanentView;
    expect(changedFrom(frog, NIGHTHAWK)).toBe(NIGHTHAWK);
  });
});
