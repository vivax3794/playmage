import type { CardView } from '../../protocol/generated/views';

const COLORS = ['white', 'blue', 'black', 'red', 'green'] as const;
const MANA = { white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g' } as const;

/** A card's frame colour as it is now: its one colour, brass for several, grey for none (a land by the mana it makes). */
export function frameOf(card: Pick<CardView, 'color' | 'frameColor' | 'cardTypes'>): string {
  const color = (card.color ?? {}) as Partial<Record<(typeof COLORS)[number], boolean>>;
  const frame = (card.frameColor ?? {}) as Partial<Record<(typeof COLORS)[number], boolean>>;
  const land = (card.cardTypes ?? []).includes('LAND');
  const shown = COLORS.filter((name) => (land ? frame : color)[name]);
  if (shown.length === 1) return `var(--mana-${MANA[shown[0]]})`;
  if (shown.length > 1) return 'var(--brass)';
  return 'var(--mana-c)';
}
