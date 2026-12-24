import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PermanentView } from '../../protocol/generated/views';
import { parseCost, parseCostOptions, type ManaColor, type ManaReach } from './autoPay';
import { manaOptions } from './manaOptions';
import { bestPlan, compare, planPayment, rateChoice, type ManaOption, type ManaPlan, type PlanSource } from './manaPlan';

const ELDRAZI = 'Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.';

const CARDS: Record<string, Pick<PermanentView, 'rules' | 'subTypes' | 'cardTypes' | 'tapped'>> = {
  'Tapped Spawn': { rules: ['Sacrifice this creature: Add {C}.'], tapped: true },
  'Tapped Wastes': { rules: ['{T}: Add {C}.'], tapped: true },
  'Tapped Forest': { rules: [], subTypes: ['FOREST'], tapped: true },
  Plains: { rules: [], subTypes: ['PLAINS'] },
  Island: { rules: [], subTypes: ['ISLAND'] },
  'Sacred Foundry': { rules: ['({T}: Add {R} or {W}.)', 'As Sacred Foundry enters, you may pay 2 life.'], subTypes: ['MOUNTAIN', 'PLAINS'] },
  'Azorius Guildgate': { rules: ['{T}: Add {W} or {U}.'] },
  'Dimir Guildgate': { rules: ['{T}: Add {U} or {B}.'] },
  'Raugrin Triome': { rules: [], subTypes: ['ISLAND', 'MOUNTAIN', 'PLAINS'] },
  'Ancient Den': { rules: ['({T}: Add {W}.)'], cardTypes: ['ARTIFACT', 'LAND'] },
  'Llanowar Elves': { rules: ['{T}: Add {G}.'], cardTypes: ['CREATURE'] },
  'Command Tower': { rules: ['{T}: Add one mana of any color in your commander\'s color identity.'] },
  Lith: { rules: ['{T}: Add one mana of any color.'], cardTypes: ['ARTIFACT'] },
  Wastes: { rules: ['{T}: Add {C}.'] },
  Temple: { rules: ['{T}: Add {C}.', `{T}: Add {C}{C}. ${ELDRAZI}`] },
  Fountain: { rules: ['When Radiant Fountain enters, you gain 2 life.', '{T}: Add {C}.'] },
  Grotto: { rules: ['{T}: Add {C}.', '{1}, {T}: Scry 1.'] },
  'Sol Ring': { rules: ['{T}: Add {C}{C}.'] },
  Spawn: { rules: ['Sacrifice this creature: Add {C}.'] },
  // Java's Eldrazi Scion keeps SacrificeSourceCost's own text: "sacrifice {this}"
  'Eldrazi Scion Token': { rules: ['Sacrifice {this}: Add {C}.'], cardTypes: ['CREATURE'] },
  Treasure: { rules: ['{T}, Sacrifice this artifact: Add one mana of any color.'] },
  Forest: { rules: [], subTypes: ['FOREST'] },
  Mountain: { rules: [], subTypes: ['MOUNTAIN'] },
  'Stomping Ground': { rules: ['As Stomping Ground enters, you may pay 2 life.'], subTypes: ['MOUNTAIN', 'FOREST'] },
  'Llanowar Wastes': { rules: ['{T}: Add {C}.', '{T}: Add {B} or {G}. Llanowar Wastes deals 1 damage to you.'] },
};

const REACH: ManaReach = { anyColor: true, painful: true, sacrifice: true };

/** A board of the cards above, Temple's restricted mana paying as `temple` says (null: unknown). */
function board(names: string[], temple: boolean | null = null, reach = REACH): PlanSource[] {
  return names.map((name, index) => ({
    id: `${name}#${index}`,
    options: manaOptions({ name, cardTypes: [], ...CARDS[name] } as unknown as PermanentView, reach, () => temple),
  }));
}

/** "Temple {C}{C}?, Wastes {C}": each tap, its mana, "?" when it is a trial. */
function show(plan: ManaPlan | null): string {
  if (!plan) return "can't pay";
  return plan.map((tap) => `${tap.id.split('#')[0]} ${tap.colors.map((color) => `{${color}}`).join('')}${tap.option.trial ? '?' : ''}`).join(', ');
}

const pay = (cost: string, names: string[], temple: boolean | null = null, keep: Partial<Record<ManaColor, number>> = {}) =>
  show(planPayment(parseCost(cost)!, board(names, temple), keep));

describe('planPayment', () => {
  it.each<[string, string, string[], boolean | null, string]>([
    // restricted mana: Temple is an Eldrazi land, spent on Eldrazi spells and kept otherwise
    ['a non-Eldrazi {1} keeps Temple', '{1}', ['Temple', 'Wastes'], false, 'Wastes {C}'],
    ['an Eldrazi {1} keeps Temple too: it is worth more untapped', '{1}', ['Temple', 'Wastes'], null, 'Wastes {C}'],
    ['an unknown Eldrazi {3}{C} tries Temple first', '{3}{C}', ['Temple', 'Wastes', 'Wastes', 'Wastes'], null, 'Temple {C}{C}?, Wastes {C}, Wastes {C}'],
    ['a known Eldrazi {3}{C} taps Temple for two', '{3}{C}', ['Temple', 'Wastes', 'Wastes', 'Wastes'], true, 'Temple {C}{C}, Wastes {C}, Wastes {C}'],
    ['a {3}{C} Temple can\'t pay for needs it for {C}', '{3}{C}', ['Temple', 'Wastes', 'Wastes', 'Wastes'], false, 'Temple {C}, Wastes {C}, Wastes {C}, Wastes {C}'],
    ['Temple alone for an Eldrazi {1}: {C}{C}, one floats', '{1}', ['Temple'], true, 'Temple {C}{C}'],
    ['Temple alone for anything else: {C}', '{1}', ['Temple'], false, 'Temple {C}'],
    ['Idol of False Gods {2}, Temple unknown: tries Temple alone', '{2}', ['Fountain', 'Grotto', 'Temple'], null, 'Temple {C}{C}?'],
    ['Idol {2}, Temple can\'t pay: two lands, Temple kept', '{2}', ['Fountain', 'Grotto', 'Temple'], false, 'Fountain {C}, Grotto {C}'],
    ['two unknown Temples for {2}: one trial', '{2}', ['Temple', 'Temple'], null, 'Temple {C}{C}?'],
    // the best sources stay untapped
    ['Wastes pays {1} before Sol Ring', '{1}', ['Sol Ring', 'Wastes'], null, 'Wastes {C}'],
    ['Sol Ring alone pays {1}{C} exactly', '{1}{C}', ['Wastes', 'Sol Ring', 'Wastes'], null, 'Sol Ring {C}{C}'],
    ['a plain land before a utility land', '{1}', ['Grotto', 'Fountain'], null, 'Fountain {C}'],
    ['a Forest pays {G} before a dual', '{G}', ['Stomping Ground', 'Forest'], null, 'Forest {G}'],
    ['a dual pays the color nothing else makes', '{R}{G}', ['Forest', 'Stomping Ground', 'Forest'], null, 'Forest {G}, Stomping Ground {R}'],
    ['a painland\'s free {C} before its colors', '{1}{G}', ['Llanowar Wastes', 'Forest'], null, 'Llanowar Wastes {C}, Forest {G}'],
    // sacrifice last
    ['Wastes before sacrificing a Spawn', '{1}', ['Spawn', 'Wastes'], null, 'Wastes {C}'],
    ['a Spawn when nothing else pays, tapped last', '{2}', ['Spawn', 'Wastes'], null, 'Wastes {C}, Spawn {C}'],
    ['a tapped Spawn still sacrifices for mana', '{2}', ['Tapped Spawn', 'Wastes'], null, 'Wastes {C}, Tapped Spawn {C}'],
    ['Echoes of Eternity: two Scions and a Wastes make the {C}{C}{C}', '{3}{C}{C}{C}', ['Wastes', 'Forest', 'Forest', 'Forest', 'Eldrazi Scion Token', 'Eldrazi Scion Token'], null, 'Wastes {C}, Forest {G}, Forest {G}, Forest {G}, Eldrazi Scion Token {C}, Eldrazi Scion Token {C}'],
    ['tapped lands make nothing', '{1}', ['Tapped Wastes', 'Tapped Forest'], null, "can't pay"],
    ['Forest before a Treasure', '{G}', ['Treasure', 'Forest'], null, 'Forest {G}'],
    ['a Treasure for a color nothing else makes', '{R}', ['Treasure', 'Forest'], null, 'Treasure {R}'],
    ['too little mana', '{3}', ['Wastes', 'Wastes'], null, "can't pay"],
    ['no source of the color', '{U}', ['Forest'], null, "can't pay"],
    ['generic from what the colors don\'t need', '{1}{G}', ['Mountain', 'Forest'], null, 'Mountain {R}, Forest {G}'],
    // Hill Giant: a Forest and an Island stay, so both colors are open
    ['the most colors stay open', '{3}{R}', ['Forest', 'Forest', 'Island', 'Island', 'Island', 'Mountain'], null, 'Forest {G}, Island {U}, Island {U}, Mountain {R}'],
    ['a land before a mana creature', '{G}', ['Llanowar Elves', 'Forest'], null, 'Forest {G}'],
    // duals: each makes the color nothing else can
    ['a shockland makes the white', '{1}{R}{W}', ['Sacred Foundry', 'Mountain', 'Forest'], null, 'Sacred Foundry {W}, Mountain {R}, Forest {G}'],
    ['a basic before a shockland', '{R}', ['Sacred Foundry', 'Mountain'], null, 'Mountain {R}'],
    ['a guildgate makes the color the other dual can\'t', '{W}{U}', ['Azorius Guildgate', 'Dimir Guildgate'], null, 'Azorius Guildgate {W}, Dimir Guildgate {U}'],
    ['a triome', '{1}{U}{R}', ['Raugrin Triome', 'Island', 'Plains'], null, 'Raugrin Triome {R}, Island {U}, Plains {W}'],
    ['duals that can\'t cover the colors', '{W}{U}', ['Azorius Guildgate', 'Forest'], null, "can't pay"],
    // sources that add more than one (#235)
    ['two Plains and Sol Ring, Ancient Den kept', '{2}{W}{W}', ['Plains', 'Plains', 'Ancient Den', 'Sol Ring'], null, 'Plains {W}, Plains {W}, Sol Ring {C}{C}'],
    ['both of Sol Ring\'s mana count', '{2}{W}', ['Plains', 'Sol Ring'], null, 'Plains {W}, Sol Ring {C}{C}'],
    ['Sol Ring alone pays a {1} it has to', '{1}', ['Sol Ring'], null, 'Sol Ring {C}{C}'],
    // any color
    ['any color for the color nothing else makes', '{B}', ['Lith', 'Forest'], null, 'Lith {B}'],
    ['a land before any color', '{1}', ['Lith', 'Forest'], null, 'Forest {G}'],
  ])('%s', (_, cost, names, temple, expected) => {
    expect(pay(cost, names, temple)).toBe(expected);
  });

  it('keeps the colors the rest of the hand needs', () => {
    expect(pay('{1}{G}', ['Forest', 'Mountain', 'Forest'], null, { R: 1 })).toBe('Forest {G}, Forest {G}');
    expect(pay('{1}{G}', ['Forest', 'Mountain', 'Forest'], null, { G: 1 })).toBe('Forest {G}, Mountain {R}');
    // Hill Giant with {U}{U} to cast next
    expect(pay('{3}{R}', ['Forest', 'Forest', 'Island', 'Island', 'Island', 'Mountain'], null, { U: 2 })).toBe('Forest {G}, Forest {G}, Island {U}, Mountain {R}');
    // ...unless the hand wants more than is left
    expect(pay('{2}', ['Forest', 'Island'], null, { G: 1, U: 1 })).toBe('Forest {G}, Island {U}');
  });

  it.each<[string, string, string]>([
    ['Eldrazi Spawn', 'Sacrifice this creature: Add {C}.', 'Eldrazi Spawn Token'],
    ['Java\'s Eldrazi Scion, {this} unreplaced', 'Sacrifice {this}: Add {C}.', 'Eldrazi Scion Token'],
    ['Java\'s Eldrazi Scion, named with " Token"', 'Sacrifice Eldrazi Scion Token: Add {C}.', 'Eldrazi Scion'],
    ['Java\'s Eldrazi Scion, named without " Token"', 'Sacrifice Eldrazi Scion: Add {C}.', 'Eldrazi Scion Token'],
    ['Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.', 'Treasure Token'],
    ['a named Treasure, {this} unreplaced', '{T}, sacrifice {this}: Add one mana of any color.', 'Treasure Token'],
    ['a named Treasure, named', '{T}, Sacrifice Treasure Token: Add one mana of any color.', 'Treasure'],
  ])('reads %s as sacrificing itself', (_, rule, name) => {
    const [option] = manaOptions({ name, rules: [rule], cardTypes: [] } as unknown as PermanentView, REACH, () => true);
    expect(option).toMatchObject({ sacrifices: true, blocked: false });
  });

  it('doesn\'t read sacrificing something else as a sacrifice source', () => {
    // Ashnod's Altar: "Sacrifice a creature: Add {C}{C}."
    const [option] = manaOptions({ name: 'Ashnod\'s Altar', rules: ['Sacrifice a creature: Add {C}{C}.'], cardTypes: [] } as unknown as PermanentView, REACH, () => true);
    expect(option).toMatchObject({ blocked: true });
  });

  it('leaves out what the player hasn\'t allowed', () => {
    expect(planPayment(parseCost('{R}')!, board(['Treasure', 'Llanowar Wastes'], null, {}))).toBeNull();
    expect(planPayment(parseCost('{1}')!, board(['Spawn'], null, { sacrifice: false }))).toBeNull();
    expect(planPayment(parseCost('{R}')!, board(['Command Tower'], null, { anyColor: true }))).toBeNull();
    expect(show(planPayment(parseCost('{R}')!, board(['Command Tower'], null, { anyColor: true, commander: true })))).toBe('Command Tower {R}');
  });

  it('reads hybrid costs the way that leaves the most', () => {
    // Ulalek, Fused Atrocity with four Wastes and an Island: the {U} reading
    const ulalek = bestPlan(parseCostOptions('Pay {C/W}{C/U}{C/B}{C/R}{C/G}')!, board(['Wastes', 'Wastes', 'Wastes', 'Wastes', 'Island']));
    expect(show(ulalek!.plan)).toBe('Wastes {C}, Wastes {C}, Wastes {C}, Wastes {C}, Island {U}');
    // {G/W}{G/W} with a Plains and an any-color source
    expect(show(bestPlan(parseCostOptions('Pay {G/W}{G/W}')!, board(['Plains', 'Lith']))!.plan)).toMatch(/^Plains \{W\}, Lith \{[GW]\}$/);
    // {2/W}: one Plains, not two lands
    expect(show(bestPlan(parseCostOptions('Pay {2/W}')!, board(['Plains', 'Wastes', 'Wastes']))!.plan)).toBe('Plains {W}');
  });
});

describe('planPayment on random boards', () => {
  const unit = fc.subarray<ManaColor>(['W', 'U', 'B', 'R', 'G', 'C'], { minLength: 1, maxLength: 2 });
  const option = fc.record<ManaOption>({
    ability: fc.constant(''),
    units: fc.array(unit, { minLength: 1, maxLength: 2 }),
    restricted: fc.boolean(),
    trial: fc.constant(false),
    blocked: fc.boolean(),
    rank: fc.constantFrom(0, 0.5, 1, 3),
  }).map((each): ManaOption => ({ ...each, sacrifices: each.rank === 3 }));
  const sources = fc.array(fc.array(option, { minLength: 1, maxLength: 2 }), { maxLength: 6 })
    .map((options) => options.map((each, index) => ({ id: `s${index}`, options: each })));
  const cost = fc.record({
    generic: fc.nat(3),
    colored: fc.record({ G: fc.nat(2), R: fc.nat(1), C: fc.nat(1) }),
  });

  /** The best score of every way to tap `sources`. */
  function exhaustive(owed: Parameters<typeof rateChoice>[0], all: PlanSource[]): number[] | null {
    let best: number[] | null = null;
    const choice = all.map(() => -1);
    const visit = (index: number) => {
      if (index === all.length) {
        const rated = rateChoice(owed, all, choice);
        if (rated && (!best || compare(rated.score, best) > 0)) best = rated.score;
        return;
      }
      for (let pick = -1; pick < all[index].options.length; pick++) {
        if (pick >= 0 && all[index].options[pick].blocked) continue;
        choice[index] = pick;
        visit(index + 1);
      }
      choice[index] = -1;
    };
    visit(0);
    return best;
  }

  it('pays, taps each source once, never for mana that can\'t pay, and finds the best payment there is', () => {
    fc.assert(fc.property(cost, sources, (owed, all) => {
      const plan = planPayment(owed, all);
      const best = exhaustive(owed, all);
      if (!plan) return best === null;
      const ids = plan.map((tap) => tap.id);
      if (new Set(ids).size !== ids.length || plan.some((tap) => tap.option.blocked)) return false;
      const choice = all.map((source) => {
        const tap = plan.find((each) => each.id === source.id);
        return tap ? source.options.indexOf(tap.option) : -1;
      });
      const rated = rateChoice(owed, all, choice);
      return !!rated && !!best && compare(rated.score, best) === 0;
    }), { numRuns: 500 });
  });
});
