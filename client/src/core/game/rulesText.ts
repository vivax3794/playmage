import { decodeEntities } from './entities';
import { stripMarkup } from './prompt';

/** A Saga's chapter numbers ("I, II") or a loyalty ability's cost ("+1"), set apart in front of the line. */
export interface RulesLead {
  kind: 'chapter' | 'loyalty';
  label: string;
}

/** A piece of a rules line: plain text, or reminder text (in parentheses, drawn in italics). */
export interface RulesPart {
  text: string;
  reminder: boolean;
}

/** One line of a card's rules, as the server sends it, split into what's drawn differently. */
export interface FormattedRule {
  lead: RulesLead | null;
  /** an ability word or flavor word before a dash ("Heavenly Strike —") */
  flavor: string | null;
  parts: RulesPart[];
  /** the modes listed after "Choose two —", each split like `parts` */
  modes: RulesPart[][];
  /** the server's note of a mode chosen for this spell or ability ("Chosen mode: …"): `parts` is the mode */
  chosen: boolean;
}

const BREAK = /<br\s*\/?>/i;
const BULLET = /^\s*(?:&bull;?|•)\s*/i;
const CHAPTER = /^\s*([IVX]+(?:\s*,\s*[IVX]+)*)\s*(?:-|—|–|&mdash;|&ndash;)\s*/;
const LOYALTY = /^\s*([+−-]?(?:\d+|X)):\s*/;
const FLAVOR = /^\s*<i>([^<]{1,60})<\/i>\s*(?:—|–|&mdash;|&ndash;)\s*/i;
const CHOSEN = /^Chosen mode:\s*/i;

/** Text split into plain parts and parenthesised reminder text. */
export function rulesParts(text: string): RulesPart[] {
  return text.split(/(\([^()]*\))/g)
    .map((piece) => ({ text: piece, reminder: /^\(.*\)$/.test(piece) }))
    .filter((part) => part.text.trim().length > 0);
}

/**
 * A rules line with XMage's markup turned into structure: its chapter or loyalty cost, its ability word, its reminder
 * text and its listed modes. The tags themselves (`<font>`, `<span>`, `<i>`) are dropped.
 */
export function formatRule(line: string): FormattedRule {
  const [first = '', ...segments] = line.split(BREAK);
  // modes follow a "Choose one —" line or carry a bullet; any other break only starts a new sentence (Ice's "Tap
  // target permanent. <br>Draw a card.")
  const listing = /(?:—|&mdash;)\s*$/.test(stripMarkup(first));
  const rest = segments.filter((segment) => listing || BULLET.test(segment));
  const more = segments.filter((segment) => !listing && !BULLET.test(segment));
  let main = [first, ...more].join(' ');
  let lead: RulesLead | null = null;
  const chapter = CHAPTER.exec(main);
  const loyalty = chapter ? null : LOYALTY.exec(decodeEntities(main));
  if (chapter) {
    lead = { kind: 'chapter', label: chapter[1].replace(/\s+/g, '').replace(/,/g, ', ') };
    main = main.slice(chapter[0].length);
  } else if (loyalty) {
    lead = { kind: 'loyalty', label: loyalty[1].replace('-', '−') };
    main = decodeEntities(main).slice(loyalty[0].length);
  }
  const flavorMatch = FLAVOR.exec(main);
  const flavor = flavorMatch ? decodeEntities(flavorMatch[1]).trim() : null;
  if (flavorMatch) main = main.slice(flavorMatch[0].length);
  let text = stripMarkup(main);
  const chosen = CHOSEN.test(text);
  if (chosen) text = text.replace(CHOSEN, '');
  const modes = rest
    .map((segment) => stripMarkup(segment.replace(BULLET, '')))
    .filter(Boolean)
    .map(rulesParts);
  return { lead, flavor, parts: rulesParts(text), modes, chosen };
}

/** What's left of a formatted line as plain text: for comparing, searching and screen readers. */
export function plainRule(rule: FormattedRule): string {
  const body = [rule.flavor ? `${rule.flavor} —` : '', ...rule.parts.map((part) => part.text)].join(' ');
  const modes = rule.modes.map((mode) => `• ${mode.map((part) => part.text).join(' ')}`).join(' ');
  return [rule.lead ? `${rule.lead.label}${rule.lead.kind === 'loyalty' ? ':' : ' —'}` : '', body, modes]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}
