import { useEffect } from 'react';
import { create } from 'zustand';
import type { CardView, PermanentView } from '../../protocol/generated/views';
import type { DeckCardInfo } from '../../core/decks/types';
import { api } from '../connection';
import { entryKey, printingOf } from './deckModel';

/**
 * Card details (types, mana value, colors, rules) for deck entries, looked up in batches and kept for the session.
 * Search results seed it, so cards added from the collection never need a lookup.
 */
interface CardInfoState {
  info: ReadonlyMap<string, CardView>;
  /** keys looked up and not found */
  missing: ReadonlySet<string>;
  remember(cards: CardView[]): void;
  request(entries: DeckCardInfo[]): void;
}

const BATCH = 200;
const inFlight = new Set<string>();
/** entries asked for in this task, sent together at its end (each permanent of a new board asks for itself) */
const queued = new Map<string, DeckCardInfo>();

export const useCardInfoStore = create<CardInfoState>((set, get) => ({
  info: new Map(),
  missing: new Set(),

  remember(cards) {
    const next = new Map(get().info);
    let changed = false;
    for (const card of cards) {
      const key = entryKey(printingOf(card));
      if (!next.has(key)) {
        next.set(key, card);
        changed = true;
      }
    }
    if (changed) set({ info: next });
  },

  request(entries) {
    const { info, missing } = get();
    const fresh = queued.size === 0;
    for (const entry of entries) {
      const key = entryKey(entry);
      if (!info.has(key) && !missing.has(key) && !inFlight.has(key)) queued.set(key, entry);
    }
    if (fresh && queued.size > 0) queueMicrotask(lookUpQueued);
  },
}));

function lookUpQueued() {
  const wanted = new Map(queued);
  queued.clear();
  const keys = [...wanted.keys()];
  keys.forEach((key) => inFlight.add(key));
  for (let start = 0; start < keys.length; start += BATCH) {
    const slice = keys.slice(start, start + BATCH);
    const query = slice.map((key) => {
      const entry = wanted.get(key)!;
      return { cardName: entry.cardName, setCode: entry.setCode ?? '', cardNumber: entry.cardNumber ?? '', amount: entry.amount };
    });
    api.lookupCards(query)
      .then((cards) => {
        const { info, missing } = useCardInfoStore.getState();
        const nextInfo = new Map(info);
        const nextMissing = new Set(missing);
        slice.forEach((key, index) => {
          const card = cards[index];
          if (card) nextInfo.set(key, card);
          else nextMissing.add(key);
        });
        useCardInfoStore.setState({ info: nextInfo, missing: nextMissing });
      })
      .catch(() => undefined)
      .finally(() => slice.forEach((key) => inFlight.delete(key)));
  }
}

/**
 * A permanent's printing from the card database, for permanents the server sends without one (opponents' cards).
 * Copies, face-down cards and tokens get none: a copy's printing is another card, and the others have no printing.
 */
export function useLookedUpPrinting(card: PermanentView | null | undefined): CardView | undefined {
  const wanted = card?.name && !card.original && !card.copy && !card.faceDown && !card.isToken;
  const name = wanted ? card.name ?? '' : '';
  const setCode = wanted ? card.expansionSetCode ?? '' : '';
  const cardNumber = wanted ? card.cardNumber ?? '' : '';
  const key = name ? entryKey({ cardName: name, setCode, cardNumber }) : null;
  const found = useCardInfoStore((state) => (key ? state.info.get(key) : undefined));
  const request = useCardInfoStore((state) => state.request);
  useEffect(() => {
    if (name) request([{ cardName: name, setCode, cardNumber, amount: 1 }]);
  }, [name, setCode, cardNumber, request]);
  return found;
}

/** Details for these entries; entries still loading are absent from the map. */
export function useCardInfo(entries: DeckCardInfo[]): ReadonlyMap<string, CardView> {
  const info = useCardInfoStore((state) => state.info);
  const request = useCardInfoStore((state) => state.request);
  useEffect(() => request(entries), [entries, request]);
  return info;
}
