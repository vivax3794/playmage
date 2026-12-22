import type { CardView, PermanentView } from '../../protocol/generated/views';
import { rulesOf, withName } from './glossary';
import { roomDoors } from './rooms';

export interface CardHalf {
  name: string;
  /** the half's own mana cost, such as "{1}{R}" */
  cost: string;
  typeLine: string;
  /** its rules, "{this}" naming the half */
  rules: string[];
  /** `adventure`: the spell beside an Adventure or Omen creature; `door`: a Room's */
  kind: 'half' | 'adventure' | 'omen' | 'door';
  /** a Room's door that is locked on the battlefield */
  locked?: boolean;
}

export interface Halves {
  /** lines of the card that belong to neither half: a Room's reminder, a permanent's gained abilities */
  shared: string[];
  halves: [CardHalf, CardHalf];
}

/** "Unlock the left half" / "right half": the ability a locked door gets on the battlefield */
const UNLOCK = /\bUnlock the (left|right) half\b/i;

const plain = (line: string) => line.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The two halves of a split card, an aftermath card, a Room or an Adventure/Omen card, from the per-half data the
 * server sends with the card or, for a permanent, with its printing (`printing`: the permanent's `original`, or its
 * looked-up printing for an opponent's). Null for a card with one face.
 */
export function halvesOf(card: CardView | PermanentView, printing?: CardView | null): Halves | null {
  const source = card.leftSplitName && card.rightSplitName ? card : printing?.leftSplitName && printing.rightSplitName ? printing : null;
  if (!source?.leftSplitName || !source.rightSplitName) return null;
  const doors = 'roomLeftDoor' in card ? roomDoors(card) : null;
  const spellKind = source.rightSplitSpellType?.toLowerCase();
  const rightKind: CardHalf['kind'] = spellKind === 'adventure' || spellKind === 'omen' ? spellKind : doors || isRoom(source) ? 'door' : 'half';
  const leftKind: CardHalf['kind'] = rightKind === 'door' ? 'door' : 'half';
  const half = (name: string, cost: string | undefined, typeLine: string | undefined, rules: string[] | undefined, kind: CardHalf['kind'], locked?: boolean): CardHalf => ({
    name,
    cost: cost ?? '',
    typeLine: (typeLine ?? '').replace(/\s+-\s+/, ' — ').trim(),
    rules: (rules ?? []).map((line) => withName(line, name)),
    kind,
    ...(locked !== undefined ? { locked } : {}),
  });
  const left = half(source.leftSplitName, source.leftSplitCostsStr, source.leftSplitTypeLine, source.leftSplitRules, leftKind, doors ? !doors[0].unlocked : undefined);
  const right = half(source.rightSplitName, source.rightSplitCostsStr, source.rightSplitTypeLine, source.rightSplitRules, rightKind, doors ? !doors[1].unlocked : undefined);

  // the card's own lines name the whole card for "{this}" (rulesOf): its halves' lines, named alike, are left out
  const cardName = card.displayName ?? card.name ?? 'This';
  const own = new Set([...(source.leftSplitRules ?? []), ...(source.rightSplitRules ?? [])].map((line) => plain(withName(line, cardName))));
  const shared: string[] = [];
  for (const line of rulesOf(card)) {
    const unlock = UNLOCK.exec(line);
    if (unlock) (unlock[1].toLowerCase() === 'left' ? left : right).rules.push(line);
    else if (!own.has(plain(line))) shared.push(line);
  }
  return { shared, halves: [left, right] };
}

/**
 * Which half of its source an ability belongs to, such as a Room door's "When you unlock this door" trigger: the
 * half whose rules hold the ability's text. Null when neither half does, or both.
 */
export function abilityHalf(ability: CardView, halves: Halves | null): 'left' | 'right' | null {
  const text = plain(ability.rules?.[0] ?? '');
  if (!halves || !text) return null;
  const holds = halves.halves.map((half) => half.rules.some((line) => plain(line) === text));
  return holds[0] === holds[1] ? null : holds[0] ? 'left' : 'right';
}

function isRoom(card: CardView): boolean {
  return (card.subTypes ?? []).includes('ROOM') || /\bRoom\b/.test(card.leftSplitTypeLine ?? '');
}
