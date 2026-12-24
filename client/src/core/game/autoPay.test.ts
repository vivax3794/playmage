import { describe, expect, it } from 'vitest';
import { abilityFor, canAskAbilityChoice, colorChoiceFor, handNeeds, landsPartOf, manaAmount, manaOf, parseCost, parseCostOptions } from './autoPay';

describe('parseCost', () => {
  it('reads generic and colored symbols', () => {
    expect(parseCost('Pay {2}{G}{G} Llanowar Elves')).toEqual({ generic: 2, colored: { G: 2 } });
  });
  it('refuses symbols that need a choice', () => {
    expect(parseCost('Pay {X}{R}')).toBeNull();
    expect(parseCost('Pay {G/W}')).toBeNull();
    expect(parseCost('Pay {B/P}')).toBeNull();
    expect(parseCost('Choose a card')).toBeNull();
  });
});

describe('manaOf', () => {
  it('reads basic land types and simple mana abilities', () => {
    expect(manaOf({ subTypes: ['FOREST'] })).toEqual(['G']);
    expect(manaOf({ rules: ['{T}: Add {C}.'] })).toEqual(['C']);
    expect(manaOf({ rules: ['{T}: Add {R}.'], cardTypes: ['CREATURE'] })).toEqual(['R']);
  });
  it('reads dual and tri lands as their colors', () => {
    expect(manaOf({ rules: ['{T}: Add {W} or {U}.'] })).toEqual(['W', 'U']);
    // a shockland: basic land types and the reminder text
    expect(manaOf({ subTypes: ['MOUNTAIN', 'PLAINS'], rules: ['({T}: Add {R} or {W}.)', 'As Sacred Foundry enters, you may pay 2 life. If you don\'t, it enters tapped.'] })).toEqual(['W', 'R']);
    expect(manaOf({ subTypes: ['ISLAND', 'MOUNTAIN', 'PLAINS'] })).toEqual(['W', 'U', 'R']);
  });
  it('leaves choices with a price, any color, and unreadable sources to the player while keeping painless abilities', () => {
    expect(manaOf({ rules: ['{T}: Add {C}.', '{T}: Add {W} or {U}. Adarkar Wastes deals 1 damage to you.'] })).toEqual(['C']);
    expect(manaOf({ rules: ['{T}: Add {G}.', '{T}, Pay 1 life: Add {B}.'] })).toEqual(['G']);
    expect(manaOf({ rules: ['{T}, Pay 1 life: Add {B}.'] })).toBeNull();
    expect(manaOf({ rules: ['{T}: Add one mana of any color.'] })).toBeNull();
    expect(manaOf({ rules: ['Flying'] })).toBeUndefined();
  });
  it('reads any-color and painful sources only when allowed', () => {
    const tower = { rules: ['{T}: Add one mana of any color in your commander\'s color identity.'] };
    const signet = { rules: ['{T}: Add one mana of any color.'] };
    const painland = { rules: ['{T}: Add {C}.', '{T}: Add {W} or {U}. Adarkar Wastes deals 1 damage to you.'] };
    const confluence = { rules: ['{T}, Pay 1 life: Add one mana of any color.'] };
    const cityOfBrass = { rules: ['Whenever City of Brass becomes tapped, it deals 1 damage to you.', '{T}: Add one mana of any color.'] };
    expect(manaOf(signet, { anyColor: true })).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(manaOf(tower, { anyColor: true })).toBeNull();
    expect(manaOf(tower, { anyColor: true, commander: true })).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(manaOf(painland, { anyColor: true })).toEqual(['C']);
    expect(manaOf(painland, { painful: true })).toEqual(['W', 'U', 'C']);
    expect(manaOf(confluence, { anyColor: true, painful: true })).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(manaOf(cityOfBrass, { anyColor: true })).toBeNull();
    expect(manaOf({ rules: ['{T}: Add one mana of any color. Spend this mana only to cast creature spells.'] }, { anyColor: true })).toBeNull();
  });
  it('reads Sol Ring as two colorless mana', () => {
    expect(manaOf({ rules: ['{T}: Add {C}{C}.'], cardTypes: ['ARTIFACT'] })).toEqual(['C']);
    expect(manaAmount({ rules: ['{T}: Add {C}{C}.'], cardTypes: ['ARTIFACT'] })).toBe(2);
    expect(manaAmount({ rules: ['{T}: Add {W} or {U}.'] })).toBe(1);
    expect(manaAmount({ subTypes: ['PLAINS'] })).toBe(1);
    // Eldrazi Temple: one of its abilities adds only one
    expect(manaAmount({ rules: ['{T}: Add {C}.', '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.'] })).toBe(1);
  });
});

describe('handNeeds', () => {
  it('ignores hand cards the leftover mana could not cast anyway', () => {
    expect(handNeeds(['{G}', '{2}{U}{U}', '{4}'], 2)).toEqual({ G: 1 });
  });
});

describe('the server\'s questions', () => {
  it('picks the ability adding the planned color', () => {
    const choices = [{ id: 'r', text: '{T}: Add {R}.' }, { id: 'w', text: '{T}: Add {W}.' }];
    expect(abilityFor(choices, 'W')).toBe('w');
    expect(abilityFor(choices, 'G')).toBeNull();
  });
  it('answers the ability and color questions of any-color sources', () => {
    const choices = [{ id: 'c', text: '{T}: Add {C}.' }, { id: 'any', text: '{T}: Add one mana of any color.' }];
    expect(abilityFor(choices, 'B')).toBe('any');
    expect(abilityFor(choices, 'C')).toBe('c');
    expect(colorChoiceFor(['White', 'Blue', 'Black', 'Red', 'Green'], 'R')).toBe('Red');
    expect(colorChoiceFor(['White'], 'R')).toBeNull();
  });
  it('expects a question from a source with two abilities making the same mana', () => {
    expect(canAskAbilityChoice({ rules: ['{T}: Add {C}.', '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells.'] })).toBe(true);
    expect(canAskAbilityChoice({ rules: ['{T}: Add {C}.'] })).toBe(false);
  });
});

describe('landsPartOf', () => {
  const payers = { graveyard: 3, creatures: 1, artifacts: 0 };
  it('delve: lands pay the colors and the generic the graveyard cannot cover', () => {
    expect(landsPartOf({ generic: 4, colored: { B: 1 } }, 'Delve', payers)).toEqual({ generic: 1, colored: { B: 1 } });
    expect(landsPartOf({ generic: 2, colored: { U: 1 } }, 'Delve', payers)).toEqual({ generic: 0, colored: { U: 1 } });
  });

  it('nothing for lands when the special payment can cover it all', () => {
    expect(landsPartOf({ generic: 3, colored: {} }, 'Delve', payers)).toBeNull();
    expect(landsPartOf({ generic: 1, colored: {} }, 'Convoke', payers)).toBeNull();
  });

  it('improvise counts artifacts; an unknown special leaves all generic mana to the player', () => {
    expect(landsPartOf({ generic: 2, colored: { R: 1 } }, 'Improvise', payers)).toEqual({ generic: 2, colored: { R: 1 } });
    expect(landsPartOf({ generic: 5, colored: { G: 1 } }, 'Special payment', payers)).toEqual({ generic: 0, colored: { G: 1 } });
  });
});

describe('parseCostOptions', () => {
  it('reads hybrid, twobrid and Phyrexian symbols, least mana first', () => {
    expect(parseCostOptions('Pay {W/U}{1}')).toEqual([{ generic: 1, colored: { W: 1 } }, { generic: 1, colored: { U: 1 } }]);
    expect(parseCostOptions('Pay {2/W}')).toEqual([{ generic: 0, colored: { W: 1 } }, { generic: 2, colored: {} }]);
    expect(parseCostOptions('Pay {B/P}{B/P}')).toEqual([{ generic: 0, colored: { B: 2 } }]);
    expect(parseCostOptions('Pay {G/U/P}')).toEqual([{ generic: 0, colored: { G: 1 } }, { generic: 0, colored: { U: 1 } }]);
    expect(parseCostOptions('Pay {C/U}{C/G}')).toEqual([
      { generic: 0, colored: { U: 1, G: 1 } }, { generic: 0, colored: { U: 1, C: 1 } },
      { generic: 0, colored: { C: 1, G: 1 } }, { generic: 0, colored: { C: 2 } },
    ]);
  });
  it('still refuses X and snow, and hybrid when not asked to read it', () => {
    expect(parseCostOptions('Pay {X}{R}')).toBeNull();
    expect(parseCostOptions('Pay {S}')).toBeNull();
    expect(parseCostOptions('Pay {W/U}', false)).toBeNull();
  });
});
