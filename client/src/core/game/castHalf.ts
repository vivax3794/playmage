import type { CardView } from '../../protocol/generated/views';

/**
 * How a spell on the stack that isn't simply its upright card is drawn:
 * - `scan`: one half of a split card or Room, or an aftermath card's second half, cut from the printed scan. The scan
 *   is turned `turn` degrees to read; `from` and `to` are where the half sits across the turned scan (0 to 1).
 * - `story`: an Adventure or Omen, whose text box on the printing is too small to show alone.
 * Null for a spell drawn as its upright card, including an aftermath card's first half and a battle (a turned battle
 * leaves most of a card-shaped slot empty; the zoom turns it to read).
 *
 * The server's `artRect` names the half, except on a retro printing (RETRO); there the half is found among the
 * printing's face names, when Scryfall gave them.
 */
export type CastHalf = { kind: 'scan'; turn: 90 | -90; from: number; to: number } | { kind: 'story' };

const LEFT: CastHalf = { kind: 'scan', turn: 90, from: 0, to: 0.5 };
const RIGHT: CastHalf = { kind: 'scan', turn: 90, from: 0.5, to: 1 };
/** an aftermath card's second half: from the divider at 54% of the card's height to its bottom edge */
const AFTERMATH: CastHalf = { kind: 'scan', turn: -90, from: 0.54, to: 1 };

export function castHalf(spell: CardView, faces?: readonly string[]): CastHalf | null {
  if (STORY.test(spell.rules?.[0] ?? '')) return { kind: 'story' };
  switch (spell.artRect) {
    case 'SPLIT_LEFT':
      return LEFT;
    case 'SPLIT_RIGHT':
      return RIGHT;
    case 'AFTERMATH_BOTTOM':
      return AFTERMATH;
    case 'AFTERMATH_TOP':
      return null;
  }
  if (!spell.rotate || faces?.length !== 2) return null;
  const index = faces.findIndex((face) => face === spell.name);
  return index === 0 ? LEFT : index === 1 ? RIGHT : null;
}

/**
 * The server sends an Adventure or Omen spell's rules as one line with its type and cost in front:
 * "Adventure Instant &mdash; Stomp {1}{R} &mdash; Damage can't be prevented this turn. …".
 */
const STORY = /^(?:Adventure|Omen) .+? (?:&mdash;|—) .+? (?:\{[^}]+\})+ (?:&mdash;|—) ([\s\S]*)$/;

/** An Adventure or Omen spell's rules lines, its packed first line down to its rules. */
export function storyRules(lines: readonly string[]): string[] {
  return lines.map((line, index) => (index === 0 ? STORY.exec(line)?.[1] ?? line : line)).filter(Boolean);
}
