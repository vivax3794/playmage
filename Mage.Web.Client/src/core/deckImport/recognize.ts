export type Recognized =
  | { kind: 'list'; text: string }
  | { kind: 'empty' };

const DECK_DOCUMENT = /^\s*(<\?xml|<cockatrice_deck|<deck\b|\{)/i;
const CARD_LINE = /^\s*(SB:\s*)?\d+\s*x?\s+\S/i;
const SECTION_LINE = /^\s*(\/\/\s*)?(deck|main ?deck|mainboard|sideboard|commanders?|companion|maybeboard|about)\s*:?\s*(\(\d+\))?\s*$/i;

/** Whether the player gave us a deck list or nothing usable. Pure and instant, so the import sheet can say so as they type. */
export function recognize(input: string): Recognized {
  const text = input.trim();
  if (!text) return { kind: 'empty' };

  if (DECK_DOCUMENT.test(text)) return { kind: 'list', text };
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.some((line) => CARD_LINE.test(line))) return { kind: 'list', text };
  // names without counts still read as a list once there are a few of them, or a section header
  if (lines.length >= 2 && lines.every((line) => !/^https?:\/\//i.test(line))) return { kind: 'list', text };
  if (lines.some((line) => SECTION_LINE.test(line))) return { kind: 'list', text };
  return { kind: 'empty' };
}
