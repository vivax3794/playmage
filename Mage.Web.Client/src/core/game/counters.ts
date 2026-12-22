import type { PermanentView } from '../../protocol/generated/views';
import { formatRule } from './rulesText';

/**
 * The counters on a permanent as badges for the board: a +1/+1 counter reads "+1/+1", the counters with a
 * symbol (stun, time, finality...) show that symbol and how many, and an impending permanent (an Overlord cast for
 * its impending cost) says how many time counters are left before it becomes a creature.
 */
export type CounterKind = 'pt' | 'time' | 'stun' | 'finality' | 'shield' | 'lore' | 'oil' | 'age' | 'fade' | 'ice' | 'charge' | 'nest' | 'other';

export interface CounterBadge {
  /** the counter's name as the server sends it */
  name: string;
  count: number;
  kind: CounterKind;
  /** text printed on the badge beside its symbol ("+1/+1", a short unknown name); empty when the symbol says it */
  label: string;
  /** the counter's own word for the tooltip ("+1/+1", "bounty"); the symbol kinds have their own help in the catalogue */
  word: string;
  /** the count is printed too (always for time counters: the number is the point) */
  showCount: boolean;
  /** an impending permanent's time counters: the badge reads "Impending N" */
  impending?: boolean;
}

const SYMBOLS: Record<string, CounterKind> = {
  time: 'time', stun: 'stun', finality: 'finality', shield: 'shield', lore: 'lore', oil: 'oil', age: 'age', fade: 'fade',
  ice: 'ice', charge: 'charge', nest: 'nest',
};

/** Cast for its impending cost: it has time counters, isn't a creature yet, and has impending. */
export function isImpending(permanent: Pick<PermanentView, 'counters' | 'cardTypes' | 'rules'>): boolean {
  const time = (permanent.counters ?? []).find((counter) => counter.name?.toLowerCase() === 'time');
  return !!time && (time.count ?? 0) > 0
    && !(permanent.cardTypes ?? []).includes('CREATURE')
    && (permanent.rules ?? []).some((line) => /\bimpending\b/i.test(line));
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };

function roman(numeral: string): number {
  let total = 0;
  for (let index = 0; index < numeral.length; index += 1) {
    const value = ROMAN[numeral[index]] ?? 0;
    total += value < (ROMAN[numeral[index + 1]] ?? 0) ? -value : value;
  }
  return total;
}

const NUMERALS: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

/** A number as a Saga prints its chapters (1 to 39); 0 as itself. */
export function toRoman(value: number): string {
  if (value <= 0) return String(value);
  let rest = value;
  let numeral = '';
  for (const [size, letters] of NUMERALS) {
    while (rest >= size) {
      numeral += letters;
      rest -= size;
    }
  }
  return numeral;
}

/**
 * A planeswalker's loyalty or a battle's defense, by its card type: the server sends both fields for each (the
 * other as "0").
 */
export function ownNumber(permanent: Pick<PermanentView, 'cardTypes' | 'loyalty' | 'defense'>): { kind: 'loyalty' | 'defense'; value: string } | null {
  const types = permanent.cardTypes ?? [];
  if (types.includes('PLANESWALKER') && permanent.loyalty) return { kind: 'loyalty', value: permanent.loyalty };
  if (types.includes('BATTLE') && permanent.defense) return { kind: 'defense', value: permanent.defense };
  return null;
}

/**
 * A Saga's chapter: how many lore counters it has, against its last chapter (read off its chapter abilities);
 * null for anything else.
 */
export function sagaChapter(permanent: Pick<PermanentView, 'counters' | 'subTypes' | 'rules'>): { current: number; last: number } | null {
  if (!(permanent.subTypes ?? []).some((type) => String(type).toUpperCase() === 'SAGA')) return null;
  const chapters = (permanent.rules ?? []).flatMap((line) => {
    const lead = formatRule(line).lead;
    return lead?.kind === 'chapter' ? lead.label.split(', ').map(roman) : [];
  });
  if (chapters.length === 0) return null;
  const lore = (permanent.counters ?? []).find((counter) => counter.name?.toLowerCase() === 'lore')?.count ?? 0;
  return { current: lore, last: Math.max(...chapters) };
}

/**
 * The counters the permanent shows in a box of its own beside its art: a walker's loyalty, a battle's defense, a
 * Saga's lore counters (as its chapter). As badges too they'd read twice.
 */
function inOwnBox(permanent: Pick<PermanentView, 'cardTypes' | 'loyalty' | 'defense' | 'subTypes' | 'rules' | 'counters'>, name: string): boolean {
  const key = name.toLowerCase();
  return (key !== 'lore' && ownNumber(permanent)?.kind === key) || (key === 'lore' && sagaChapter(permanent) !== null);
}

export function counterBadges(permanent: Pick<PermanentView, 'counters' | 'cardTypes' | 'rules' | 'loyalty' | 'defense' | 'subTypes'>): CounterBadge[] {
  const impending = isImpending(permanent);
  return (permanent.counters ?? []).filter((counter) => (counter.count ?? 0) > 0 && !inOwnBox(permanent, counter.name ?? '')).map((counter) => {
    const name = counter.name ?? '';
    const count = counter.count ?? 0;
    if (/^[+-]\d+\/[+-]\d+$/.test(name)) {
      return { name, count, kind: 'pt' as const, label: name.replace(/-/g, '−'), word: name, showCount: count > 1 };
    }
    const key = name.replace(/\s*counters?$/i, '').trim().toLowerCase();
    const kind = SYMBOLS[key];
    if (kind === 'time' && impending) {
      return { name, count, kind, label: '', word: key, showCount: false, impending: true };
    }
    if (kind) return { name, count, kind, label: '', word: key, showCount: kind === 'time' || count > 1 };
    // a counter without a symbol keeps its name, whole when it is short
    const label = key.length <= 10 ? key : `${key.slice(0, 9)}…`;
    return { name, count, kind: 'other' as const, label, word: key, showCount: count > 1 };
  });
}
