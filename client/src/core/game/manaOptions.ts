import type { PermanentView } from '../../protocol/generated/views';
import type { ManaColor, ManaReach } from './autoPay';
import type { ManaOption } from './manaPlan';
import { stripMarkup } from './prompt';

type ManaPermanent = Pick<PermanentView, 'name' | 'rules' | 'subTypes' | 'cardTypes' | 'tapped'>;

const BASIC_TYPES: Record<string, ManaColor> = { PLAINS: 'W', ISLAND: 'U', SWAMP: 'B', MOUNTAIN: 'R', FOREST: 'G' };
const COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G'];
const PAINFUL = /damage to you|you lose \d+ life/i;

/** ManaOption.rank: how late auto-pay uses an option among those that leave the same mana. */
export const RANK = { plain: 0, utility: 0.5, anyColor: 1, painful: 2, sacrifice: 3 } as const;

/**
 * A permanent's mana abilities, one option each, as far as they can be read: auto-pay taps for "{T}: Add …" and
 * "Sacrifice <this>: Add …", with a rider only for restricted mana or for life or damage, which `reach` must allow,
 * as it must any-color mana. The other abilities (a cost of {1}, Crystal Grotto's filter; what `reach` leaves out;
 * restricted mana that doesn't pay) are blocked: never tapped, but still mana the permanent keeps untapped.
 * `pays` says whether restricted mana pays for this payment (null: unknown, and then it is a trial).
 */
export function manaOptions(permanent: ManaPermanent, reach: ManaReach, pays: (ability: string) => boolean | null): ManaOption[] {
  const rules = (permanent.rules ?? []).map((rule) => stripMarkup(rule).trim().replace(/^\((.*)\)$/, '$1'));
  // City of Brass: "Whenever City of Brass becomes tapped, it deals 1 damage to you."
  const hurtsWhenTapped = rules.some((rule) => /becomes tapped/i.test(rule) && PAINFUL.test(rule));
  // worth keeping untapped over a plain land: an ability that costs more than tapping (Tomb of the Spirit Dragon's
  // life, Crystal Grotto's filtered mana), or a creature (it can attack and block)
  const utility = rules.some((rule) => /^[^:(]*\{(?!T\})[^}]+\}[^:(]*:/i.test(rule))
    || ((permanent.cardTypes ?? []).includes('CREATURE') && !(permanent.cardTypes ?? []).includes('LAND'));
  const options: ManaOption[] = [];
  for (const rule of rules) {
    const found = rule.match(/^([^:]+):\s*Add ([^.]*)\.?\s*(.*)$/i);
    if (!found) continue;
    const [, price, clause, rider] = found;
    // a tapped permanent still pays with what doesn't tap it (an Eldrazi Scion that attacked)
    if (permanent.tapped && /\{T\}/i.test(price)) continue;
    const sacrifice = sacrificesItself(price, permanent.name);
    const restricted = /spend this mana only/i.test(rider);
    const painful = hurtsWhenTapped || /pay \d+ life/i.test(price) || PAINFUL.test(rider);
    if (rider && !restricted && !PAINFUL.test(rider)) continue;
    const units = unitsOf(clause, !!reach.commander);
    if (!units) continue;
    const anyColor = units.some((unit) => unit.length === 5);
    const allowed = (sacrifice ? !!reach.sacrifice : /^\{T\}(,\s*pay \d+ life)?$/i.test(price))
      && (!painful || !!reach.painful) && (!anyColor || !!reach.anyColor);
    const known = restricted ? pays(rule) : true;
    const rank = sacrifice ? RANK.sacrifice : painful ? RANK.painful : anyColor ? RANK.anyColor : utility ? RANK.utility : RANK.plain;
    options.push({ ability: rule, units, restricted, trial: allowed && known === null, blocked: !allowed || known === false, rank, sacrifices: sacrifice });
  }
  // basic land types make mana without rules text to read ("Forest Island")
  const basic = (permanent.subTypes ?? []).map((type) => BASIC_TYPES[type]).filter(Boolean);
  if (basic.length > 0 && !permanent.tapped && !options.some((option) => option.units.length === 1 && basic.every((color) => option.units[0].includes(color)))) {
    options.push({ ability: `{T}: Add ${basic.map((color) => `{${color}}`).join(' or ')}.`, units: [basic], restricted: false, trial: false, rank: RANK.plain });
  }
  return options;
}

/**
 * "Sacrifice this creature", "{T}, Sacrifice Treasure": the price is the source itself (and maybe tapping it). The
 * Java server writes a token's own name with or without " Token" (Eldrazi Scion Token), or leaves "{this}" as is.
 */
function sacrificesItself(price: string, name: string | undefined): boolean {
  const what = price.match(/^(?:\{T\},\s*)?sacrifice (.+)$/i)?.[1].toLowerCase();
  if (!what) return false;
  if (/^(this \w+|it|cardname|\{this\})$/.test(what)) return true;
  const bare = (text: string) => text.replace(/\s+token$/, '');
  return !!name && bare(what) === bare(name.toLowerCase());
}

/** The units an "Add …" clause makes: "{C}{C}" two of {C}, "{W} or {U}" (or "{G}, {U}, or {R}") one of them; null when unreadable. */
function unitsOf(clause: string, commander: boolean): ManaColor[][] | null {
  if (/one mana of any color/i.test(clause)) {
    // "…in your commander's color identity" makes nothing without a commander
    if (/color identity/i.test(clause) && !commander) return null;
    return [COLORS];
  }
  const alternatives = clause.split(/,\s*or\s+|\s+or\s+|,\s*/).map((part) => part.trim()).filter(Boolean);
  const symbols = alternatives.map((part) => part.match(/^(?:\{[WUBRGC]\})+$/) ? [...part.matchAll(/\{([WUBRGC])\}/g)].map((symbol) => symbol[1] as ManaColor) : null);
  if (symbols.some((part) => part === null)) return null;
  if (symbols.length === 1) return symbols[0]!.map((color) => [color]);
  // a choice between single symbols; "{W}{W}, {W}{U}, or {U}{U}" (filter lands) is the player's
  if (symbols.some((part) => part!.length !== 1)) return null;
  return [symbols.map((part) => part![0])];
}
