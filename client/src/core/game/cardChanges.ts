import type { CardView, PermanentView } from '../../protocol/generated/views';
import { rulesOf } from './glossary';
import { stripMarkup } from './prompt';

/** How a part of a card differs from its printing: as printed, added by an effect, or taken away by one. */
export type Change = 'same' | 'gained' | 'lost';

export interface ChangedLine {
  text: string;
  change: Change;
}

export interface CardChanges {
  /** its rules lines in order, the lost ones where they were printed */
  lines: ChangedLine[];
  /** its type line's words (supertypes, card types, then subtypes) */
  types: { left: ChangedLine[]; right: ChangedLine[] };
  /** its power and toughness against the printed ones */
  power: 'up' | 'down' | null;
  toughness: 'up' | 'down' | null;
}

/**
 * The card a permanent is compared with: the printing the server sends with it (`original`, mine and tokens only),
 * else one looked up for it. A copy is compared with nothing: its printing is the card it copies, not what it is. A
 * flipped card neither: its printing is its other half.
 */
export function printedBase(card: PermanentView, lookedUp?: CardView | null): CardView | null {
  if (card.copy || card.faceDown || card.flipped) return null;
  return card.original ?? lookedUp ?? null;
}

/** The printing of a permanent that differs from it, or null when it is as printed or there is nothing to compare with. */
export function changedFrom(card: PermanentView, lookedUp?: CardView | null): CardView | null {
  const base = printedBase(card, lookedUp);
  return base && isChanged(cardChanges(card, base)) ? base : null;
}

/** Whether anything about the card differs from its printing. */
export function isChanged(changes: CardChanges): boolean {
  const differs = (line: ChangedLine) => line.change !== 'same';
  return changes.lines.some(differs) || changes.types.left.some(differs) || changes.types.right.some(differs)
    || changes.power !== null || changes.toughness !== null;
}

/** A line as compared: its words without reminder text, markup or the card's own name. */
function key(line: string, name: string | undefined): string {
  let text = stripMarkup(line).replace(/\([^)]*\)/g, ' ');
  if (name) text = text.split(name).join('~');
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * `now` with what isn't in `before` marked gained, and what `before` had that `now` lacks marked lost, in place: a
 * line that kept its place stays put, gained lines sit where they appear, lost ones where they were.
 */
function merged(now: string[], before: string[], keyOf: (line: string) => string): ChangedLine[] {
  const remaining = new Map<string, number>();
  for (const line of now) remaining.set(keyOf(line), (remaining.get(keyOf(line)) ?? 0) + 1);
  const kept = new Map<string, number>();
  for (const line of before) {
    const at = keyOf(line);
    if ((remaining.get(at) ?? 0) > (kept.get(at) ?? 0)) kept.set(at, (kept.get(at) ?? 0) + 1);
  }
  const result: ChangedLine[] = [];
  let next = 0;
  for (const line of before) {
    const at = keyOf(line);
    if ((kept.get(at) ?? 0) === 0) {
      result.push({ text: line, change: 'lost' });
      continue;
    }
    kept.set(at, kept.get(at)! - 1);
    // what came before its match now is new
    while (next < now.length && keyOf(now[next]) !== at) result.push({ text: now[next++], change: 'gained' });
    if (next < now.length) result.push({ text: now[next++], change: 'same' });
  }
  while (next < now.length) result.push({ text: now[next++], change: 'gained' });
  return result;
}

function words(list: readonly string[] | undefined): string[] {
  return (list ?? []).map((word) => word.toLowerCase().split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' '));
}

function compared(value: string | undefined, printed: string | undefined): 'up' | 'down' | null {
  const now = Number(value);
  const then = Number(printed);
  if (value === undefined || printed === undefined || Number.isNaN(now) || Number.isNaN(then) || now === then) return null;
  return now > then ? 'up' : 'down';
}

/**
 * What a card is now, against its printing (`base`), part by part. With no printing to compare with, everything is as
 * printed. A printing without rules (Java's for a token) leaves the rules unmarked.
 */
export function cardChanges(card: CardView, base: CardView | null): CardChanges {
  const lines = rulesOf(card);
  const same = (list: string[]): ChangedLine[] => list.map((text) => ({ text, change: 'same' }));
  if (!base) {
    return {
      lines: same(lines),
      types: { left: same([...words(card.superTypes), ...words(card.cardTypes)]), right: same(words(card.subTypes as string[] | undefined)) },
      power: null,
      toughness: null,
    };
  }
  const name = card.displayName ?? card.name;
  const exact = (word: string) => word;
  return {
    lines: base.rules ? merged(lines, rulesOf(base), (line) => key(line, name)) : same(lines),
    types: {
      left: merged([...words(card.superTypes), ...words(card.cardTypes)], [...words(base.superTypes), ...words(base.cardTypes)], exact),
      right: merged(words(card.subTypes as string[] | undefined), words(base.subTypes as string[] | undefined), exact),
    },
    power: compared(card.power, base.power),
    toughness: compared(card.toughness, base.toughness),
  };
}
