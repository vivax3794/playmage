import type { ManaColor, ManaCostParts } from './autoPay';

/**
 * Auto-pay's plan for a whole mana payment. Each source is tapped for at most one of its mana abilities (an option),
 * and of the payments that pay, the best is the one that leaves the player best off:
 *
 * 0. the fewest sources sacrificed (Treasure, Eldrazi Spawn): their mana is gone for good;
 * 1. the most untapped mana left: the colors the rest of the hand needs, then any unrestricted mana, then restricted
 *    mana ("Spend this mana only…"), so Eldrazi Temple's {C}{C} is spent on an Eldrazi spell and kept otherwise,
 *    then the most colors among them (a Forest and an Island left beat two Islands), then the most on each source
 *    (a Forest pays {G} before a Stomping Ground);
 * 2. then the most mana left floating, unrestricted first;
 * 3. then the earliest options (ManaOption.rank: plain lands before utility lands, sacrifice last), the fewest taps.
 *
 * Restricted mana nothing is known about is planned as if it pays: those taps are trials, made first, so a failed
 * one cancels the cast before anything else is tapped.
 */

/** One way to tap a source: one of its mana abilities. */
export interface ManaOption {
  /** the ability's rules text, to answer the server's "which mana ability?" */
  ability: string;
  /** what one activation adds, unit by unit, each unit one of its colors: {C}{C} is [C][C], "{W} or {U}" is [W,U] */
  units: ManaColor[][];
  /** "Spend this mana only…": whether it pays for this payment is known only by trying (see `trial`) */
  restricted: boolean;
  /** restricted mana nobody knows pays for this payment, planned as if it does */
  trial: boolean;
  /** never tapped for this payment (auto-pay can't activate it, or it's restricted mana that doesn't pay), still worth keeping untapped */
  blocked?: boolean;
  /** how late to use it among options that leave the same mana: 0 plain, then any color, life or damage, sacrifice */
  rank: number;
  /** the source is sacrificed: its mana is gone for good, not only until it untaps */
  sacrifices?: boolean;
}

export interface PlanSource {
  id: string;
  options: ManaOption[];
}

export interface PlannedTap {
  id: string;
  option: ManaOption;
  /** the color each unit pays with (or makes, when it floats) */
  colors: ManaColor[];
}

/** The taps, trials first. */
export type ManaPlan = PlannedTap[];

type Score = number[];

const MAX_NODES = 200_000;
const totalOf = (cost: ManaCostParts) => cost.generic + Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0);

/**
 * The best way to pay `cost` with `sources`, or null when they can't pay it (or the search grows too big to finish).
 * `keep` is how many untapped sources of each color the rest of the hand wants (see handNeeds).
 */
export function planPayment(cost: ManaCostParts, sources: PlanSource[], keep: Partial<Record<ManaColor, number>> = {}): ManaPlan | null {
  return bestPlan([cost], sources, keep)?.plan ?? null;
}

/** planPayment for the best of several readings of a cost (hybrid symbols, see parseCostOptions). */
export function bestPlan(readings: ManaCostParts[], sources: PlanSource[], keep: Partial<Record<ManaColor, number>> = {}): { plan: ManaPlan; cost: ManaCostParts } | null {
  let best: { plan: ManaPlan; cost: ManaCostParts; score: Score } | null = null;
  for (const cost of readings) {
    const found = search(cost, sources, keep);
    if (found && (!best || compare(found.score, best.score) > 0)) best = { ...found, cost };
  }
  return best && { plan: best.plan, cost: best.cost };
}

function search(cost: ManaCostParts, sources: PlanSource[], keep: Partial<Record<ManaColor, number>>): { plan: ManaPlan; score: Score } | null {
  // identical sources next to each other, so only one order of tapping them is tried
  const signature = (source: PlanSource) => JSON.stringify(source.options);
  const ordered = [...sources].sort((a, b) => signature(a).localeCompare(signature(b)));
  const same = ordered.map((source, index) => index > 0 && signature(ordered[index - 1]) === signature(source));
  const most = ordered.map((source) => Math.max(0, ...source.options.filter((option) => !option.blocked).map((option) => option.units.length)));
  const reachable = ordered.map((_, index) => most.slice(index).reduce((sum, value) => sum + value, 0));
  const owed = totalOf(cost);
  const choice = ordered.map(() => -1);
  let best: { plan: ManaPlan; score: Score } | null = null;
  let nodes = 0;

  const visit = (index: number, units: number): boolean => {
    if (++nodes > MAX_NODES) return false;
    if (units >= owed) {
      const rated = rateChoice(cost, ordered, choice, keep);
      if (rated) {
        // tapping more never leaves more: a payment that pays stops here
        if (!best || compare(rated.score, best.score) > 0) best = { plan: planOf(sources, ordered, choice, rated.colors), score: rated.score };
        return true;
      }
    }
    if (index === ordered.length || units + reachable[index] < owed) return true;
    const options = ordered[index].options;
    for (let option = -1; option < options.length; option++) {
      if (same[index] && option > choice[index - 1]) break;
      if (option >= 0 && options[option].blocked) continue;
      choice[index] = option;
      if (!visit(index + 1, units + (option < 0 ? 0 : options[option].units.length))) return false;
    }
    choice[index] = -1;
    return true;
  };
  return visit(0, 0) ? best : null;
}

/**
 * How good tapping `sources` as `choice` says (an option index per source, -1 untapped) is, compared lexicographically,
 * with the color each unit pays with; null when it doesn't pay. Exported for the tests' exhaustive search.
 */
export function rateChoice(cost: ManaCostParts, sources: PlanSource[], choice: number[], keep: Partial<Record<ManaColor, number>> = {}): { score: number[]; colors: ManaColor[][] } | null {
  const colors = assign(cost, sources, choice);
  return colors && { score: scoreOf(cost, sources, choice, keep), colors };
}

/** Which of two rateChoice scores is better: positive when `a` is. */
export function compare(a: number[], b: number[]): number {
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/**
 * The color each tapped unit pays with, or null when the taps can't pay: every colored symbol gets a unit that makes
 * it (restricted units first, so unrestricted mana is what floats), and enough units are left for the generic part.
 */
function assign(cost: ManaCostParts, sources: PlanSource[], choice: number[]): ManaColor[][] | null {
  const units = sources.flatMap((source, index) => (choice[index] < 0 ? [] : source.options[choice[index]].units.map((colors, unit) => ({
    index, unit, colors, restricted: source.options[choice[index]].restricted,
  })))).sort((a, b) => Number(b.restricted) - Number(a.restricted));
  const symbols = (Object.entries(cost.colored) as [ManaColor, number][]).flatMap(([color, count]) => Array<ManaColor>(count).fill(color));
  if (units.length < symbols.length + cost.generic) return null;
  // bipartite matching of colored symbols to units (augmenting paths; costs are a handful of symbols)
  const holder = new Map<number, number>();
  const match = (symbol: number, seen: Set<number>): boolean => {
    for (let unit = 0; unit < units.length; unit++) {
      if (seen.has(unit) || !units[unit].colors.includes(symbols[symbol])) continue;
      seen.add(unit);
      const held = holder.get(unit);
      if (held === undefined || match(held, seen)) {
        holder.set(unit, symbol);
        return true;
      }
    }
    return false;
  };
  if (!symbols.every((_, symbol) => match(symbol, new Set()))) return null;
  const colors = sources.map((source, index) => (choice[index] < 0 ? [] : source.options[choice[index]].units.map((unit) => unit[0])));
  units.forEach((unit, at) => {
    const symbol = holder.get(at);
    if (symbol !== undefined) colors[unit.index][unit.unit] = symbols[symbol];
  });
  return colors;
}

/** The taps of `choice` over the searched `ordered` sources: trials first, then by rank, then in board order. */
function planOf(board: PlanSource[], ordered: PlanSource[], choice: number[], colors: ManaColor[][]): ManaPlan {
  const taps = ordered.flatMap((source, index) => (choice[index] < 0 ? [] : [{ id: source.id, option: source.options[choice[index]], colors: colors[index], at: board.indexOf(source) }]));
  return taps
    .sort((a, b) => Number(b.option.trial) - Number(a.option.trial) || a.option.rank - b.option.rank || a.at - b.at)
    .map(({ id, option, colors: made }) => ({ id, option, colors: made }));
}

/** What a payment leaves, best first when compared (see the rules at the top). */
function scoreOf(cost: ManaCostParts, sources: PlanSource[], choice: number[], keep: Partial<Record<ManaColor, number>>): Score {
  const left = sources.filter((_, index) => choice[index] < 0);
  const tapped = sources.flatMap((source, index) => (choice[index] < 0 ? [] : [source.options[choice[index]]]));
  const kept = (Object.entries(keep) as [ManaColor, number][])
    .reduce((sum, [color, wanted]) => sum + Math.min(wanted, left.filter((source) => source.options.some((option) => !option.restricted && option.units.some((unit) => unit.includes(color)))).length), 0);
  const most = (source: PlanSource, restricted: boolean) => Math.max(0, ...source.options.filter((option) => restricted || !option.restricted).map((option) => option.units.length));
  const unrestrictedLeft = left.reduce((sum, source) => sum + most(source, false), 0);
  const allLeft = left.reduce((sum, source) => sum + most(source, true), 0);
  const colorsOf = (source: PlanSource) => new Set(source.options.filter((option) => !option.restricted).flatMap((option) => option.units.flat()));
  const colorsLeft = new Set(left.flatMap((source) => [...colorsOf(source)])).size;
  const choicesLeft = left.reduce((sum, source) => sum + colorsOf(source).size, 0);
  const made = tapped.reduce((sum, option) => sum + option.units.length, 0);
  const floating = made - totalOf(cost);
  const unrestrictedMade = tapped.filter((option) => !option.restricted).reduce((sum, option) => sum + option.units.length, 0);
  const ranks = tapped.map((option) => option.rank).sort((a, b) => b - a);
  const sacrificed = tapped.filter((option) => option.sacrifices).length;
  return [-sacrificed, kept, unrestrictedLeft, allLeft, colorsLeft, choicesLeft, Math.min(floating, unrestrictedMade), floating, -(ranks[0] ?? 0), -tapped.length, -ranks.reduce((sum, rank) => sum + rank, 0)];
}
