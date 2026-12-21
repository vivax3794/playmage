import type { PermanentView } from '../../protocol/generated/views';

/**
 * Reading costs and mana sources for automatic mana payment, decided on the client: the server asks for mana one
 * source at a time and has no auto-tap for human players. The payment itself is planned in manaPlan.
 */

export type ManaColor = 'W' | 'U' | 'B' | 'R' | 'G' | 'C';

/** Which sources beyond the plain ones auto-pay may tap (Settings: Use any-color mana, Use painful mana). */
export interface ManaReach {
  anyColor?: boolean;
  painful?: boolean;
  /** sources that sacrifice themselves (Treasure, Eldrazi Spawn); Settings: Sacrifice for mana */
  sacrifice?: boolean;
  /** the player has a commander: sources limited to its color identity (Command Tower, Arcane Signet) make mana */
  commander?: boolean;
}

export interface ManaCostParts {
  generic: number;
  colored: Partial<Record<ManaColor, number>>;
}

const COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];
const BASIC_TYPES: Record<string, ManaColor> = { PLAINS: 'W', ISLAND: 'U', SWAMP: 'B', MOUNTAIN: 'R', FOREST: 'G' };

/** The unpaid cost in a payment prompt ("Pay {2}{G}{G}"), or null when it has symbols auto-pay won't decide (X, hybrid, Phyrexian, snow). */
export function parseCost(text: string): ManaCostParts | null {
  const options = parseCostOptions(text, false);
  return options ? options[0] : null;
}

const MAX_COST_OPTIONS = 64;

/**
 * The ways to read a cost, most likely first: with `hybrid`, each hybrid symbol is either of its halves ({W/U}), a
 * twobrid symbol is its color or two generic ({2/W}), a colorless hybrid symbol is its color or {C} ({C/U}), and a
 * Phyrexian symbol is paid with its mana, never with life ({W/P}); otherwise those make the cost unreadable, as X and
 * snow always do. Null when the cost can't be read.
 */
export function parseCostOptions(text: string, hybrid = true): ManaCostParts[] | null {
  const symbols = [...text.matchAll(/\{([^}]+)\}/g)].map((match) => match[1].toUpperCase());
  if (symbols.length === 0) return null;
  let options: ManaCostParts[] = [{ generic: 0, colored: {} }];
  const add = (cost: ManaCostParts, part: ManaColor | number): ManaCostParts =>
    typeof part === 'number' ? { ...cost, generic: cost.generic + part } : { ...cost, colored: { ...cost.colored, [part]: (cost.colored[part] ?? 0) + 1 } };
  for (const symbol of symbols) {
    let parts: (ManaColor | number)[];
    if (/^\d+$/.test(symbol)) parts = [Number(symbol)];
    else if ((COLORS as string[]).includes(symbol)) parts = [symbol as ManaColor];
    else if (hybrid && /^([WUBRG]|2)(\/[WUBRG])?(\/P)?$/.test(symbol) && symbol.includes('/')) {
      const halves = symbol.split('/').filter((half) => half !== 'P');
      // colors before the two generic of a twobrid symbol
      parts = halves.filter((half) => half !== '2').map((half) => half as ManaColor);
      if (halves.includes('2')) parts.push(2);
    } else if (hybrid && /^C\/[WUBRG]$/.test(symbol)) {
      // colorless hybrid ({C/U}): its color or {C}
      parts = [symbol[2] as ManaColor, 'C'];
    } else return null;
    options = options.flatMap((cost) => parts.map((part) => add(cost, part)));
    if (options.length > MAX_COST_OPTIONS) return null;
  }
  // the readings that ask for the least mana first
  return options.sort((a, b) => total(a) - total(b));
}

type ManaPermanent = Pick<PermanentView, 'rules' | 'subTypes' | 'cardTypes'>;

const PAINFUL = /damage to you|you lose \d+ life/i;

/** What a permanent's mana abilities add, and at what price; null when beyond auto-pay, undefined when there are none. */
function readMana(permanent: ManaPermanent): {
  colors: ManaColor[];
  painlessColors: ManaColor[];
  anyColor: boolean;
  painlessAnyColor: boolean;
  painful: boolean;
  identity: boolean;
  amount: number;
  ambiguous: boolean;
} | null | undefined {
  const rules = (permanent.rules ?? []).map((rule) => rule.replace(/<[^>]*>/g, ''));
  const manaRules = rules.filter((rule) => /:\s*Add\b/i.test(rule));
  // two mana abilities that make the same kind of mana: the server can't tell which one autopay meant, so it asks
  const madeBy = manaRules.flatMap((rule) => [...new Set(kindsAdded(rule))]);
  const ambiguous = new Set(madeBy).size < madeBy.length;
  const painlessKinds = new Set<ManaColor>();
  const painfulKinds = new Set<ManaColor>();
  // the least any one of its abilities adds: "{T}: Add {C}{C}" is two, a choice of abilities counts its smallest
  let amount = Number.POSITIVE_INFINITY;
  let anyColor = false;
  let painlessAnyColor = false;
  let tapPainful = false;
  let identity = false;
  for (const rule of rules) {
    // City of Brass: "Whenever City of Brass becomes tapped, it deals 1 damage to you."
    if (/becomes tapped/i.test(rule) && PAINFUL.test(rule)) tapPainful = true;
    // a cost besides tapping: life ("{T}, Pay 1 life: Add {B}") is a price, the rest a choice
    if (/^[^:]*(sacrifice|discard|counter)[^:]*:\s*Add/i.test(rule)) return null;
    const costPainful = /^[^:]*life[^:]*:\s*Add/i.test(rule);
    for (const match of rule.matchAll(/Add ([^.]*)\.?(.*)/gi)) {
      const [, clause, rest] = match;
      const rider = rest.replace(/\)$/, '');
      if (/any type/i.test(clause)) return null;
      const rulePainful = costPainful || PAINFUL.test(rider);
      const target = rulePainful ? painfulKinds : painlessKinds;
      if (/any color|of any/i.test(clause)) {
        // "Spend this mana only to cast creature spells": a restriction auto-pay can't weigh
        if (/\S/.test(rider) && !PAINFUL.test(rider)) return null;
        anyColor = true;
        if (!rulePainful) painlessAnyColor = true;
        amount = 1;
        if (/color identity/i.test(clause)) identity = true;
        for (const color of COLORS.slice(0, 5)) target.add(color);
      }
      const symbols = [...clause.matchAll(/\{([WUBRGC])\}/g)].map((symbol) => symbol[1] as ManaColor);
      // a choice of colors with another rider costs more than mana
      if (!rulePainful && new Set(symbols).size > 1 && /\S/.test(rider)) return null;
      for (const symbol of symbols) target.add(symbol);
      // "Add {C}{C}" makes both; "Add {W} or {U}" one of them
      if (symbols.length > 0) amount = Math.min(amount, new Set(symbols).size === 1 && !/\bor\b/i.test(clause) ? symbols.length : 1);
    }
  }
  for (const type of permanent.subTypes ?? []) {
    const color = BASIC_TYPES[type];
    if (color) {
      painlessKinds.add(color);
      amount = 1;
    }
  }
  if (tapPainful) {
    for (const color of painlessKinds) painfulKinds.add(color);
    painlessKinds.clear();
    painlessAnyColor = false;
  }
  const allKinds = new Set([...painlessKinds, ...painfulKinds]);
  if (allKinds.size === 0) return undefined; // no mana ability we can read
  const painful = tapPainful || painfulKinds.size > 0;
  // colorless next to colors: fine for a painland ({C} free, colors hurt) or an any-color source, not otherwise
  if (allKinds.size > 1 && allKinds.has('C') && !painful && !anyColor) return null;
  return {
    colors: COLORS.filter((color) => allKinds.has(color)),
    painlessColors: COLORS.filter((color) => painlessKinds.has(color)),
    anyColor,
    painlessAnyColor,
    painful,
    identity,
    amount: Number.isFinite(amount) ? amount : 1,
    ambiguous,
  };
}

/** The kinds of mana one "…: Add …" ability can make. */
function kindsAdded(rule: string): ManaColor[] {
  const clause = rule.match(/:\s*Add ([^.]*)/i)?.[1] ?? '';
  if (/any color|of any/i.test(clause)) return COLORS.slice(0, 5);
  return [...clause.matchAll(/\{([WUBRGC])\}/g)].map((symbol) => symbol[1] as ManaColor);
}

/**
 * What a permanent's mana abilities can add, read from its rules text and basic land types: the kinds in a fixed
 * order; null when a choice is beyond auto-pay (a cost or rider, colorless next to colors, and any color or life and
 * damage unless `reach` allows them); undefined when there's no mana ability to read.
 */
export function manaOf(permanent: ManaPermanent, reach: ManaReach = {}): ManaColor[] | null | undefined {
  const mana = readMana(permanent);
  if (!mana) return mana;
  // without a commander, "any color in your commander's color identity" makes nothing
  if (mana.identity && !reach.commander) return null;
  if (!reach.painful) {
    // A painland like Sulfurous Springs still has a free {T}: Add {C} ability that auto-pay can use without damage.
    if (mana.painlessAnyColor && !reach.anyColor) return null;
    if (mana.painful) return mana.painlessColors.length > 0 ? mana.painlessColors : null;
  }
  if (mana.anyColor && !reach.anyColor) return null;
  return mana.colors;
}

/** How much mana one activation of a permanent's mana ability adds (Sol Ring: 2; a choice of abilities, its least). */
export function manaAmount(permanent: ManaPermanent): number {
  return readMana(permanent)?.amount ?? 1;
}

/** Whether tapping this permanent can prompt the server's any-color `chooseChoice` dialog. */
export function canAskColorChoice(permanent: ManaPermanent): boolean {
  return Boolean(readMana(permanent)?.anyColor);
}

/** Whether tapping this permanent can prompt the server's multi-ability `chooseAbility` dialog. */
export function canAskAbilityChoice(permanent: ManaPermanent): boolean {
  const mana = readMana(permanent);
  return Boolean(mana && (mana.colors.length > 1 || mana.ambiguous));
}

/**
 * How many untapped sources of each color to keep for the rest of the hand: for each color, the most of it one card
 * asks for, among the cards still castable with the `spare` sources this payment leaves (cost text as "{1}{G}").
 */
export function handNeeds(costs: string[], spare: number): Partial<Record<ManaColor, number>> {
  const needs: Partial<Record<ManaColor, number>> = {};
  for (const text of costs) {
    const cost = parseCost(text);
    if (!cost) continue;
    const colored = Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0);
    if (colored === 0 || cost.generic + colored > spare) continue;
    for (const color of COLORS) {
      const wanted = cost.colored[color] ?? 0;
      if (wanted > (needs[color] ?? 0)) needs[color] = wanted;
    }
  }
  return needs;
}

const total = (cost: ManaCostParts) => cost.generic + Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0);

/**
 * The ability to answer the server's "which mana ability" question with, when it names exactly one that adds `color`,
 * or else exactly one that adds any color.
 */
export function abilityFor(choices: { id: string; text: string }[], color: ManaColor): string | null {
  const clause = (text: string) => text.match(/Add ([^.]*)/i)?.[1] ?? '';
  const matching = choices.filter((choice) => {
    const added = [...clause(choice.text).matchAll(/\{([WUBRGC])\}/g)].map((symbol) => symbol[1]);
    return added.length > 0 && added.every((symbol) => symbol === color);
  });
  if (matching.length === 1) return matching[0].id;
  const any = color === 'C' ? [] : choices.filter((choice) => /any color|of any/i.test(clause(choice.text)));
  return matching.length === 0 && any.length === 1 ? any[0].id : null;
}

const COLOR_NAMES: Record<ManaColor, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };

/** The answer to the server's "pick a mana color" question for `color`, when it is one of the offered choices. */
export function colorChoiceFor(choices: string[], color: ManaColor): string | null {
  return choices.find((choice) => choice.toLowerCase() === COLOR_NAMES[color].toLowerCase()) ?? null;
}

/** What can pay with a special payment: cards in the graveyard (delve), untapped creatures (convoke) and artifacts (improvise). */
export interface SpecialPayers {
  graveyard: number;
  creatures: number;
  artifacts: number;
}

/**
 * The part of a cost lands should pay when a special payment is offered. Mana abilities come first (the server refuses
 * them once delve, convoke or improvise has paid), so lands pay the colored symbols and whatever generic mana the
 * special payment couldn't cover; the rest of the generic is left for the player to pay with it. Null when lands have
 * nothing to pay.
 */
export function landsPartOf(cost: ManaCostParts, special: string, payers: SpecialPayers): ManaCostParts | null {
  const reach = /delve/i.test(special) ? payers.graveyard
    : /convoke/i.test(special) ? payers.creatures
    : /improvise/i.test(special) ? payers.artifacts
    : cost.generic; // a payment auto-pay doesn't know: leave all the generic mana to the player
  const part = { ...cost, generic: Math.max(0, cost.generic - reach) };
  return total(part) > 0 ? part : null;
}
