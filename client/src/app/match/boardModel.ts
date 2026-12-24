import type { CardView, GameView, PermanentView, PlayerView } from '../../protocol/generated/views';
import { landscape } from '../../core/game/cardShape';

/**
 * Pure layout model of the board: which permanents go in which row, how lands and tokens stack,
 * and where each player sits. The stage renders it; nothing here touches the DOM.
 */

export interface PermanentGroup {
  /** stable key: the first permanent's physical card (see cardKey) */
  key: string;
  /** the permanent drawn on top; the others peek out behind it */
  lead: PermanentView;
  members: PermanentView[];
  /** auras and equipment attached to the lead, drawn tucked behind it */
  attachments: PermanentView[];
}

export interface PlayerBoard {
  player: PlayerView;
  isMe: boolean;
  /** creatures, planeswalkers and battles: the row facing the opponent */
  front: PermanentGroup[];
  /** lands first, then other non-creature permanents: the row near the player */
  back: PermanentGroup[];
}

export interface BoardModel {
  me: PlayerBoard | null;
  opponents: PlayerBoard[];
  /** players by id, for targeting and arrows */
  players: Map<string, PlayerView>;
}

const FRONT_TYPES = new Set(['CREATURE', 'PLANESWALKER', 'BATTLE']);

function isFront(permanent: PermanentView): boolean {
  return (permanent.cardTypes ?? []).some((type) => FRONT_TYPES.has(type));
}

function isLand(permanent: PermanentView): boolean {
  return (permanent.cardTypes ?? []).includes('LAND') && !isFront(permanent);
}

/**
 * Permanents stack only when they are the same in every way that matters to the game: the same card or token, tapped
 * or not, summoning sick or not, a copy or not, and the same counters in the same amounts. Anything damaged or with
 * something attached stays on its own. The printing doesn't count: different printings of a card pile together, as do
 * tokens made by cards from different sets.
 */
function stackSignature(permanent: PermanentView): string | null {
  const attached = (permanent.attachments ?? []).length;
  if (attached > 0 || (permanent.damage ?? 0) > 0) return null;
  const counters = (permanent.counters ?? [])
    .filter((counter) => (counter.count ?? 0) > 0)
    .map((counter) => `${counter.name}:${counter.count}`)
    .sort()
    .join(',');
  return [
    permanent.name,
    permanent.isToken ? 'token' : 'card',
    permanent.power ?? '',
    permanent.toughness ?? '',
    counters,
    permanent.tapped ? 'tapped' : 'untapped',
    permanent.summoningSickness ? 'sick' : 'ready',
    permanent.copy ? 'copy' : '',
  ].join('|');
}

/** A stack fans out this many cards at most; the rest sit under the last one, counted by the badge. */
export const MAX_FAN = 4;
/** Up to this many creatures in a player's front row unstack completely while mapping blockers (#599). */
export const MAX_UNSTACK_COMBAT = 20;

export interface BuildBoardOptions {
  /** Lay out front-row creature tokens individually (when <= MAX_UNSTACK_COMBAT) so blockers and attackers are easy to map. */
  unstackCombat?: boolean;
  /** Permanents laid out on their own, out of any stack: what the stack targets, the source of the item shown. */
  apart?: ReadonlySet<string>;
}

function groupRow(permanents: PermanentView[], attachmentsByHost: Map<string, PermanentView[]>, unstack = false, apart?: ReadonlySet<string>): PermanentGroup[] {
  const groups: PermanentGroup[] = [];
  const bySignature = new Map<string, PermanentGroup>();
  for (const permanent of permanents) {
    const signature = unstack || apart?.has(permanent.id!) ? null : stackSignature(permanent);
    const existing = signature ? bySignature.get(signature) : undefined;
    if (existing) {
      existing.members.push(permanent);
      continue;
    }
    const group: PermanentGroup = {
      key: cardKey(permanent),
      lead: permanent,
      members: [permanent],
      attachments: attachmentsByHost.get(permanent.id!) ?? [],
    };
    groups.push(group);
    if (signature) bySignature.set(signature, group);
  }
  return besideTheirName(groups);
}

/**
 * Stacks of one card in different states (tapped, with counters, a copy) sit side by side, after the first stack of
 * that name; otherwise stacks keep the order they arrived in.
 */
function besideTheirName(groups: PermanentGroup[]): PermanentGroup[] {
  const byName = new Map<string, PermanentGroup[]>();
  for (const group of groups) {
    const name = group.lead.name ?? group.key;
    byName.set(name, [...(byName.get(name) ?? []), group]);
  }
  return [...byName.values()].flat();
}

/** How many card offsets a stack fans out over. */
export function fanSteps(group: PermanentGroup): number {
  return Math.min(group.members.length, MAX_FAN) - 1;
}

/** How many cards a stack's badge counts; null for a single card. */
export function stackBadge(group: PermanentGroup): { count: number } | null {
  const count = group.members.length;
  return count < 2 ? null : { count };
}

/**
 * Board rows keep the order in which permanents arrived (the server's order), so nothing reshuffles
 * when a new permanent enters; lands are pulled to the left of the back row.
 */
export function buildPlayerBoard(player: PlayerView, isMe: boolean, options: BuildBoardOptions = {}): PlayerBoard {
  const permanents = Object.values(player.battlefield ?? {});
  const ids = new Set(permanents.map((permanent) => permanent.id));
  const attachmentsByHost = new Map<string, PermanentView[]>();
  const standalone: PermanentView[] = [];
  for (const permanent of permanents) {
    // attachments on permanents of the same player are tucked behind the host
    if (permanent.attachedTo && permanent.attachedToPermanent && ids.has(permanent.attachedTo)) {
      const list = attachmentsByHost.get(permanent.attachedTo) ?? [];
      list.push(permanent);
      attachmentsByHost.set(permanent.attachedTo, list);
    } else {
      standalone.push(permanent);
    }
  }

  const front = standalone.filter(isFront);
  const lands = standalone.filter((permanent) => !isFront(permanent) && isLand(permanent));
  const others = standalone.filter((permanent) => !isFront(permanent) && !isLand(permanent));
  const unstackFront = Boolean(options.unstackCombat && front.length <= MAX_UNSTACK_COMBAT);
  return {
    player,
    isMe,
    front: groupRow(front, attachmentsByHost, unstackFront, options.apart),
    back: [...groupRow(lands, attachmentsByHost, false, options.apart), ...groupRow(others, attachmentsByHost, false, options.apart)],
  };
}

/**
 * The opponents in the order their turns come after `meIndex`'s, for seating clockwise: the next player sits on our
 * left. The server lists players in table order and plays the turns the other way round (XMage's "A -> D -> C -> B"),
 * so the player whose turn follows ours is the one listed just before us.
 */
export function turnOrderAfter<T>(players: readonly T[], meIndex: number): T[] {
  const count = players.length;
  const seated: T[] = [];
  for (let step = 1; step < count; step++) seated.push(players[(((meIndex - step) % count) + count) % count]);
  return seated;
}

/** The local player sits at the bottom; opponents across, clockwise: left to right in turn order starting after us. */
export function buildBoard(view: GameView | null | undefined, myPlayerId: string | null, options: BuildBoardOptions = {}): BoardModel {
  const players = view?.players ?? [];
  const meIndex = players.findIndex((player) => player.playerId === myPlayerId);
  const me = meIndex >= 0 ? players[meIndex] : null;
  const bottom = me ?? players[0] ?? null;
  // watching: whoever is listed first takes the bottom seat, the rest sit round from them
  const opponents = players.length > 0 ? turnOrderAfter(players, Math.max(meIndex, 0)) : [];
  return {
    me: bottom ? buildPlayerBoard(bottom, !!me, options) : null,
    opponents: opponents.map((player) => buildPlayerBoard(player, false, options)),
    players: new Map(players.map((player) => [player.playerId!, player])),
  };
}

/** The physical card behind a view: stable from hand to stack to battlefield to graveyard. */
export function cardKey(card: Pick<CardView, 'id' | 'cardId'>): string {
  return card.cardId ?? card.id ?? '';
}

/**
 * React keys for a zone's cards: the physical card where it is unique, so an element keeps its identity (and its
 * flight) when the server gives the card a new object id; the object id for copies that share a card.
 */
export function zoneKeys(cards: readonly Pick<CardView, 'id' | 'cardId'>[]): string[] {
  const used = new Set<string>();
  return cards.map((card) => {
    const physical = cardKey(card);
    const key = used.has(physical) ? `${physical}:${card.id ?? ''}` : physical;
    used.add(key);
    return key;
  });
}

/** Offset between members of a stack, as a share of card width: wider once some are tapped or while mapping blockers. */
export function stackOffsetRatio(group: PermanentGroup, spread = false): number {
  if (spread) return 0.42;
  return group.members.some((member) => member.tapped) ? 0.3 : 0.12;
}

const CARD_RATIO = 88 / 63;
/** Attachments fan sideways; the host sits only one step below their shared top edge. */
export const ATTACHMENT_OFFSET_RATIO = 0.18;
/** space between neighbouring groups, and between wrapped lines, as a share of card width */
const GAP_RATIO = 0.12;
const LINE_GAP_RATIO = 0.08;
/** below this card width (stage px) a crowded row overlaps its cards instead of shrinking them further */
export const ROW_FLOOR = 36;
/** the most lines one row wraps into */
const MAX_LINES = 4;

/**
 * A group's footprint in card widths: tapped cards and sideways ones (battles, Rooms) take their height in width;
 * stacks and attachments fan out.
 */
export function groupUnits(group: PermanentGroup, spread = false): { width: number; height: number } {
  const wide = group.members.some((member) => member.tapped || landscape(member));
  return {
    width: (wide ? CARD_RATIO : 1) + (spread ? group.members.length - 1 : fanSteps(group)) * stackOffsetRatio(group, spread) + group.attachments.length * ATTACHMENT_OFFSET_RATIO,
    height: CARD_RATIO + (group.attachments.length > 0 ? ATTACHMENT_OFFSET_RATIO : 0),
  };
}

/** How a row lays out its groups: the card width, the space between groups (negative: they overlap) and the lines. */
export interface RowFit {
  cardWidth: number;
  /** stage px between neighbouring groups; negative when a crowded row overlaps them */
  gap: number;
  /** stage px between wrapped lines */
  lineGap: number;
  /** indexes of the groups that start a new line (none: one line) */
  breaks: number[];
}

/** Greedy line breaking at a card width, as a wrapping flex row would; null when the lines don't fit the height. */
function wrapAt(units: { width: number; height: number }[], cardWidth: number, available: number, height: number): number[] | null {
  const gap = cardWidth * GAP_RATIO;
  const breaks: number[] = [];
  let lineWidth = 0;
  let lineHeight = 0;
  let total = 0;
  for (let i = 0; i < units.length; i++) {
    const slot = units[i].width * cardWidth;
    if (slot > available) return null;
    if (i > 0 && lineWidth + gap + slot > available) {
      breaks.push(i);
      total += lineHeight + cardWidth * LINE_GAP_RATIO;
      lineWidth = slot;
      lineHeight = units[i].height * cardWidth;
    } else {
      lineWidth += (i > 0 ? gap : 0) + slot;
      lineHeight = Math.max(lineHeight, units[i].height * cardWidth);
    }
  }
  if (breaks.length >= MAX_LINES) return null;
  return total + lineHeight <= height ? breaks : null;
}

/**
 * Fits a row's groups into its box (stage px) without ever drawing outside it. One line of cards up to `ideal` wide
 * while they stay at least `min`; a crowded row then wraps into more lines of smaller cards; past `ROW_FLOOR` the
 * cards overlap, fanned like a hand, so a huge board still stays inside its own seat.
 */
export function fitRow(groups: PermanentGroup[], available: number, height: number, ideal: number, min: number, spread = false): RowFit {
  const oneLine = (cardWidth: number): RowFit => ({ cardWidth, gap: cardWidth * GAP_RATIO, lineGap: 0, breaks: [] });
  if (groups.length === 0) return oneLine(ideal);
  const units = groups.map((group) => groupUnits(group, spread));
  const heightUnits = Math.max(...units.map((unit) => unit.height));
  const widthUnits = units.reduce((sum, unit) => sum + unit.width, 0) + (groups.length - 1) * GAP_RATIO;
  const single = Math.min(ideal, available / widthUnits, height / heightUnits);
  if (single >= min) return oneLine(single);

  // wrapping: the widest card at which the greedy lines fit the row's height
  let best: { cardWidth: number; breaks: number[] } | null = null;
  let low = ROW_FLOOR;
  let high = Math.min(ideal, height / heightUnits);
  for (let i = 0; i < 24 && high - low > 0.25; i++) {
    const mid = (low + high) / 2;
    const breaks = wrapAt(units, mid, available, height);
    if (breaks) {
      best = { cardWidth: mid, breaks };
      low = mid;
    } else {
      high = mid;
    }
  }
  if (!best) {
    const breaks = wrapAt(units, ROW_FLOOR, available, height);
    if (breaks) best = { cardWidth: ROW_FLOOR, breaks };
  }
  if (best && best.cardWidth > single) {
    const { cardWidth, breaks } = best;
    return { cardWidth, gap: cardWidth * GAP_RATIO, lineGap: breaks.length > 0 ? cardWidth * LINE_GAP_RATIO : 0, breaks };
  }
  if (single >= ROW_FLOOR) return oneLine(single);

  // overlapping: as many lines of floor-sized cards as the height holds, split evenly, each squeezed to fit
  const cardWidth = ROW_FLOOR;
  const tallest = Math.max(...units.map((unit) => unit.height)) * cardWidth;
  const lineGap = cardWidth * LINE_GAP_RATIO;
  const lines = Math.max(1, Math.min(MAX_LINES, groups.length, Math.floor((height + lineGap) / (tallest + lineGap))));
  const target = widthUnits / lines;
  const breaks: number[] = [];
  let running = 0;
  for (let i = 0; i < units.length; i++) {
    if (i > 0 && breaks.length < lines - 1 && running + units[i].width / 2 > target * (breaks.length + 1)) breaks.push(i);
    running += units[i].width + GAP_RATIO;
  }
  let gap = cardWidth * GAP_RATIO;
  const starts = [0, ...breaks, units.length];
  for (let line = 0; line + 1 < starts.length; line++) {
    const count = starts[line + 1] - starts[line];
    if (count < 2) continue;
    const slots = units.slice(starts[line], starts[line + 1]).reduce((sum, unit) => sum + unit.width * cardWidth, 0);
    gap = Math.min(gap, (available - slots) / (count - 1));
  }
  return { cardWidth, gap, lineGap: breaks.length > 0 ? lineGap : 0, breaks };
}
